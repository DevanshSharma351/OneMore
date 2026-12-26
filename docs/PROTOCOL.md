# OneMore v1 · handoff for both developers

**Start here.** Use the same workspace on both branches. Do not retype the signing schema or edit the generated ABI. Agree on any changes to this document, the example, the contract and both consumers in one review.

| Need                                                 | Import or open                                                                                                                                                                                     |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Signatures, types, fund order, constants and helpers | [`@onemore/shared/protocol`](../packages/shared/src/protocol.ts)                                                                                                                                   |
| viem contract calls and events                       | [`@onemore/shared/abi`](../packages/shared/src/generated/oneMore.ts)                                                                                                                               |
| One signed Kabir example, digests and receipt        | [v1.json](../packages/shared/examples/v1.json)                                                                                                                                                     |
| Runnable signing and encoding checks                 | [protocol.test.ts](../scripts/test/protocol.test.ts)                                                                                                                                               |
| Private JSON schemas                                 | [One-fact presentation](../packages/shared/schema/fact-presentation.schema.json) · [Local round input](../packages/shared/schema/round-input.schema.json)                                          |
| Public JSON schemas                                  | [Deployment](../packages/shared/schema/deployment.schema.json) · [Round manifest](../packages/shared/schema/round-manifest.schema.json) · [Receipt](../packages/shared/schema/receipt.schema.json) |
| Browser-safe receipt links and pinned reads          | [`@onemore/shared/reader`](../packages/shared/src/reader.ts)                                                                                                                                       |
| Confirmed chain, contract and two live samples       | [Base Sepolia development records](DEPLOYMENT.md)                                                                                                                                                  |
| Contract interface                                   | [IOneMore.sol](../contracts/src/IOneMore.sol)                                                                                                                                                      |

```sh
git clone --branch main https://github.com/DevanshSharma351/OneMore.git
cd OneMore
git switch -c b/integration
npm ci --ignore-scripts
npm run test:protocol
```

Use Node 24 and npm workspaces. No Foundry install, wallet, or live chain is required for that check. The example is an offline test vector at its fixed `asOf` time. Its domain address is a dummy signing input. Never send a transaction there. Import examples only in tests and explicit local development.

Run `npm run preview:base` to compare your own receipt against both live development samples. For a wallet rehearsal, sign a fresh round with test accounts you control. The published sample holder keys stay private to their operator.

### Which file goes where

All five schemas use JSON Schema draft 2020-12. Import a schema with a path such as `@onemore/shared/schema/receipt.schema.json`. The schema files describe the transport format and contain no example records. Run `npm run schema:check` to detect drift.

| Payload            | Producer and consumer                                                | Valid example                                                                                                                       |
| ------------------ | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `FactPresentation` | B's holder app shares one opening with the intended private verifier | `fact` in the [offline vector](../packages/shared/examples/v1.json)                                                                 |
| `RoundInput`       | B supplies A with a local-only signed file                           | Generate locally with `npm run round -- prepare <fresh-label>` on a machine with the development manifest. Keep the result private. |
| `Deployment`       | A supplies the trusted contract for every page                       | [Development deployment](../packages/shared/deployments/84532/contract.json)                                                        |
| `RoundManifest`    | A supplies a confirmed round and sample reference                    | [Isha](../packages/shared/deployments/84532/dev-isha.json) or [Zoya](../packages/shared/deployments/84532/dev-zoya.json)            |
| `Receipt`          | B reads the current result from the pinned contract                  | `expected.waitlisted` in the offline vector or `npm run round -- read dev-isha`                                                     |

Passing JSON validation only establishes the shape. The verifier still checks signatures, audience, challenge, expiry and the selected commitment. Use the pinned chain reader for decisions and A's preflight for registration. A JSON file alone cannot establish eligibility or a current award.

## Who builds what

- **A** owns the contract, matcher, deploy and round scripts, generated ABI and deployment records.
- **B** owns issuance, wallet actions, private presentation, student app and independent verifier. Start with `fact` and `expected.waitlisted` in the example. Keep private fields and test fixtures out of the production bundle.
- **Both** share the v1 exports. B can add synthetic fixtures and UI types. Coordinate changes to signed fields and root configuration. All people and awards in this demo are fictional.

## Wire format

| Value          | Agreement                                                                                                                                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Network        | Base Sepolia `84532` for a published app. Local Anvil `31337` for tests only. Pin the chain and contract outside user input.                                                                                                    |
| EIP-712 domain | `{ name: 'OneMore', version: '1', chainId, verifyingContract }` from `domain()`. All four signatures use this domain. EOA signatures are 65 bytes.                                                                              |
| IDs            | Fresh, nonzero, cryptographically random `bytes32` values per round and per application. Use `0x` and 64 hex digits. No student identifier or name.                                                                             |
| Numbers        | Rank 1–5. Fund 0–3, or 255 for none. JSON encodes uint64 timestamps and the deployment block as unsigned decimal strings. Convert timestamps to `bigint` for viem. Other numbers are JSON integers. All times are Unix seconds. |
| Fund order     | 0 General, 1 Engineering, 2 Hostel, 3 First-year. One seat each, equal ₹25,000 tuition waiver.                                                                                                                                  |
| Masks          | Bit `1 << fund` indicates that fund. An unset disclosure bit is unknown. A shortage mask uses `1 << (rank - 1)` instead. A five-entry list is always in rank order.                                                             |

## Sign in this order

Each helper returns an object suitable for viem's `signTypedData`, `hashTypedData` and local `verifyTypedData`. The [source](../packages/shared/src/protocol.ts) fixes field order, casing and integer widths. Use the full EIP-712 digest as a reference to a signed record.

1. Generate the five opaque application IDs in resolved rank order. Two distinct sponsors sign `policyMessage(domain, policy)`. Use `priorityHash(idsByRank)`, `FUND_RULES_HASH`, `benefitInr: 25000`, `allowSourceChanges: true` and a separate trusted issuer. Finish creating, registering, freezing and opening **before** `registrationDeadline`. Set `withdrawalDeadline` later.
2. Generate a fresh random 32-byte salt **for each answer** with a secure random source. `answerCommitment({roundId, applicationId}, {fund, eligible, salt})` is the EIP-712 struct hash of Answer, without the domain prefix. The four commitments follow fund order. Never hash a JSON string or a packed variable-length encoding.
3. Set `credential.policyHash = hashTypedData(policyMessage(domain, policy))`. The issuer signs `credentialMessage(domain, credential)`. The rank must correspond to the ID at that rank. Set `expiresAt >= withdrawalDeadline`. The issuer is trusted for the student's identity, priority and eligibility.
4. Set `digest = hashTypedData(credentialMessage(domain, credential))`. For registration the holder signs `publicationMessage(domain, digest, publicMask)`. Submit exactly the indicated openings, once each. A signature for another mask, contract, chain, answer set or application fails.

### Private one-fact flow

Use a separate `FactPresentation` for B's verifier. The verifier makes a fresh challenge, binds its own origin as `audience` and chooses a short expiry. The holder signs `presentationMessage(domain, digest, fund, request)`. Share the credential, issuer signature, **one** opening, original request and holder signature. The recipient sees the credential metadata, holder address, rank, expiry and four commitments. Only the selected answer and its salt are opened in this exchange.

Check the pinned issuer, policy and domain independently. Check the credential expiry, expected fund, request origin, unused challenge and time limit against the verifier's own request. Recompute the selected commitment, then verify both signatures locally. Consume the challenge once. Never send a private opening to RPC or include it in a receipt link. This is selective disclosure, with no anonymity or zero-knowledge claim.

### Public round input from B to A

Exchange a local-only `RoundInput` outside version control under `.local/`. The order of `registrations` and `privateEligibility` must match the resolved priority. All five holders use fresh test wallets. Only deliver the openings approved for publication. The private masks allow the local operator to calculate the lists without receiving the other salts.

```ts
const input: RoundInput = {
  schemaVersion: 1,
  chainId,
  contractAddress,
  policy,
  approvalA,
  approvalB,
  registrations: [meera, arjun, isha, kabir, zoya],
  privateEligibility, // five 4-bit masks, local operator only
};
// Each registration matches example.registration
// { credential, issuerSignature, publicMask, consent, openings }
```

| Rank      | Publish yes          | Publish no | publicMask |
| --------- | -------------------- | ---------- | ---------- |
| 1 · Meera | General, Engineering | First-year | 11         |
| 2 · Arjun | Engineering, Hostel  | First-year | 14         |
| 3 · Isha  | Hostel               | First-year | 12         |
| 4 · Kabir | General              | First-year | 9          |
| 5 · Zoya  | First-year           | —          | 8          |

Registration calldata and logs are public and permanent, including the holder's address, rank and consented answers. The private fact exchange is a different action. The public record may allow inferences even about unopened answers. Never use real student data or a wallet that holds real funds.

## Receipt and wallet calls

A supplies a `RoundManifest` with `schemaVersion`, `chainId`, `contractAddress`, `deploymentBlock`, `deploymentTx`, `runtimeCodeHash`, `roundId`, `sampleApplicationId` (rank 4), `openingTx` and `withdrawalDeadline`. Verify chain ID at RPC and pin the address and code hash to the trusted deployment. The receipt QR contains only the verifier origin and path plus `?roundId=0x…&applicationId=0x…`. Never accept a chain, RPC URL or contract override from the QR.

```ts
import deployment from '@onemore/shared/base-sepolia.json' with { type: 'json' };
import type { Deployment } from '@onemore/shared/protocol';
import {
  createReceiptReader,
  createReceiptHistoryReader,
  parseReceiptLink,
} from '@onemore/shared/reader';

// Only the trusted, bundled deployment is a build input. The link supplies two IDs.
const rpc = 'https://sepolia.base.org';
const ref = parseReceiptLink(new URL(location.href));
const readReceipt = createReceiptReader(deployment as Deployment, rpc);
const receipt = await readReceipt(ref);

// Fetch separately when the user requests history.
const readHistory = createReceiptHistoryReader(deployment as Deployment, rpc);
const { changes, blockNumber } = await readHistory(ref);
```

| Field                            | Meaning                                                                                                               |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `included`, `rank`               | Registered application, including after withdrawal. An unknown ID returns false and rank 0. An unknown round reverts. |
| `openingStatus`, `currentStatus` | 0 Unknown, 1 Included, 2 Waitlisted, 3 Offered, 4 Withdrawn. Before opening both report Included for a registered ID. |
| `openingFund`, `currentFund`     | Fund ID or 255. General is **0**. Check the sentinel explicitly.                                                      |
| `reason`                         | 0 None, 1 Shortage, 2 Withdrawn, 3 Promoted from the waitlist, 4 Reassigned to a different source.                    |
| `phase`                          | 0 Registering, 1 Frozen, 2 Open, 3 Final. The next receipt after a successful withdrawal is already Final.            |

For Anvil development only, pass `{ local: true }` as the third argument and use the current 31337 manifest. The helper checks chain ID, deployment block and runtime code hash and reads the receipt at the same block as the code. Catch errors from link parsing and all reads.

- Read without a wallet. RPC failure, unknown round, mismatched deployment or invalid identifiers must show **Unable to verify** with retry. An unknown application on a known round has its own honest “No record” state. Never substitute the example.
- The history reader queries `ReceiptUpdated` by both IDs and returns registration, opening and finalization in order as they become available. Each change includes `transactionHash`, `blockNumber`, `phase`, `status`, `fund` and `reason`. The response also contains the receipt at the pinned head block. Link transactions to the pinned explorer. Report unavailable history separately and offer retry. Do not infer a missing event from an RPC error.
- The default public RPC limited log queries to 200 blocks during our tests. The helper searches historical state for transitions and then reads at most 200 blocks per query. Custom queries can use `logRanges(firstBlock, lastBlock)` for inclusive windows, newest first. Start with `BigInt(manifest.deploymentBlock)` and pin the head before scanning.
- `getRound` supplies phase, current exit rank and deadlines. `getDecision(roundId, exitRank)` returns the approved list. Use exit 0 for the opening. `getEvidence(roundId, rank)` returns the yes and no masks.
- Only a current opening recipient can call `withdraw(roundId)` before the deadline. Check network, simulate, request the holder's confirmation, wait for a successful receipt and refresh the original reference. One exit automatically activates the matching list. At the deadline anyone may call `finalize(roundId)` to retain the opening if nobody left.
- Kabir begins waitlisted with shortage mask 15. Ranks 1–4 cannot use First-year, leaving at most three sources for four people. In a fresh Isha round he moves to General (reason 3). In a fresh Zoya round he stays waitlisted (reason 1). The original receipt remains readable in both cases.

## Integrated browser checks

- `createDecisionReader` checks the receipt, opening, approved exits and public masks at one block. Each award needs a disclosed yes. Unknown answers count as possible sources for the shortage calculation. Comparison mode only changes the local table.
- `createRegistrationReader` returns the digest and disclosure mask from the unique matching `Registered` event. A valid one-fact signature can exist before registration. Only a digest match establishes that the same signed credential was registered.
- The student app accepts requests for its configured verifier origin. It checks the round, fund, expiry and audience, prompts for a holder when several match and previews the selected answer. The verifier uses Web Locks to consume a request once across tabs in the same browser profile. Clearing site storage also clears pending requests.
- Test keys and complete kits stay in local browser storage until removed. Use a dedicated test profile. Registration consent for this demo is generated by the mock issuer script using synthetic holder wallets. The browser asks separately before a private presentation or an irreversible withdrawal.
