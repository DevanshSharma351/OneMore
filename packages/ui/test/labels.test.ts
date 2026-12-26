import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FUNDS } from '@onemore/shared/protocol';
import { explainShortage } from '../src/labels.ts';

test('waitlist explanations handle a full pool, no eligible funds and partial exclusions', () => {
  const full = explainShortage({ ranks: [1, 2, 3, 4, 5], available: [...FUNDS], excluded: [] });
  assert.match(full, /compete for 4 waivers/);
  assert.doesNotMatch(full, /rules out/);
  const none = explainShortage({ ranks: [1], available: [], excluded: [...FUNDS] });
  assert.match(none, /Rank 1 cannot receive a waiver/);
  const partial = explainShortage({
    ranks: [1, 3],
    available: [FUNDS[0]],
    excluded: FUNDS.slice(1),
  });
  assert.match(partial, /Ranks 1, 3 can use at most 1 waiver\./);
  for (const fund of FUNDS.slice(1)) assert(partial.includes(fund));
});
