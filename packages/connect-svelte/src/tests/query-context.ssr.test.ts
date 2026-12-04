import { describe, expect, it, vi } from 'vitest';
import { VERSION } from 'svelte/compiler';
import { createSyncClient } from '@stateref/sync';
import ContextApp from '@/tests/svelte/ContextApp.svelte';

async function serverRenderer(
  component: unknown
): Promise<(props: unknown) => string> {
  if (Number(VERSION.split('.')[0]) >= 5) {
    const id = 'svelte/server';
    const { render } = (await import(/* @vite-ignore */ id)) as {
      render: (
        component: unknown,
        options: { props: unknown }
      ) => { body: string };
    };
    return props =>
      render(component, { props })
        .body.replace(/<!--[^>]*-->/g, '')
        .trim();
  }
  const legacy = component as { render: (props: unknown) => { html: string } };
  return props => legacy.render(props).html.trim();
}

describe('Svelte setSyncClient SSR isolation (T-CC-15)', () => {
  it('isolates two SSR clients passed via setSyncClient with zero READs', async () => {
    const clientA = createSyncClient({ ssr: true });
    const clientB = createSyncClient({ ssr: true });
    await clientA.prefetch({
      queryKey: ['account', 1],
      queryFn: () => ({ name: 'Alice', age: 1 }),
      staleTime: Infinity,
      gcTime: Infinity,
    });
    await clientB.prefetch({
      queryKey: ['account', 1],
      queryFn: () => ({ name: 'Bob', age: 2 }),
      staleTime: Infinity,
      gcTime: Infinity,
    });

    const queryFn = vi.fn(() => ({ name: 'should-not-run', age: 0 }));
    const render = await serverRenderer(ContextApp);
    const options = {
      queryKey: ['account', 1],
      queryFn,
      staleTime: Infinity,
      gcTime: Infinity,
    };

    const htmlA = render({ outerClient: clientA, options });
    const htmlB = render({ outerClient: clientB, options });

    expect(htmlA).toContain('>Alice</p>');
    expect(htmlB).toContain('>Bob</p>');
    expect(queryFn).not.toHaveBeenCalled();
    expect(clientA.inspectCache()[0].owners).toBe(0);
    expect(clientB.inspectCache()[0].owners).toBe(0);
  });
});
