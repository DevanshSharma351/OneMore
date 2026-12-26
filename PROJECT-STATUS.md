# OneMore | Team status

**26 December 2026 · Live on Cloudflare · Work from [main](https://github.com/DevanshSharma351/OneMore/tree/main)**

Use `git fetch origin` and branch from `origin/main`. Both developers update this file at each handoff, after a deployment and when a blocker changes. Record the commit, test or public transaction and the next owner. Keep keys, kits, private inputs and unpublished recordings out of Git.

## Submission package

[Official requirements and entry fields](docs/CHAINSHIFT.md) · [Captioned 1:45 demo](docs/submission/OneMore.mp4) · [Six slides](docs/submission/OneMore.pptx)

**Deadline 26 December 2026 at 11:59 pm IST.** Submit the existing Base Sepolia address in the review. Account access, submission and pitch attendance remain team actions.

## In progress · rehearsal

- A · Recheck QR capture and native sharing on a physical phone. Use [the live app](https://onemore.sharmadevansh7860.workers.dev/) for both devices. A kit saved on localhost stays there.
- B · Use the [release guide](docs/HOSTING.md) for future updates. Keep **Demo round 01** and **Demo round 02** read-only for judges. The legacy Workers use a different contract.

## Done

- **26 Dec · Public release** — Deployed `881c17d` with B’s `c955c23` and `47aecef` to [Cloudflare](https://onemore.sharmadevansh7860.workers.dev/). All six pages, response policy checks and public assets matched the local build. Signed-out Chrome verified a sample registration. Both rounds reported zero exits at blocks 76810230 and 76810241.
- **26 Dec · Release tests** — 43 unit, 38 Solidity and 12 integration checks passed. Chrome covered all five preview outcomes at eight widths, QR rendering, saved receipts, offline errors, keyboard themes and interrupted navigation. Isolated tests covered wrong-browser answer recovery, cancellation, concurrent replay and local withdrawals for ranks 3 and 5. No public writes.

- **26 Dec · PS-04** — `6de9819` added a local signed proof, changed-answer and replay checks, and a public registration inspector. Verify now binds receipt requests to both identifiers. Wallet selection and removal use both IDs. The guide covers eight tasks.
- **26 Dec · Regression checks** — `9a7820c` adds Chrome checks with external traffic blocked and opt-in Base Sepolia reads. Both passed. Mainnet configurations were rejected. The exhaustive run agreed on 5,055,773 lists. Verified the original deployment and both samples at blocks 76687755 and 76687765. No new public transactions.

- **26 Dec · Interface** — `d82862a` added the landing page, light and dark themes, seven guided tasks and a shared router. This replaces the earlier cross-document transition. The header stays mounted through tab changes. Chrome checked one document across tabs and history, interrupted transitions, reduced motion, keyboard and cross-tab theme changes, draft recovery and request resumption. [Component credits](apps/onemore/src/third-party/README.md) ship in the release.
- **26 Dec · Round coverage** — Any valid receipt on this deployment can open the live explorer once offers open. Both views explain shortages using verified evidence, including the cases where all funds or no funds are available. `e326dac` added the local solver. It matched the live matcher on 300 eligibility matrices across six exit choices each. Editable Practice covers 1–16 students and 1–8 funds. It never writes to the contract.
- **25 Dec · Wallet and verification** — `a96d4d7` added file drop, kit preview, in-place import for an outstanding request, a copyable request link and a five-minute countdown. Chrome with synthetic credentials checked expiry and restart, wrong-round rejection, malformed and oversized files, no save before confirmation, review before signing and simultaneous replay rejection.
- **25 Dec · Live receipts** — `4de8e67` added opt-in checks every 15 seconds while visible. Local Anvil and Chrome confirmed both exits on the original receipt. Unchanged checks kept the selected comparison open. Finalization cleared it and stopped the timer. Failed reads clear results. Recheck on a physical phone after publishing, including camera scanning and native sharing.

- **25 Dec · User experience** — `3565038` added a read-only explorer for every approved outcome. `168fed3` added on-device receipt shortcuts, QR and system sharing. Production Chrome checked five choices at eight widths from 320 to 1366 px, cross-tab removal, reopening, history and offline failure. Only the public reference is saved. No outcomes are cached.
- **25 Dec · Application** — `dee6490` combined the app workspaces. `477d682` added the responsive dashboard, original icons, live allocation panel and reduced-motion support. `1a631f4` connected receipt links, wallet actions, and one-answer verification.
- **Release checks** — `npm run check` passed 40 Node tests, 38 Foundry tests and 12 integration checks. The build test checks all six entry pages, third-party notices, the contract pin, policy headers and separation of wallet code. Vite still warns about an externalized Node worker module in a transitive dependency. The tested Chrome signing flows ran successfully.
- **Public reads** — In Chrome, checked the public rounds, legacy QR routing, the rank 4 receipt, approved outcomes, shortage, history and offline error states. Layout checks covered 390, 820 and 1366 px. A physical phone check remains open.
- **Isolated browser tests** — Chrome against local Anvil confirmed both withdrawals from synthetic kits. With the original link unchanged, rank 3 leaving gave Kabir General and four awards. Rank 5 leaving kept him waitlisted with three awards. A separate simulated RPC check with two kits and two simultaneous tabs accepted one signed answer and rejected its replay. No public withdrawals were sent.
- Verified all approved outcomes on local Anvil. The verifier now reconstructs shortage evidence, distinguishes comparisons from actual results, and checks the credential digest against registration.
- Added explicit credential choice for shared devices, exact disclosure preview, tab coordination for challenges and pending withdrawals, and wallet network checks.
- GitHub default confirmed as `main`. Fresh clones include the unified workspace.
- Integrated B's apps, issuer, credentials and adversarial tests at `7d935b9` with A's deployment, matcher, schemas and rehearsal at `fc44fd2`. Published the combined history on main at `6b14abb`.
- Rechecked Base Sepolia bytecode, coordinator, four alternatives per opening and both rank-4 waitlisted results at blocks 76419456 and 76419466.

## Remaining before submission

- [ ] Both · Rehearse the [five-minute pitch](docs/REHEARSAL.md) on a phone. If demonstrating an actual exit, use separate fresh test rounds with matching kits, verified deadlines and faucet gas. Keep the recorded public samples read-only. A new deployment is optional.
- [ ] B · Check the public file links in the submission form, keep backup copies and confirm the emailed pitch slot.
- [ ] A · Confirm team details and Round 2 access, submit after both sign off and save confirmation. The team target is 6 pm IST.

## What a judge can verify

1. Choose **Try a proof**. Inspect one signed answer. Try changing it and presenting it twice.
2. Open the separate live sample. Expand **What did I publish?** to inspect registration consent. Then open **Why this result?** and compare the approved lists.
3. Select **Explore round** and compare ranks 3 and 5 leaving. The student’s receipt stays unchanged during previews.

The deployed protocol uses five fictional applicants, four fixed ₹25,000 waivers, at most one exit and no transfer of funds. The mock issuer signs registration consent with synthetic holder keys. Real college onboarding, production key custody and independent security review remain outside the hackathon demo.
