# OneMore

[Team status and remaining work](PROJECT-STATUS.md) · [Build and verify both sites](docs/HOSTING.md)

When a student gives up a tuition waiver, can another student use it? OneMore records the original offer, the reason for waiting and every permitted replacement before anyone withdraws. A student can then check the outcome with the same application reference, even if the college portal is offline.

This is a **ChainShift PS-04 prototype** with five fictional applicants and four equal ₹25,000 tuition waivers. The contract records decisions. It holds no money and issues no tokens.

**Developers** can start with the [shared signing and receipt protocol](docs/PROTOCOL.md), [signed Kabir example](packages/shared/examples/v1.json) and [operator guide](docs/OPERATIONS.md). For the walkthrough, use the [two-minute demonstration](docs/REHEARSAL.md).

## Check a live receipt

The [development contract](https://sepolia.basescan.org/address/0xCd83794f9d4B8a9Df746ad8dD68e240D7F6B6E7B) is live on Base Sepolia. Use Node 24 to read the two public rounds without a wallet, private files or Foundry.

```sh
npm ci --ignore-scripts
npm run preview:base
```

Open the printed URL. Choose Isha’s or Zoya’s round to check Kabir’s receipt. For a phone on the same trusted Wi-Fi use `npm run preview:base -- --phone`. The browser reads the public chain directly. See [deployment evidence](docs/DEPLOYMENT.md) for the manifests, opening transactions and reproducible checks.

With Foundry installed, run `npm run replay:base` to test all four withdrawals and the no-exit deadline against a local copy of the public rounds. It needs no signing keys or test ETH. The public records stay unchanged.

## Use the student app and verifier

| App | Hosted at | What it does |
| --- | --- | --- |
| [Independent verifier](apps/verifier) | [onemore-verify-aryan](https://onemore-verify-aryan.aruu13579.workers.dev) | Checks a receipt or a single shared fact, with no wallet or account |
| [Student app](apps/student) | [onemore-student-aryan](https://onemore-student-aryan.aruu13579.workers.dev) | Holds a credential, shares one fact and gives up a waiver |

The hosted copies currently read a **separate test contract**, `0xDE28c0a5F385F1baa32e89bFb0777e125C2c992c`, so they won't find the public development rounds above. To run both apps against the development contract, use two terminals:

```sh
npm run dev -w @onemore/verifier   # http://localhost:5173
npm run dev -w @onemore/student    # http://localhost:5174
```

In the development verifier, choose **Try a live fictional receipt**. Open **Why this result? Compare outcomes**. The verifier reads all approved lists and the five public evidence masks at one checked block. Choose rank 3 to see four funded students and rank 5 to see three. Comparisons never send transactions or change the recorded receipt. Expand **Receipt details** for confirmed history.

To check one fact, open **Check one fact** in the verifier and choose a round and a fund. The student opens the request, signs that one answer and sends it back. The verifier checks the signatures itself, against the issuer and policy stored on chain. The presentation opens only the requested answer. Prior public registration can reveal additional answers. The verifier separately checks whether the exact credential digest was registered.

The student app needs a credential file. `npm run issue -- <label>` creates five fictional students, with their credential files in `.local/`. Those files contain disposable test keys: never commit or upload them. The coordinator then publishes the round as described in the [operator guide](docs/OPERATIONS.md).

Run `npm run build:sites` to build both apps for the listed hosts and `npm run verify:sites` after upload to compare both sites against those files. Both apps read public servers directly and switch to a backup if one fails. If none can be reached, they say **Unable to verify**. See the [hosting guide](docs/HOSTING.md) for builds, contract choice and security headers.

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
- [Test evidence and trust assumptions](docs/VERIFICATION.md) cover failures, gas, privacy and scope. Neither the reference CLI nor its fixtures are the end-user app. Developer B owns the two apps, issuer and wallet UX.
- The public test network is [Base Sepolia](https://docs.base.org/get-started/connect-to-base), chain 84532. Pin the [confirmed development contract](packages/shared/deployments/84532/contract.json) for integration. Keep the offline vector and local Anvil manifests out of a deployed verifier.
