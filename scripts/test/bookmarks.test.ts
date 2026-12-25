import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookmarks } from '../../apps/onemore/src/bookmarks.ts';

const target = { chainId: 84532, contractAddress: '0x1234' } as const;
const base = new URL('https://example.org/receipt/');
const ids = { roundId: `0x${'a'.repeat(64)}`, applicationId: `0x${'b'.repeat(64)}` } as const;
function memory() {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
  };
}

test('receipt shortcuts retain only IDs, normalize case and isolate deployments', () => {
  const db = memory();
  const store = bookmarks(target, base, () => db);
  const other = bookmarks({ ...target, contractAddress: '0x5678' }, base, () => db);
  const input = { ...ids, label: 'private', answer: true };
  store.set(input, true);
  store.set({ ...ids, roundId: `0x${'A'.repeat(64)}` }, true);
  assert.equal(db.length, 1);
  assert.equal(db.getItem(store.key(ids)), '1');
  assert.deepEqual(store.list(), [ids]);
  assert.deepEqual(other.list(), []);
  other.set(ids, true);
  store.set(ids, false);
  assert.deepEqual(store.list(), []);
  assert.deepEqual(other.list(), [ids]);
});

test('malformed shortcuts are ignored and unavailable storage does not block reads', () => {
  const db = memory();
  const store = bookmarks(target, base, () => db);
  for (const extra of ['&rpc=https://invalid.example', '#answer'])
    db.setItem(store.key(ids) + extra, '1');
  db.setItem(store.prefix + '?roundId=bad', '1');
  assert.deepEqual(store.list(), []);
  const blocked = bookmarks(target, base, () => {
    throw new Error('blocked');
  });
  assert.deepEqual(blocked.list(), []);
  assert.throws(() => blocked.set(ids, true), /blocked/);
});
