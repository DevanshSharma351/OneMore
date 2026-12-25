/** Strict wire codecs for links and files. Parse everything from outside before using it. */
import { z } from 'zod';
import {
  bytesToHex,
  concatHex,
  getAddress,
  hexToBytes,
  numberToHex,
  type Address,
  type Hex,
} from 'viem';
import {
  answerCommitment,
  BASE_SEPOLIA_CHAIN_ID,
  LOCAL_CHAIN_ID,
  SCHEMA_VERSION,
  type FactPresentation,
  type PresentationRequest,
} from '@onemore/shared/protocol';
import type { HolderBundle } from './index.ts';

const bytes32 = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/)
  .transform((v) => v.toLowerCase() as Hex);
const signature = z
  .string()
  .regex(/^0x[0-9a-fA-F]{130}$/)
  .transform((v) => v.toLowerCase() as Hex);
const address = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/)
  .transform((v) => getAddress(v) as Address);
const uint64 = z
  .string()
  .regex(/^(0|[1-9][0-9]{0,19})$/)
  .transform(BigInt)
  .refine((v) => v < 2n ** 64n);
const fund = z.number().int().min(0).max(3);

const opening = z.strictObject({ fund, eligible: z.boolean(), salt: bytes32 });
const credential = z.strictObject({
  roundId: bytes32,
  policyHash: bytes32,
  applicationId: bytes32,
  holder: address,
  rank: z.number().int().min(1).max(5),
  expiresAt: uint64,
  commitments: z.tuple([bytes32, bytes32, bytes32, bytes32]),
});
const request = z.strictObject({
  audience: z.string().max(200),
  challenge: bytes32,
  expiresAt: uint64,
});
const presentation = z.strictObject({
  credential,
  issuerSignature: signature,
  opening,
  request,
  holderSignature: signature,
});
const bundle = z
  .strictObject({
    kind: z.literal('onemore/holder-bundle'),
    schemaVersion: z.literal(SCHEMA_VERSION),
    chainId: z.union([z.literal(BASE_SEPOLIA_CHAIN_ID), z.literal(LOCAL_CHAIN_ID)]),
    contractAddress: address,
    credential,
    issuerSignature: signature,
    openings: z.tuple([opening, opening, opening, opening]),
  })
  .refine((b) => b.openings.every((o, i) => o.fund === i), 'Openings must be in fund order.')
  .refine(
    (b) =>
      b.openings.every((o, i) => answerCommitment(b.credential, o) === b.credential.commitments[i]),
    'Answer does not match its commitment.',
  );

/** JSON with bigint as decimal strings, matching the shared v1 conventions. */
export function toJson(value: unknown, space?: number): string {
  return JSON.stringify(value, (_, v) => (typeof v === 'bigint' ? v.toString() : v), space);
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
const toBase64Url = (text: string) => bytesToBase64Url(new TextEncoder().encode(text));
function base64UrlToBytes(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length > 8_000) throw new Error('Malformed data.');
  const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}
const utf8 = (bytes: Uint8Array) => new TextDecoder('utf-8', { fatal: true }).decode(bytes);
const fromBase64Url = (text: string) => utf8(base64UrlToBytes(text));

/** Fixed-width bytes keep the answer QR scannable: version, fields in order, then the audience.
 * Transport only. The signed EIP-712 data and the FactPresentation shape are unchanged.
 */
const PACKED_VERSION = 1;
export function encodePresentation(p: FactPresentation): string {
  const { credential: c, opening: o, request: r } = p;
  const fixed = concatHex([
    numberToHex(PACKED_VERSION, { size: 1 }),
    c.roundId,
    c.policyHash,
    c.applicationId,
    c.holder,
    numberToHex(c.rank, { size: 1 }),
    numberToHex(c.expiresAt, { size: 8 }),
    ...c.commitments,
    p.issuerSignature,
    numberToHex(o.fund, { size: 1 }),
    numberToHex(o.eligible ? 1 : 0, { size: 1 }),
    o.salt,
    r.challenge,
    numberToHex(r.expiresAt, { size: 8 }),
    p.holderSignature,
  ]);
  const head = hexToBytes(fixed);
  const audience = new TextEncoder().encode(r.audience);
  const all = new Uint8Array(head.length + audience.length);
  all.set(head);
  all.set(audience, head.length);
  return bytesToBase64Url(all);
}

export function decodePresentation(s: string): FactPresentation {
  const bytes = base64UrlToBytes(s);
  let at = 0;
  const take = (size: number): Hex => {
    if (at + size > bytes.length) throw new Error('Malformed data.');
    return bytesToHex(bytes.subarray(at, (at += size)));
  };
  const number = (size: number) => Number(take(size));
  const uint = (size: number) => BigInt(take(size)).toString();
  if (number(1) !== PACKED_VERSION) throw new Error('Unsupported answer version.');
  const credentialFields = {
    roundId: take(32),
    policyHash: take(32),
    applicationId: take(32),
    holder: take(20),
    rank: number(1),
    expiresAt: uint(8),
    commitments: [take(32), take(32), take(32), take(32)],
  };
  const issuerSignature = take(65);
  const fundId = number(1);
  const answer = number(1);
  if (answer > 1) throw new Error('Malformed data.');
  const openingFields = { fund: fundId, eligible: answer === 1, salt: take(32) };
  const challenge = take(32);
  const expiresAt = uint(8);
  const holderSignature = take(65);
  // The same strict schema as before still checks every field.
  return presentation.parse({
    credential: credentialFields,
    issuerSignature,
    opening: openingFields,
    request: { audience: utf8(bytes.subarray(at)), challenge, expiresAt },
    holderSignature,
  });
}

export const encodeRequest = (r: PresentationRequest) => toBase64Url(toJson(r));
export const decodeRequest = (s: string): PresentationRequest =>
  request.parse(JSON.parse(fromBase64Url(s)));

export const parseBundle = (json: string): HolderBundle =>
  bundle.parse(JSON.parse(json)) as HolderBundle;
