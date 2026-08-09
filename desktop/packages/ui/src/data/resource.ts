import { ref, type Ref } from 'vue';

export type ResourceState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; value: T }
  | { status: 'error'; kind: string; message: string };

export interface Resource<T> {
  readonly state: Ref<ResourceState<T>>;
  /** Load if never loaded or stale. Shares an in-flight load. Never rejects. */
  ensure(): Promise<void>;
  /** Force a load regardless of state. Never rejects. */
  reload(): Promise<void>;
  invalidate(): void;
}

/**
 * Anything a mutation may invalidate, without caring what it holds.
 *
 * `Resource<T>` is invariant in `T` — its `state` is a `Ref` — so a list of
 * mixed resources cannot be typed `Resource<unknown>[]`. This is the part of
 * the interface an invalidation list actually uses.
 */
export interface Invalidatable {
  invalidate(): void;
}

/**
 * The one place a thrown value becomes something a view can branch on.
 *
 * It has to read BOTH shapes, because the same refusal reaches this package two
 * different ways:
 *
 *  * through the preload, where it has crossed Electron's structured clone —
 *    which does not preserve error subclasses — and arrives as an `IpcError`
 *    carrying the original class name in `kind`;
 *  * straight from `core` in a component test or the fixture binding, where it
 *    is still a real `ValidationError` / `DomainStateError` and the class name
 *    is in `name`.
 *
 * Reading only `kind` would make every test see `'Error'` while production saw
 * `'ValidationError'`. That divergence is the one V3-B measured and named: a
 * renderer branch written against the test build fell through silently in the
 * product. One helper, both shapes, so a view cannot be written against the
 * wrong one.
 */
export function describeError(error: unknown): { kind: string; message: string } {
  const e = error as { kind?: unknown; name?: unknown; message?: unknown };
  const kind =
    typeof e.kind === 'string' ? e.kind : typeof e.name === 'string' ? e.name : 'Error';
  return {
    kind,
    message: typeof e.message === 'string' ? e.message : String(error),
  };
}

/**
 * DECISION C1 (spec §4). One named, lazily-loaded, individually-invalidatable
 * piece of read state.
 *
 * The renderer previously re-queried subjects, history and the active session
 * after every mutation, which was the honest answer with no views to serve.
 * With seven views it is wrong in both directions: an unmounted view still pays
 * for every refresh, and a mounted view has no way to learn its data went
 * stale.
 *
 * **Liveness rule**, chosen for being honest rather than clever: a resource
 * that has ever loaded stays live and reloads when invalidated; one that never
 * has merely marks itself stale and loads on first `ensure()`. A subscriber
 * count would be more precise and would be its own bug surface, for a saving of
 * at most four queries against a local SQLite file.
 *
 * **The generation counter is the whole reason this is not a naive cache.** A
 * mutation landing while a read is in flight would otherwise settle the
 * resource on pre-mutation data, permanently — there is no later event to
 * correct it. `invalidate()` during a load starts a NEWER load, and the older
 * run discards its own result when it returns. That defence has to live in the
 * run rather than in arrival order, because either run may finish first; both
 * orderings are tested.
 */
export function createResource<T>(load: () => Promise<T>): Resource<T> {
  const state = ref<ResourceState<T>>({ status: 'idle' }) as Ref<ResourceState<T>>;
  let everLoaded = false;
  let stale = false;
  let generation = 0;
  let inFlight: Promise<void> | null = null;

  async function run(): Promise<void> {
    const mine = ++generation;
    // Revalidation keeps the last good value on screen. Flipping a ready
    // resource to `loading` here made every invalidation a visible blank —
    // and unmounted FocusBar mid-session on every pause/resume, because
    // AppShell gates the overlay on `ready` (C1 review, finding 1).
    if (state.value.status !== 'ready') state.value = { status: 'loading' };
    try {
      const value = await load();
      // A newer run started while this one was in flight, so this answer is
      // stale by construction and the newer run owns the outcome.
      if (mine !== generation) return;
      everLoaded = true;
      stale = false;
      state.value = { status: 'ready', value };
    } catch (error) {
      if (mine !== generation) return;
      state.value = { status: 'error', ...describeError(error) };
    }
  }

  function reload(): Promise<void> {
    // `run` catches everything, so this promise never rejects — which is what
    // keeps `invalidate`'s fire-and-forget call from leaving an unhandled
    // rejection behind. vitest exits non-zero on one of those while reporting
    // every test as passed, and Node takes the process down in production.
    const p = run().finally(() => {
      if (inFlight === p) inFlight = null;
    });
    inFlight = p;
    return p;
  }

  return {
    state,
    ensure(): Promise<void> {
      if (inFlight !== null) return inFlight;
      if (state.value.status === 'idle' || stale) return reload();
      // Deliberately does NOT retry an error: a view calling ensure from a
      // render effect would spin on a failing query. Recovery is an explicit
      // `reload()`, behind a Retry control the user can see.
      return Promise.resolve();
    },
    reload,
    invalidate(): void {
      stale = true;
      // The error branch: a resource whose ONLY load failed has never loaded,
      // but a mounted view is still showing that error — without it, a
      // mutation that fixed the world left the view stuck on a stale error
      // until a manual Retry (C1 review, finding 3). Bounded by mutations, so
      // it cannot spin the way an ensure()-retry would.
      if (everLoaded || inFlight !== null || state.value.status === 'error') void reload();
    },
  };
}
