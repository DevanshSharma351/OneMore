import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import {
  deploymentSchema,
  factPresentationSchema,
  manifestSchema,
  receiptSchema,
  roundInputSchema,
  serialize,
} from '../round/input.ts';

const dir = new URL('../../packages/shared/schema/', import.meta.url);
const check = process.argv.includes('--check');
if (!check) mkdirSync(dir, { recursive: true });
for (const [file, schema] of [
  ['deployment', deploymentSchema],
  ['fact-presentation', factPresentationSchema],
  ['receipt', receiptSchema],
  ['round-input', roundInputSchema],
  ['round-manifest', manifestSchema],
] as const) {
  const output = new URL(file + '.schema.json', dir);
  const json = serialize(z.toJSONSchema(schema, { io: 'input', reused: 'ref' }));
  if (check) {
    if (readFileSync(output, 'utf8') !== json)
      throw new Error(file + ' schema changed. Run npm run build.');
  } else writeFileSync(output, json);
}
