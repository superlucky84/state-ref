/**
 * A stateRef placed in JSX without `.value` (issue #32).
 *
 * React takes the ref for an empty list: nothing is drawn and nothing is
 * said. The development build of `state-ref` reports it. These run against
 * the real React because the report depends on which React function looks at
 * the ref - the half that must stay silent matters as much as the other. The
 * stacks of other React versions are in core's `render-warning.ts`.
 */
import {
  Children,
  isValidElement,
  memo,
  Suspense,
  useEffect,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { renderToString } from 'react-dom/server';
import { render, cleanup, act } from '@testing-library/react';
import { createStore } from 'state-ref';
import type { StateRefStore } from 'state-ref';
import { createDraft } from 'state-ref/draft';
import { createSyncClient } from '@stateref/sync';
import { connectReact } from '@/index';
import { useSyncQuery } from '@/sync';

type User = { name: string; 'zip-code': string; tags: string[] };

if (import.meta.vitest) {
  const { describe, it, expect, beforeEach, afterEach, vi } = import.meta
    .vitest;

  const user = (): { user: User } => ({
    user: { name: 'Lee', 'zip-code': '04524', tags: ['a', 'b', 'c'] },
  });
  /** What a missing `.value` looks like; the type checker refuses it. */
  const bare = (ref: unknown) => ref as ReactNode;
  const message = (path: string) =>
    `Got a stateRef at "${path}" in JSX. React cannot draw it: read it with ".value".`;

  let warn: ReturnType<typeof vi.spyOn>;
  const warnings = () => warn.mock.calls.map((call: unknown[]) => call[0]);

  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    cleanup();
    warn.mockRestore();
  });

  describe('a stateRef rendered without .value is reported', () => {
    it('names the path to fix, and still draws nothing', () => {
      const useStore = connectReact(createStore(user()));
      const App = () => <p>{bare(useStore().user.name)}</p>;
      const { container } = render(<App />);

      expect(container.innerHTML).toBe('<p></p>');
      expect(warnings()).toEqual([message('user.name')]);
    });

    it('is found beside text, as a whole component, and at the root', () => {
      const useStore = connectReact(createStore(user()));
      const Beside = () => <p>Hi {bare(useStore().user.name)}!</p>;
      const Whole = () => bare(useStore().user['zip-code']);
      const useCount = connectReact(createStore(1));
      const Root = () => <p>{bare(useCount())}</p>;
      render(
        <>
          <Beside />
          <Whole />
          <Root />
        </>
      );

      expect(warnings()).toEqual([
        message('user.name'),
        message('user.zip-code'),
        message('root'),
      ]);
    });

    it('reports a path once, and the rows of a list as one path', () => {
      const watch = createStore(user());
      const useStore = connectReact(watch);
      const App = () => {
        const ref = useStore();
        return (
          <ul data-name={ref.user.name.value}>
            {[...ref.user.tags].map((tag, index) => (
              <li key={index}>{bare(tag)}</li>
            ))}
          </ul>
        );
      };
      render(<App />);
      act(() => {
        watch().user.name.value = 'Kim';
      });

      expect(warnings()).toEqual([message('user.tags.0')]);
    });

    it('reports a ref to a list or an object, not only to a single value', () => {
      const useStore = connectReact(createStore(user()));
      const List = () => <p>{bare(useStore().user.tags)}</p>;
      const Whole = () => <p>{bare(useStore().user)}</p>;
      render(<Whole />);
      render(<List />);
      // React 19 throws on the list here, after the report that explains it.
      try {
        renderToString(<List />);
      } catch (error) {
        expect(String(error)).toContain('Cannot convert a stateRef');
      }

      expect(warnings()).toEqual([message('user'), message('user.tags')]);
    });

    it('is found wherever React draws', () => {
      const watch = createStore({ a: 1, b: 2, c: 3, d: 4 });
      const useStore = connectReact(watch);
      const target = document.createElement('div');
      const App = () => {
        const ref = useStore();
        const [late, setLate] = useState<ReactNode>('text');
        useEffect(() => setLate(() => bare(ref.d)), [ref]);
        return (
          <>
            {bare(ref.a)}
            <Suspense fallback={null}>{bare(ref.b)}</Suspense>
            {createPortal(bare(ref.c), target)}
            <p>{late}</p>
          </>
        );
      };
      render(<App />);

      expect(warnings().sort()).toEqual(['a', 'b', 'c', 'd'].map(message));
    });

    it('keeps stores apart', () => {
      const useA = connectReact(createStore(user()));
      const useB = connectReact(createStore(user()));
      const App = () => (
        <>
          {bare(useA().user.name)}
          {bare(useB().user.name)}
        </>
      );
      render(<App />);

      expect(warnings()).toEqual([message('user.name'), message('user.name')]);
    });

    it('is found on the server', () => {
      const useStore = connectReact(createStore(user()));
      const App = () => <p>{bare(useStore().user.name)}</p>;

      expect(renderToString(<App />)).toBe('<p></p>');
      expect(warnings()).toEqual([message('user.name')]);
    });
  });

  describe('refs that wrap a core ref are reported too', () => {
    it('a draft', () => {
      const draft = createDraft(createStore(user())().user);
      const useDraft = connectReact(draft.watch);
      const App = () => <p>{bare(useDraft().name)}</p>;
      render(<App />);

      expect(warnings()).toEqual([message('name')]);
      draft.discard();
    });

    it('a sync query, and a draft over it', async () => {
      const client = createSyncClient({ ssr: true });
      const query = client.query({
        queryKey: ['user'],
        queryFn: () => user().user,
      });
      await query.load();
      const draft = createDraft(query.ref);
      const useQuery = connectReact(query.watch);
      const useDraft = connectReact(draft.watch);
      const App = () => (
        <>
          <p>{bare(useQuery().name)}</p>
          <p>{bare(useDraft()['zip-code'])}</p>
        </>
      );
      render(<App />);

      expect(warnings()).toEqual([message('name'), message('zip-code')]);
      draft.discard();
      query.dispose();
    });

    it('a component-owned query', async () => {
      const client = createSyncClient();
      const App = () => {
        const [account] = useSyncQuery(client, {
          queryKey: ['user'],
          queryFn: () => user().user,
        });
        return account.status.value === 'success' ? (
          <p>{bare(account.data.name)}</p>
        ) : null;
      };
      const { container } = await act(async () => render(<App />));

      expect(container.innerHTML).toBe('<p></p>');
      expect(warnings()).toEqual([message('data.name')]);
    });
  });

  describe('correct code stays silent', () => {
    it('reading .value, or passing the ref to a component', () => {
      const useStore = connectReact(createStore(user()));
      type FieldProps = { children: StateRefStore<string> };
      const Field = ({ children }: FieldProps) => <b>{children.value}</b>;
      const Ignores = (_: FieldProps) => <i />;
      const ByProp = memo(({ field }: { field: StateRefStore<string> }) => (
        <u>{field.value}</u>
      ));
      const App = () => {
        const { name } = useStore().user;
        return (
          <>
            {name.value}
            <Field>{name}</Field>
            <Ignores>{name}</Ignores>
            <ByProp field={name} />
          </>
        );
      };
      const { container } = render(<App />);

      expect(container.innerHTML).toBe('Lee<b>Lee</b><i></i><u>Lee</u>');
      expect(renderToString(<App />)).toContain('<b>Lee</b>');
      expect(warnings()).toEqual([]);
    });

    it('something else asking whether the ref is an element', () => {
      const useStore = connectReact(createStore(user()));
      const App = () => {
        const { name } = useStore().user;
        // Asked from inside a render, on the client and on the server.
        const kind = isValidElement(name) ? 'element' : 'ref';
        return <p>{Children.count(name) ? kind : 'ref'}</p>;
      };
      const { container } = render(<App />);

      expect(container.innerHTML).toBe('<p>ref</p>');
      expect(renderToString(<App />)).toBe('<p>ref</p>');
      expect(warnings()).toEqual([]);
    });

    it('walking a list of refs', () => {
      const useStore = connectReact(createStore(user()));
      const App = () => (
        <p>{[...useStore().user.tags].map(tag => tag.value)}</p>
      );
      const { container } = render(<App />);

      expect(container.innerHTML).toBe('<p>abc</p>');
      expect(renderToString(<App />)).toContain('a');
      expect(warnings()).toEqual([]);
    });

    it('state that really has a "type" or "$$typeof" key', () => {
      const watch = createStore({ type: 'card', $$typeof: 'x' });
      const useStore = connectReact(watch);
      const App = () => {
        const ref = useStore();
        return (
          <p>
            {ref.type.value}
            {ref.$$typeof.value}
          </p>
        );
      };
      const { container } = render(<App />);

      expect(container.innerHTML).toBe('<p>cardx</p>');
      expect(warnings()).toEqual([]);
    });
  });
}
