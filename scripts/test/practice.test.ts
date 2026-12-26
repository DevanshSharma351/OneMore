import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allocate, MAX_FUNDS, MAX_RANKS } from '../../apps/onemore/src/planning.ts';
import { five, solve, NO_FUND } from '../../packages/matcher/src/index.ts';

test('practice agrees with the live matcher across eligibility patterns and every departure', () => {
  let seed = 183;
  for (let trial = 0; trial < 300; trial++) {
    const masks = five(
      Array.from({ length: 5 }, () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed >>> 28;
      }),
    );
    const grid = masks.map((mask) => Array.from({ length: 4 }, (_, i) => Boolean(mask & (1 << i))));
    for (let exit = 0; exit <= 5; exit++) {
      assert.deepEqual(
        allocate(grid, exit),
        solve(masks, exit).map((f) => (f === NO_FUND ? -1 : f)),
      );
    }
  }
});
test('different sizes preserve priority, reassign funds and handle missing eligibility', () => {
  const eligibility = [
    [true, true],
    [true, false],
    [false, true],
  ];
  assert.deepEqual(allocate(eligibility), [1, 0, -1]);
  assert.deepEqual(allocate(eligibility, 2), [0, -1, 1]);
  assert.deepEqual(allocate([[false], [false]]), [-1, -1]);
  assert.deepEqual(allocate([[false, true, true]]), [1]);
  const largest = Array.from({ length: MAX_RANKS }, () => Array<boolean>(MAX_FUNDS).fill(true));
  assert.deepEqual(
    allocate(largest),
    Array.from({ length: MAX_RANKS }, (_, i) => (i < MAX_FUNDS ? i : -1)),
  );
});
test('practice rejects malformed, unbounded and invalid exit inputs', () => {
  for (const grid of [[], [[]], [[true], [true, true]], [Array<boolean>(9).fill(true)]]) {
    assert.throws(() => allocate(grid), RangeError);
  }
  assert.throws(() => allocate([[true]], 2), RangeError);
});
