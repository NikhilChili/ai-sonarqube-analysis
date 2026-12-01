/** Per-user GitHub token storage: each GitHub login gets its own saved token in this browser. */

const storage = new Map<string, string>();
Object.assign(globalThis, {
  window: {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
    },
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  },
});

// Loaded fresh per test so in-memory state starts empty, as after a page load.
const load = () => {
  let mod!: typeof import('./github-token');
  jest.isolateModules(() => {
    mod = jest.requireActual<typeof import('./github-token')>('./github-token');
  });
  return mod.githubToken;
};

beforeEach(() => storage.clear());

it("restores a user's saved token when they sign in again", () => {
  const firstVisit = load();
  firstVisit.setUser('alice');
  firstVisit.set('ghp_alice');

  // Sign out and back in later (a new page load).
  const afterReload = load();
  expect(afterReload.get()).toBeNull(); // signed out: no token
  afterReload.setUser('Alice'); // GitHub logins are case-insensitive
  expect(afterReload.get()).toBe('ghp_alice');
});

it("never shows one user's token to another user in the same browser", () => {
  const store = load();
  store.setUser('alice');
  store.set('ghp_alice');

  store.setUser('bob');
  expect(store.get()).toBeNull();
  store.set('ghp_bob');

  store.setUser('alice');
  expect(store.get()).toBe('ghp_alice');
  store.setUser('bob');
  expect(store.get()).toBe('ghp_bob');
});

it('removes only the current user’s token', () => {
  const store = load();
  store.setUser('alice');
  store.set('ghp_alice');
  store.setUser('bob');
  store.set('ghp_bob');
  store.clear();

  expect(store.get()).toBeNull();
  store.setUser('alice');
  expect(store.get()).toBe('ghp_alice');
});

it('does not store a token while signed out', () => {
  const store = load();
  store.set('ghp_orphan');
  expect(storage.size).toBe(0);
});
