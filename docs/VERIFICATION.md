# Verification and limits

Reproduce with `npm run check` and `npm run demo` from the root. These are engineering checks of a bounded prototype. They do not constitute an independent security audit.

| Layer          | Evidence                                                                                                                                                                                                                                                                                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared v1      | [viem tests](../scripts/test/protocol.test.ts) and [Solidity test](../contracts/test/Protocol.t.sol) read the same JSON, verify both sponsors, the issuer and exact holder consent, and check the public answer openings. A test-only adapter reproduces the offline vector's fixed domain. Production code always derives the domain from the actual chain and contract. |
| Matcher        | [Independent membership oracle](../packages/matcher/test/matcher.test.ts) checks the 501 partial assignments, every removal of one of the 11 disclosures, and all 2,560 comparisons. It assigns funds to ranks using sets of possible recipient groups, independent of the matcher's ranked enumeration.                                                                  |
| Registration   | [Foundry tests](../contracts/test/Registration.t.sol) check domain separation, replay, malformed signatures, roster order, duplicate holders, ranks and IDs, exact consent, answer binding, expiry, access control, cutoffs and freeze.                                                                                                                                   |
| Offers         | [Foundry tests](../contracts/test/Decisions.t.sol) check batched alternatives, unproven awards, repeated funds, omitted exclusions, priority, wrong wallets, exit binding, round isolation and deadline boundaries.                                                                                                                                                       |
| Operator input | [Input tests](../scripts/test/input.test.ts) exercise strict JSON parsing, signature and deployment validation, altered openings and missing disclosures.                                                                                                                                                                                                                 |
| Transactions   | [Anvil tests](../scripts/test/round.integration.ts) send real signed transactions to a disposable local chain, check all five scenarios and event history, resume a partial round, detect a duplicate retry and fail on a disconnected RPC.                                                                                                                               |
| Reader         | [Link checks](../scripts/test/reader.test.ts) and the [local preview test](../scripts/test/preview.integration.ts) check QR field restrictions, read-only RPC access, no local file route, unchanged application references, and failure on a wrong code hash or disconnected chain.                                                                                      |

## Browser and registration checks

With desktop Chrome installed, run `npm run test:browser` for the network-blocked journey or `npm run test:browser -- --live` to include the first configured public sample. The live check verifies consent, creates an application-specific challenge locally and opens the matching kit prompt. It sends no transaction.

The public disclosure panel reads the original registration event and direct transaction at the pinned contract. It matches the transaction and block hashes, compares the credential with the registered digest and round policy, verifies issuer and holder signatures, and recomputes each published commitment and disclosure mask. An unavailable historical transaction or an indirect registration cannot produce a verified panel. This is historical evidence, independent of a fresh holder proof.

## Full matrix check

Run `npm run test:exhaustive` for the longer, offchain check. A separate [augmenting-path algorithm](../scripts/test/exhaustive.ts) agreed on membership for all 1,048,576 possible eligibility matrices and their 4,007,197 legal one-recipient exits. All 5,055,773 lists also passed the independent checks for eligibility, uniqueness, shortage witnesses, exit coverage and continuing recipients. This run supplies every answer to the model. The 512-completion test separately covers the selective-disclosure example. Neither count represents Solidity transactions.

## Independent deployment check

Run `npm run verify:base` from a clean checkout with the public manifests. The [build comparison](../scripts/deploy/network.ts) requires an exact match between the local creation bytecode and the original deployment transaction. It reads the runtime hash and checks the deployment receipt, address, rules and coordinator. The [round audit](../scripts/round/verify.ts) compares each opening transaction and its decision events to the stored lists and current rank-4 receipt, including after a withdrawal. Local tests deliberately change the contract address, transaction hash, round ID, sample ID and deadline. Each mismatch fails. This verifies the published prototype against an RPC and the local build. It cannot establish that real identities or eligibility claims are accurate.

## Receipt rehearsal

The local preview was exercised at 360 and 390 CSS pixels. Isha's exit changed the original reference to General while preserving the opening waitlist record. Zoya's exit kept it waitlisted. An invalid URL and a stopped Anvil node both showed “Unable to verify” and retry. Both generated QR samples were rasterized and independently decoded at widths of 175, 205, 230, 244 and 460 pixels. Testing on a physical second device remains a separate step.

## Static review

Slither 0.11.6 analyzed the entry point with solc 0.8.39 and 102 detectors. After review, the remaining four findings were low-severity comparisons of block time against the setup and withdrawal deadlines. The deadlines deliberately use chain time. The Foundry suite tests both sides of the boundary. The compiler also warns about a future reserved identifier in the pinned OpenZeppelin dependency.

The direct compiler invocation avoids unresolved inherited contracts reported by the Foundry import mode. Run from the repository root, with the pinned native compiler available as `solc` and Slither installed.

```sh
slither contracts/src/OneMore.sol --compile-force-framework solc \
  --solc-remaps '@openzeppelin/=node_modules/@openzeppelin/' \
  --solc-args "--allow-paths .,node_modules --optimize --evm-version cancun" \
  --exclude-dependencies --filter-paths 'node_modules|test/' --fail-medium
```

## Why the shortage check works

The four funds have unit capacity. A verified assignment is a matching. For each active waitlisted student, the witness must include that student and may include only earlier, funded, nondeparted ranks. Its possible funds include every answer except a verified no. If the group has more people than possible funds, there is no matching that adds this student while retaining the earlier recipients. Checking each omission in priority order gives a maximal independent group of applicants. Because matchable subsets form a transversal matroid, this greedy priority rule achieves maximum cardinality. The actual verified awards supply feasibility.

For this example, seven yes answers support all funded pairs. The four First-year exclusions prove that the first four ranks can use at most three sources. The nine hidden answers can vary without changing who receives a waiver. This statement covers membership in this specific example. A different matrix can require different openings.

## Example Anvil measurements

Foundry 1.7.1, solc 0.8.39, Cancun, optimizer 200 runs. Runtime bytecode measured 11,979 bytes. The following values are illustrative gas units. Random calldata changes gas slightly. Base Sepolia transaction cost also includes network-dependent fees.

| Action                                                     |    Measured gas |
| ---------------------------------------------------------- | --------------: |
| Deployment                                                 |       2,654,722 |
| Round creation, registration × 5, freeze and open combined | about 1,227,000 |
| One withdrawal with all receipt updates                    |    about 75,000 |
| No-exit finalization                                       |    about 68,150 |

## Trust boundary

- The deployer selects the issuer and mock sponsors. Their independent signatures bind one policy, but the prototype does not establish institutional accreditation. The issuer is trusted to resolve identity, eligibility and rank. The protocol cannot detect two wallets belonging to the same person.
- Only the coordinator can prepare a round. It can delay or abandon setup before opening. It cannot amend a frozen roster, change the approved decisions after opening, withdraw for a student, or block permissionless finalization.
- Publication consent covers exactly the recorded openings. A private one-fact presentation is separate. Wallets, ranks, commitments, public answers, transactions and inferred patterns can be linkable. Random IDs are references, not access controls. Use test-only accounts and fictional data.
- Fresh 32-byte random salts are generated by the synthetic adapter. The contract checks commitments and nonzero salts. Entropy and secrecy depend on the issuer. No claim of anonymity, zero-knowledge proof or revocation support is made.
- Exactly five ranked applications, four one-seat equal-value funds, EOA signatures, a single exit and no cash settlement are supported. The current design deliberately avoids a scaling claim. The onchain verifier does not force a specific ordering among equally valid funding sources.
- Deadlines use block timestamps in seconds. The sequencer determines inclusion. Leave a buffer before the deadline. After expiry, if nobody withdrew, a finalization transaction is required to change phase from open to final.
- Reads depend on an honest, available RPC and trusted deployment configuration. A stale or missing chain, failed call or mismatched code must fail visibly. End-to-end device, wallet and public-hosting tests belong to the combined app rehearsal.
