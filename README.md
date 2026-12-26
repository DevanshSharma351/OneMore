# OneMore

[Team status and remaining work](PROJECT-STATUS.md) · [Build and verify the app](docs/HOSTING.md)

When a student gives up a tuition waiver, can another student use it? OneMore records the original offer, the reason for waiting and every permitted replacement before anyone withdraws. A student can then check the outcome with the same application reference, even if the college portal is offline.

This is a **ChainShift PS-04 prototype** with five fictional applicants and four equal ₹25,000 tuition waivers. The contract records decisions. It holds no money and issues no tokens.

**Developers** can start with the [shared signing and receipt protocol](docs/PROTOCOL.md), [signed Kabir example](packages/shared/examples/v1.json) and [operator guide](docs/OPERATIONS.md). For the walkthrough, use the [two-minute demonstration](docs/REHEARSAL.md).

## Open the app

Use Node 24 and npm 10 or newer. Start OneMore from the repository root.

```sh
npm ci --ignore-scripts
npm run dev
```

Open [localhost:5173](http://localhost:5173). The [unified application](apps/onemore) serves six direct links from one origin. Select **How it works** for step-by-step help on each screen. The sun and moon switch remembers your preference on this device.

- **[Overview](http://localhost:5173/overview/)** accepts a receipt from any round on the configured [Base Sepolia deployment](docs/DEPLOYMENT.md). Choose a public sample or paste your link. Once offers open, compare the opening list with each approved departure. **Recorded** identifies the actual outcome. Previews never submit a transaction.
- **[Practice](http://localhost:5173/overview/?practice=1)** lets you try 1–16 ranked students and 1–8 one-place funds. Set the common amount, name the funds, edit eligibility and compare a departure. Drafts survive tab switches until reset or reload. The simulation issues no credentials and creates no receipts. The deployed contract still uses five students, four fixed funds of ₹25,000 each and at most one withdrawal.
- **Receipts** accepts a receipt URL. You can also choose a sample without a wallet. Expand **Why this result? Compare outcomes** and compare exits 3 and 5. Use **Save on this device** to keep the two public IDs for a fresh lookup later. Anyone using this browser can open a saved link. Share a QR code or copy the link to check it on another device. **Watch for changes** checks every 15 seconds while visible. It stops on finalization or error.
- **Verify** accepts the same link or a round ID. Send the request link or QR to the student. The five-minute countdown ends with an option to restart. The holder can import a matching kit in place, review the answer and sign or decline. The verifier checks the two signatures and compares the credential digest to registration separately.
- **Wallet** accepts a fictional student kit by file, drop or paste. Review the label and round before saving. A kit with a test key is stored in this browser. The coordinator can prepare kits with `npm run issue -- <fresh-label>` and publish a round using the [operator guide](docs/OPERATIONS.md). Keep the files private. Use test wallets only.

Run `npm run build:app` to produce one static release in `apps/onemore/dist/`. See the [hosting guide](docs/HOSTING.md) for preview, deployment and public verification. The earlier standalone Workers use a different test contract and have not been updated to the unified build.

The standalone operator preview remains available through `npm run preview:base`. With Foundry installed, `npm run replay:base` checks all four exits and the no-exit deadline on a local fork. Neither command changes public records.

## Run the decision engine

Use Node 24, npm 10 or later and [Foundry](https://getfoundry.sh/). The tested Foundry release is 1.7.1. The first Solidity build fetches the pinned 0.8.39 compiler.

```sh
npm ci --ignore-scripts
npm run check
npm run demo
```

The demo launches a disposable Anvil node, signs five fresh rounds, sends transactions, reads the results back and shuts down. No wallet setup or faucet is needed. For an interactive run, use `npm run local`. Open the printed preview link, choose Isha’s round, type `isha` in the terminal and select **Check again** on the original receipt. Repeat with Zoya’s round and `zoya`. Type `quit` to stop. For a phone on the same trusted Wi-Fi, see the [QR rehearsal](docs/OPERATIONS.md#local-rehearsal).

| Scenario | Meera | Arjun | Isha | Kabir | Zoya | Funded |
| --- | --- | --- | --- | --- | --- | --- |
| Opening or no exit | General | Engineering | Hostel | Waiting | First-year | 4 |
| Meera exits | Left | Engineering | Hostel | General | First-year | 4 |
| Arjun exits | Engineering | Left | Hostel | General | First-year | 4 |
| Isha exits | Engineering | Hostel | Left | **General** | First-year | **4** |
| Zoya exits | General | Engineering | Hostel | **Waiting** | Left | **3** |

After Isha leaves, a vacancy-only refill leaves Hostel empty. Reassigning Arjun to Hostel and Meera to Engineering frees General for Kabir. Everyone who stays keeps the same benefit. When Zoya leaves, none of the four remaining applicants can use First-year. Leaving it empty is the correct outcome.

## How the decision is checked

1. Two mock sponsors sign the same [EIP-712](https://eips.ethereum.org/EIPS/eip-712) policy, including the ordered roster hash, issuer, fund rules, equal value, allowed source changes and deadlines.
2. An issuer signs four salted commitments per holder. A holder can present a single fact privately. Publishing a set of openings requires a separate holder signature. The contract verifies each consent and opening before freezing a unique roster.
3. The [matcher](packages/matcher/src/index.ts) ranks all 501 partial one-to-one assignments by funded count, priority membership and lowest fund sequence. It produces the opening and one replacement per offered rank.
4. The [contract](contracts/src/OneMore.sol) accepts an award only with a verified yes. Every waitlisted person needs a [shortage witness](contracts/src/DecisionVerifier.sol). For Kabir, ranks 1–4 all have a verified no for First-year. Even if every hidden answer were yes, those four applicants could use at most three funds.
5. All alternatives are checked atomically. An offered wallet can activate only its own replacement before the deadline. The first exit is final. If nobody leaves, anyone can finalize the original list from the deadline onward. No issuer or server is required for either action.

## Checks and limits

- `npm run test:protocol` checks the shared example with viem alone. `npm run check` also checks formatting, the generated ABI, strict TypeScript, matcher tests, Foundry tests and real Anvil transactions.
- Run `npm run test:exhaustive` to compare all 1,048,576 possible matrices and their one-exit lists against a second algorithm. A separate test checks all 512 possible completions of the nine hidden answers, across the opening and four exits. All 2,560 comparisons concern recipient membership. The onchain verifier checks eligibility, priority and continuity. The lowest fund-ID tie-break is a display choice made by the matcher.
- [Test evidence and trust assumptions](docs/VERIFICATION.md) cover failures, gas, privacy and scope. The operator CLI and private fixtures stay outside the app.
- The public test network is [Base Sepolia](https://docs.base.org/get-started/connect-to-base), chain 84532. Pin the [confirmed development contract](packages/shared/deployments/84532/contract.json) for integration. Keep the offline vector and local Anvil manifests out of a deployed verifier.
