# OneMore

**A student can prove one eligibility fact and check a tuition waiver decision after the college portal closes.**

**[Open OneMore](https://onemore.sharmadevansh7860.workers.dev/)** · [Watch the 1:45 demo](https://raw.githubusercontent.com/DevanshSharma351/OneMore/main/docs/submission/OneMore.mp4) · [Download six slides](https://raw.githubusercontent.com/DevanshSharma351/OneMore/main/docs/submission/OneMore.pptx) · [Inspect the contract](https://sepolia.basescan.org/address/0xCd83794f9d4B8a9Df746ad8dD68e240D7F6B6E7B) · [Run locally](#run-locally)

![OneMore in dark mode with the proof and receipt entry points](docs/media/one-more.png)

[ChainShift 2026](https://hack4hack.com/hackathons/chainshift-2026-web3-hackathon) · **PS-04, Identity, privacy and credentials** · Base Sepolia, chain **84532**

An aid officer needs to know whether a student qualifies for a hostel waiver. A complete application file reveals more than the officer needs. OneMore lets the student answer that question with a signed yes or no. If a place opens up, the same receipt shows who qualifies and how the allocation changed.

> **Testnet only.** All students and institutions are fictional. Rupee amounts describe tuition waivers in the example. The contract holds no money, issues no tokens and moves no assets. Never import real student data or a personal wallet key.

## How it works

```mermaid
---
config:
  look: handDrawn
  themeVariables:
    lineColor: "#868e96"
  flowchart:
    wrappingWidth: 420
    nodeSpacing: 40
    rankSpacing: 36
---
flowchart TD
    apply["<b>1. Students apply for fee waivers</b><br/>Each waiver has its own rules. The college ranks<br/>the students and signs what each one qualifies for."]
    plan["<b>2. A plan is made for every case</b><br/>Who gets a waiver now, who has to wait,<br/>and what happens if someone with a waiver leaves."]
    check["<b>3. The contract checks it and makes it public</b><br/>A plan that skips someone unfairly is rejected.<br/>After this, even the college can't change it."]
    ask{{"<b>4. Does a student give up their waiver?</b>"}}

    apply --> plan --> check --> ask

    ask --> no["<b>No</b><br/>The results stay as they are<br/>and become final after the deadline."]
    ask --> yes["<b>Yes</b><br/>The contract switches to the plan<br/>already made for exactly this case."]

    yes --> gets["<b>Someone waiting gets in</b><br/>Others may swap waivers to make room.<br/>Nobody who stays loses theirs."]
    yes --> empty["<b>Or the waiver stays empty</b><br/>This happens only when nobody<br/>left can use it, even with swaps."]

    no --> receipt
    gets --> receipt
    empty --> receipt["<b>5. Every student can check their own receipt</b><br/>It shows the result and the reason for it,<br/>even if the college's website is down."]

    classDef default fill:transparent,stroke:#868e96,stroke-width:1.5px
    classDef win fill:transparent,stroke:#e6a700,stroke-width:3px
    class gets win
    linkStyle default stroke:#868e96,stroke-width:1.5px
```

## Try the proof, then check the public record

1. **[Try a proof](https://onemore.sharmadevansh7860.workers.dev/wallet/?demo=1)** and choose Hostel. Temporary issuer and holder accounts in your browser sign a fictional credential and one answer. Expand **Inspect the signed message** to find four commitments and just one answer with its salt.
2. **Change the answer**, then **Reuse the proof**. The first check catches an answer that no longer matches its commitment. The second catches an already used request. This demonstration stays in the tab.
3. **[Inspect a Base Sepolia receipt](https://onemore.sharmadevansh7860.workers.dev/receipt/?roundId=0xec65dbfb2c1b6abfdd1d1b35bbaab915603eee76e2f56e03706e7d23637a5d3a&applicationId=0x8c27e285871a77fa9a1786ac33231afa9d82a67be393254bf1cf6ef6945679eb)** to open a separate application that exists on the public testnet. Expand **What did I publish?** to verify the original issuer signature, the holder’s consent and the published answers against the registration transaction. This step needs an internet connection.
4. **Explore round** and select **Rank 3**, then **Rank 5**. Compare the results below. The explorer reads approved lists from the contract. Only an offered student can trigger their own withdrawal.

<p align="center">
  <img src="docs/media/phone-home.png" width="31%" alt="Mobile home in light mode">
  <img src="docs/media/phone-proof.png" width="31%" alt="Choose one answer and review what will be omitted">
  <img src="docs/media/phone-result.png" width="31%" alt="Verify the proof and try a replay">
</p>

[Inspect the desktop disclosure screen](docs/media/question.png)

## Run locally

Use Node.js 24 and npm 10 or later. The walkthrough needs no API key, wallet, faucet tokens or Foundry installation.

```sh
git clone https://github.com/DevanshSharma351/OneMore.git
cd OneMore
npm ci --ignore-scripts
npm run dev
```

Open [OneMore](http://localhost:5173/). **How it works** opens the guide for the current screen.

## What the student reveals

| A private presentation | A public registration |
| --- | --- |
| The student signs one answer for the requesting origin and a five-minute challenge. The verifier checks the college signature, holder signature and selected commitment. | The student signs a separate consent listing which answers can be published. Those answers, the commitments and registration metadata remain public. |
| <img src="docs/media/verified.png" alt="The local verifier rejects an edited answer" width="430"> | <img src="docs/media/consent.png" alt="The sample registration publishes General and First-year only" width="430"> |

**Selective disclosure has limits.** OneMore uses salted commitments and signatures. The proof reveals rank, wallet, round and application identifiers, expiry, commitments, signatures and one salt. A verifier can link presentations to the public application. Other answers may be inferred. The issuer remains responsible for the truth of its claims and the priority order.

For a live check, open **Verify**. Paste a receipt to restrict the question to that application, or enter a round ID to let any student in that round answer. The student opens the request, reviews it with a matching fictional kit and signs or declines. Return the answer to the original requesting browser. It checks the signature and reports the registration match separately. [Prepare a test kit and round](docs/OPERATIONS.md).

## Why a student at rank 4 can wait behind rank 5

Four funds each cover one ₹25,000 waiver. In the sample, ranks 1–4 cannot use First-year. Those four students therefore compete for just three places. Rank 5 qualifies for the remaining fund.

![Opening list read from Base Sepolia showing the waitlist explanation](docs/media/opening.png)

| Approved outcome | General | Engineering | Hostel | First-year | Total |
| --- | --- | --- | --- | --- | ---: |
| Opening | Rank 1 | Rank 2 | Rank 3 | Rank 5 | ₹1,00,000 |
| Rank 3 leaves | **Rank 4** | Rank 1 | Rank 2 | Rank 5 | ₹1,00,000 |
| Rank 5 leaves | Rank 1 | Rank 2 | Rank 3 | Unfilled | ₹75,000 |

If only the vacant Hostel place were offered to rank 4, the student would still be waiting. Moving two existing recipients between eligible funds frees General. Both keep their full waiver. When rank 5 leaves, no assignment can fill First-year.

![Preview showing how rank 4 enters the approved list without increasing the budget](docs/media/reallocation.png)

The deployed protocol supports five applicants, four fixed funds and one final withdrawal. [Practice](https://onemore.sharmadevansh7860.workers.dev/overview/?practice=1) lets you model 1–16 students and 1–8 funds locally, change the common amount and edit eligibility. It creates no public records.

## Why the contract matters

Two mock sponsors sign the same policy before registration. The [matcher](packages/matcher/src/index.ts) computes a priority-respecting opening list and each possible replacement. The [Solidity verifier](contracts/src/DecisionVerifier.sol) requires evidence for every award and a proof of insufficient eligible places for every waitlisted student. It treats undisclosed answers as possible matches.

The contract checks every replacement **before offers open**. A recipient can activate only the list for their own exit. If nobody withdraws, anyone can finalize the opening list after the deadline. A reader can check the same reference through a public RPC without trusting a running college server.

| Base Sepolia evidence | Link |
| --- | --- |
| Contract | [`0xCd83794f9d4B8a9Df746ad8dD68e240D7F6B6E7B`](https://sepolia.basescan.org/address/0xCd83794f9d4B8a9Df746ad8dD68e240D7F6B6E7B) |
| Deployment | [Block 74,541,560](https://base-sepolia.blockscout.com/tx/0xa26fad8d977b046a50eafaeda8143669d35d4666736de3c77b39e1ba7b543854) |
| Approved lists | [Round 01 opening](https://base-sepolia.blockscout.com/tx/0x69022736717d36b8e7bb445f1b535dece4279b3bb587b8ed0661b64dde1097be) · [Round 02 opening](https://base-sepolia.blockscout.com/tx/0x4e8675b79962ff7cb6bf4140f386430e444c073edca5a9191ed6e966ae61307c) |
| Reproduce | [Deployment manifest](packages/shared/deployments/84532/contract.json) · [ABI](packages/shared/src/generated/oneMore.ts) · [Verification instructions](docs/DEPLOYMENT.md) |

## Stack

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/architecture-dark.svg">
  <img src="docs/media/architecture-light.svg" alt="College scripts issue private files and publish plans to the OneMore contract. The browser app holds the student’s wallet, checks single answers and shows public results.">
</picture>

**Student interface** — The [browser app](apps/onemore) keeps navigation mounted while screens change. It supports QR sharing, saved public references, live receipt checks, dark mode and reduced motion.

![Language TypeScript, build Vite, UI HTML and CSS](docs/media/stack-interface.svg)

**Credentials** — The [issuer and verifier](packages/credentials/src/index.ts) use typed signatures. The [codec](packages/credentials/src/codec.ts) validates messages before the app processes them.

![Signing EIP-712, client viem, schema Zod](docs/media/stack-proofs.svg)

**Decision engine** — [OneMore.sol](contracts/src/OneMore.sol) records the approved outcomes. The [reader](packages/shared/src/reader.ts) checks the network and deployed bytecode before displaying a result.

![Contract Solidity, testnet Base Sepolia, library OpenZeppelin](docs/media/stack-chain.svg)

**Testing** — Anvil exercises withdrawals and deadlines locally. [Browser tests](scripts/test/browser.ts) check disclosure, replay rejection and navigation, with a separate opt-in public read.

![Contracts Foundry, runtime Node.js, browser Playwright](docs/media/stack-checks.svg)

## Reproduce the checks

| Command | What it checks |
| --- | --- |
| `npm run check` | Formatting, types, generated ABI, schemas, Node and Foundry tests, plus local integrations. Requires Foundry. |
| `npm run test:browser` | Chrome journey against a production build with external requests blocked. Requires Google Chrome. |
| `npm run test:browser -- --live` | Adds the public registration and receipt-specific request check. |
| `npm run verify:base` | Compares creation code, runtime hash, coordinator and the public rounds with local records. Requires Foundry. |
| `npm run test:exhaustive` | Compares all 1,048,576 five-by-four eligibility matrices and legal single exits with an independent algorithm. |
| `npm run demo` | Rehearses five outcomes with disposable local test accounts. Requires Foundry. |

A failed public read clears the result. The verifier never substitutes a practice outcome. Use fictional test kits only in a private browser profile. Anyone with access to that profile can read saved kits. This prototype has not undergone an independent security audit.

[Protocol](docs/PROTOCOL.md) · [Engineering evidence](docs/VERIFICATION.md) · [Hosting](docs/HOSTING.md) · [Demo script](docs/REHEARSAL.md) · [ChainShift review](docs/CHAINSHIFT.md) · [Project status](PROJECT-STATUS.md) · [Interface credits](apps/onemore/src/third-party/README.md)
