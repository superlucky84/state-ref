import type { Account } from '../src/account-form';

type Mode =
  | 'ok'
  /** 422: refused, nothing changed. */
  | 'refuse'
  /** 412: someone else saved first, nothing changed. */
  | 'stale'
  /** The write is applied and the answer is lost. */
  | 'answer-lost'
  /** The request never arrives. */
  | 'offline';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

function merge(target: any, patch: any): any {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch))
    return patch;
  const next = { ...target };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete next[key];
    else next[key] = merge(next[key] ?? {}, value);
  }
  return next;
}

/** An API with a merge-patch endpoint, reached through `fetch`. */
export function startServer() {
  const accounts = new Map<string, Account>();
  const server = {
    accounts,
    mode: 'ok' as Mode,
    readable: true,
    /** Holds every write until it is called. */
    hold: null as Promise<void> | null,
    normalize: (account: Account) => account,
    reads: [] as string[],
    patches: [] as unknown[],
    add(id: number, account: Partial<Account> = {}) {
      accounts.set(String(id), {
        name: 'Kim',
        email: 'kim@example.com',
        address: { city: 'Seoul', zip: '01' },
        ...account,
      });
    },
    get: (id: number) => accounts.get(String(id))!,
    change(id: number, patch: object) {
      accounts.set(String(id), merge(server.get(id), patch));
    },
  };
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    const id = String(url).split('/').pop()!;
    if (init.method !== 'PATCH') {
      server.reads.push(id);
      const account = accounts.get(id);
      await Promise.resolve();
      if (!server.readable) throw new TypeError('Failed to fetch');
      return account ? json(account) : json({}, 404);
    }
    if (server.mode === 'offline') throw new TypeError('Failed to fetch');
    const patch = JSON.parse(String(init.body));
    server.patches.push(patch);
    if (server.hold) await server.hold;
    if (server.mode === 'refuse') return json({}, 422);
    if (server.mode === 'stale') return json({}, 412);
    accounts.set(id, server.normalize(merge(accounts.get(id), patch)));
    if (server.mode === 'answer-lost') throw new TypeError('Failed to fetch');
    return json({});
  }) as typeof fetch;
  return server;
}
