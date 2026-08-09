import { expect, test } from 'vitest';

import { ValidationError } from '@nerdyapp/core';

import { createResource, describeError } from '../../src/data/resource.js';

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (v: T) => void;
} {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/** Lets queued microtasks drain without depending on a component's tick. */
const flush = (): Promise<void> => new Promise((res) => setTimeout(res, 0));

test('a resource starts idle and loads once on ensure', async () => {
  // Fails if `ensure` reloads unconditionally: every view mount would re-query.
  let n = 0;
  const r = createResource(async () => ++n);
  expect(r.state.value.status).toBe('idle');
  await r.ensure();
  await r.ensure();
  expect(n).toBe(1);
  expect(r.state.value).toEqual({ status: 'ready', value: 1 });
});

test('two concurrent ensures issue one query', async () => {
  // Fails if `ensure` does not share the in-flight promise: n would be 2, and
  // in the app two views mounting in the same tick would double every query.
  let n = 0;
  const d = deferred<number>();
  const r = createResource(async () => {
    n++;
    return d.promise;
  });
  const a = r.ensure();
  const b = r.ensure();
  d.resolve(7);
  await Promise.all([a, b]);
  expect(n).toBe(1);
  expect(r.state.value).toEqual({ status: 'ready', value: 7 });
});

test('invalidating a resource that was never loaded issues no query', async () => {
  // The liveness rule (spec §4.2). Fails if `invalidate` reloads
  // unconditionally: every mutation would then query on behalf of views nobody
  // has opened.
  let n = 0;
  const r = createResource(async () => ++n);
  r.invalidate();
  await flush();
  expect(n).toBe(0);
  await r.ensure();
  expect(n).toBe(1);
});

test('invalidating a live resource reloads it', async () => {
  // Fails if `invalidate` only marks stale: a mounted view would keep showing
  // pre-mutation data until something else happened to call ensure.
  let n = 0;
  const r = createResource(async () => ++n);
  await r.ensure();
  r.invalidate();
  await flush();
  expect(n).toBe(2);
  expect(r.state.value).toEqual({ status: 'ready', value: 2 });
});

test('an invalidate DURING a load does not settle on the stale result', async () => {
  // THE ordering that matters, and the same family as the pause bug: a mutation
  // lands while a read is in flight, so that read returns pre-mutation data.
  //
  // Fails if `invalidate` ignores an in-flight load — the resource settles on
  // `1` and STAYS there, showing data from before the write with no further
  // event to correct it.
  const gates = [deferred<number>(), deferred<number>()];
  let n = 0;
  const r = createResource(async () => gates[n++]!.promise);

  const first = r.ensure();
  r.invalidate(); // arrives while load #1 is in flight
  gates[0]!.resolve(1); // the stale answer
  await first;
  gates[1]!.resolve(2); // the fresh answer
  await flush();

  expect(n).toBe(2);
  expect(r.state.value).toEqual({ status: 'ready', value: 2 });
});

test('the mirror ordering: the fresh load settles BEFORE the stale one', async () => {
  // Tracing async orderings by hand is not proof — write the mirror. Here load
  // #2 completes first and load #1 answers afterwards, so the defence has to be
  // "the older run discards its own result", not "the newer run wins by
  // arriving later".
  //
  // Fails if the generation check is dropped: the late stale answer overwrites
  // the fresh one and the resource ends on `1`.
  const gates = [deferred<number>(), deferred<number>()];
  let n = 0;
  const r = createResource(async () => gates[n++]!.promise);

  void r.ensure();
  r.invalidate();
  gates[1]!.resolve(2);
  await flush();
  gates[0]!.resolve(1);
  await flush();

  expect(r.state.value).toEqual({ status: 'ready', value: 2 });
});

test('a failed load records kind and message and never rejects', async () => {
  // vitest exits non-zero on an unhandled rejection while reporting every test
  // passed (V3-A, and it cost a CI round). `invalidate` calls reload
  // fire-and-forget, so reload must not be able to reject.
  //
  // Fails if the catch is removed: this test errors rather than asserting.
  const r = createResource(async () => {
    throw Object.assign(new Error('rating must be 1..5'), { kind: 'ValidationError' });
  });
  await expect(r.ensure()).resolves.toBeUndefined();
  expect(r.state.value).toEqual({
    status: 'error',
    kind: 'ValidationError',
    message: 'rating must be 1..5',
  });
});

test('ensure does not retry a failed load, but reload does', async () => {
  // Fails if `ensure` retries on error: a view calling ensure from a render
  // effect would spin on a failing query for as long as it stayed mounted.
  let n = 0;
  const r = createResource(async () => {
    n++;
    throw new Error('nope');
  });
  await r.ensure();
  await r.ensure();
  expect(n).toBe(1);
  await r.reload();
  expect(n).toBe(2);
});

test('the SAME refusal reports the same kind through both bindings', () => {
  // MEASURED DIVERGENCE, pinned. The identical refusal reaches this package as
  // a raw ValidationError from core (component tests, and the in-memory
  // binding) but as an IpcError carrying `kind` after crossing structured clone
  // (the product). If describeError read only one of the two, every test would
  // see a different kind from the one production sees — and a view branching on
  // kind would be written against the wrong string, which is precisely the
  // fixture divergence V3-B measured.
  //
  // Fails if the `name` fallback or the `kind` branch is dropped.
  const fromCore = new ValidationError('a subject name cannot be empty');
  const acrossIpc = Object.assign(new Error('a subject name cannot be empty'), {
    name: 'IpcError',
    kind: 'ValidationError',
  });

  expect(describeError(fromCore)).toEqual(describeError(acrossIpc));
  expect(describeError(fromCore).kind).toBe('ValidationError');
});

test('an error is cleared by a later successful load', async () => {
  // Fails if the error state is sticky: a transient failure would leave the
  // view showing an error banner over data it now has.
  let fail = true;
  const r = createResource(async () => {
    if (fail) throw new Error('transient');
    return 42;
  });
  await r.ensure();
  expect(r.state.value.status).toBe('error');
  fail = false;
  await r.reload();
  expect(r.state.value).toEqual({ status: 'ready', value: 42 });
});

test('a live resource keeps its last value while revalidating', async () => {
  // C1 review finding 1: flipping ready → loading on invalidate made every
  // mutation a visible blank, and unmounted FocusBar mid-session on every
  // pause/resume (AppShell gates the overlay on `ready`). Fails if run()
  // clears the ready state before the fresh load settles.
  const gates = [deferred<number>(), deferred<number>()];
  let n = 0;
  const r = createResource(async () => gates[n++]!.promise);
  const first = r.ensure();
  gates[0]!.resolve(1);
  await first;

  r.invalidate();
  expect(r.state.value).toEqual({ status: 'ready', value: 1 });

  gates[1]!.resolve(2);
  await r.ensure();
  expect(r.state.value).toEqual({ status: 'ready', value: 2 });
});

test('invalidating a resource stuck on a failed FIRST load retries it', async () => {
  // C1 review finding 3: this was a silent no-op (everLoaded false, nothing in
  // flight), so a mounted view sat on a stale error after a mutation fixed the
  // world, until a manual Retry. Fails if the error branch is dropped from
  // invalidate().
  let n = 0;
  const r = createResource(async () => {
    n++;
    if (n === 1) throw new Error('nope');
    return n;
  });
  await r.ensure();
  expect(r.state.value.status).toBe('error');

  // No ensure() after this point: a mounted view only ensures on mount, so
  // the reload must come from invalidate() itself — asserting through ensure()
  // would pass against the old code, whose stale flag made ensure() retry.
  r.invalidate();
  await flush();
  expect(r.state.value).toEqual({ status: 'ready', value: 2 });
});
