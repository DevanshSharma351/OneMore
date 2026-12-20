import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { assignments, five, NO_FUND, planRound, solve, type Matrix } from '@onemore/matcher';
import { eligibility, publication } from '../../../scripts/round/example.ts';

const expected = new Map<number, Matrix>([
  [0, [0, 1, 2, 255, 3]],
  [1, [255, 1, 2, 0, 3]],
  [2, [1, 255, 2, 0, 3]],
  [3, [1, 2, 255, 0, 3]],
  [5, [0, 1, 2, 255, 255]],
]);

test('501 distinct partial injections cover all cardinalities', () => {
  assert.equal(assignments.length, 501);
  assert.equal(new Set(assignments.map((a) => a.join(','))).size, 501);
  const counts = [0, 0, 0, 0, 0];
  for (const a of assignments) {
    assert.equal(a.length, 5);
    const funds = a.filter((f) => f !== NO_FUND);
    assert(funds.every((f) => f >= 0 && f <= 3));
    assert.equal(new Set(funds).size, funds.length);
    counts[funds.length] = counts[funds.length]! + 1;
  }
  assert.deepEqual(counts, [1, 20, 120, 240, 120]);
});

test('maximize size before membership and compare the entire membership before fund IDs', () => {
  assert.deepEqual(solve([3, 1, 2, 0, 0]), [1, 0, 255, 255, 255]);
  assert.deepEqual(solve([15, 15, 15, 15, 15]), [0, 1, 2, 3, 255]);
  assert.deepEqual(solve([0, 0, 0, 0, 0]), [255, 255, 255, 255, 255]);
  assert.deepEqual(solve([3, 2, 0, 0, 1], 1), [255, 1, 255, 255, 0]);
});

test('the published 11 answers prove the opening and each specific alternative', () => {
  const { initial, alternatives } = planRound(eligibility, publication);
  assert.deepEqual(initial.funds, expected.get(0));
  assert.deepEqual(initial.shortages, [0, 0, 0, 15, 0]);
  assert.deepEqual(
    alternatives.map((a) => a.exitRank),
    [1, 2, 3, 5],
  );
  for (const { exitRank, decision } of alternatives) {
    assert.deepEqual(decision.funds, expected.get(exitRank));
    assert.deepEqual(decision.shortages, exitRank === 5 ? [0, 0, 0, 15, 0] : [0, 0, 0, 0, 0]);
  }
});

test('every required opening is necessary for the five lists', () => {
  for (const side of ['yes', 'no'] as const) {
    for (const [i, mask] of publication[side].entries()) {
      for (let bit = 1; bit <= 8; bit <<= 1) {
        if (!(bit & mask)) continue;
        const changed = five(publication[side].map((m, j) => (i === j ? m ^ bit : m)));
        assert.throws(() => planRound(eligibility, { ...publication, [side]: changed }), /public/);
      }
    }
  }
});

test('reject malformed, contradictory or out-of-range inputs', () => {
  assert.throws(() => five([1, 2, 3, 4]), /five/);
  for (const bad of [-1, 16, NaN, 1.1, Infinity]) {
    assert.throws(() => solve([bad, 0, 0, 0, 0]), RangeError);
    assert.throws(() => solve(eligibility, bad), RangeError);
  }
  assert.throws(() => solve(eligibility, 6), RangeError);
  assert.throws(() => planRound(eligibility, { ...publication, yes: [8, 6, 4, 1, 8] }), /conflict/);
  assert.throws(() => planRound(eligibility, { ...publication, no: [9, 8, 8, 8, 0] }), /conflict/);
});

// Independent oracle. For each fund, either skip it or fund any unused eligible
// rank. Membership alone is enough, so equal subsets collapse after each step.
function optimalMembership(eligible: Matrix, exit: number): number {
  let groups = new Set([0]);
  for (let fund = 0; fund < 4; fund++) {
    const next = new Set(groups);
    for (const group of groups) {
      eligible.forEach((mask, i) => {
        const rankPriority = 1 << (4 - i);
        if (i + 1 !== exit && mask & (1 << fund) && !(group & rankPriority)) {
          next.add(group | rankPriority);
        }
      });
    }
    groups = next;
  }
  // High bits encode size first, then rank one as the most significant membership bit.
  return (
    Math.max(...Array.from(groups, (g) => g + 32 * g.toString(2).replaceAll('0', '').length)) % 32
  );
}

function membership(funds: Matrix): number {
  return funds.reduce((acc, f) => (acc << 1) | Number(f !== NO_FUND), 0);
}

test('all 512 unknown-answer completions preserve the expected 2,560 recipient sets', () => {
  const unknown: [number, number][] = [];
  publication.yes.forEach((yes, i) => {
    for (let bit = 1; bit <= 8; bit <<= 1) {
      if (!((yes | publication.no[i]!) & bit)) unknown.push([i, bit]);
    }
  });
  assert.equal(unknown.length, 9);
  let comparisons = 0;
  for (let version = 0; version < 2 ** unknown.length; version++) {
    const masks: number[] = [...publication.yes];
    unknown.forEach(([i, bit], j) => {
      if (version & (1 << j)) masks[i] = masks[i]! | bit;
    });
    const completion = five(masks);
    for (const [exit, answer] of expected) {
      const oracle = optimalMembership(completion, exit);
      assert.equal(oracle, membership(answer));
      assert.equal(membership(solve(completion, exit)), oracle);
      comparisons++;
    }
  }
  assert.equal(comparisons, 2560);
});
