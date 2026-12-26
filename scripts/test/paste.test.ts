import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pastedReceipt } from '../../apps/onemore/src/paste.ts';

const ref = { roundId: `0x${'a'.repeat(64)}`, applicationId: `0x${'b'.repeat(64)}` } as const;
const link = 'example.org/receipt/?roundId=' + ref.roundId + '&applicationId=' + ref.applicationId;

test('pasted receipt links work with or without https and surrounding spaces', () => {
  for (const text of ['https://' + link, link, '  http://' + link + '\n', 'localhost:5173/' + link])
    assert.deepEqual(pastedReceipt(text), ref);
});

test('incomplete or unsafe pastes explain the problem and never return a reference', () => {
  assert.throws(() => pastedReceipt(ref.roundId), /only an ID/);
  for (const text of [
    '',
    'hello',
    link.slice(0, -1),
    link + '&rpc=https://invalid.example',
    'javascript:alert(1)',
    'ftp://' + link,
    'https://user:pass@' + link,
  ])
    assert.throws(() => pastedReceipt(text), /not a complete/);
});
