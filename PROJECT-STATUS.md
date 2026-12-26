# OneMore | Team status

**26 December 2026 · Release checks · Work from [main](https://github.com/DevanshSharma351/OneMore/tree/main)**

Use `git fetch origin` and branch from `origin/main`. Both developers update this file at each handoff, after a deployment and when a blocker changes. Record the commit, test or public transaction and the next owner. Keep keys, kits, private inputs and unpublished recordings out of Git.

## In progress · deployment handoff

- B · The [unified app](apps/onemore) runs at [localhost:5173](http://localhost:5173). Use [the single-site hosting guide](docs/HOSTING.md). The two legacy Workers still serve a separate test contract. The unified release has not yet been uploaded.
- Both · Agree on the final HTTPS origin before creating private proof requests. Kits are scoped to browser origin and contract. Reimport a matching fictional kit if the origin changes.

## Done

- **26 Dec · Navigation** — `3d015d0` coordinates a glass selector with cross-document transitions and keeps the signing pages separate. `a0ba0c6` reserves space for the verified allocations on Overview. Chrome checked all tabs, rapid navigation, Back and Forward, repeated taps with a form in progress, and reduced motion. Loading and verified cards had identical heights at 390 px. All 85 project checks passed. Browsers without cross-document view transitions use standard links. Include iPhone Safari motion in the physical phone rehearsal.

- **25 Dec · Wallet and verification** — `a96d4d7` added file drop, kit preview, in-place import for an outstanding request, a copyable request link and a five-minute countdown. Chrome with synthetic credentials checked expiry and restart, wrong-round rejection, malformed and oversized files, no save before confirmation, review before signing and simultaneous replay rejection.
- **25 Dec · Live receipts** — `4de8e67` added opt-in checks every 15 seconds while visible. Local Anvil and Chrome confirmed both exits on the original receipt. Unchanged checks kept the selected comparison open. Finalization cleared it and stopped the timer. Failed reads clear results. Recheck on a physical phone after publishing, including camera scanning and native sharing.

- **25 Dec · User experience** — `3565038` added a read-only explorer for every approved outcome. `168fed3` added on-device receipt shortcuts, QR and system sharing. Production Chrome checked five choices at eight widths from 320 to 1366 px, cross-tab removal, reopening, history and offline failure. Only the public reference is saved. No outcomes are cached.
- **25 Dec · Application** — `dee6490` combined the app workspaces. `477d682` added the responsive dashboard, original icons, live allocation panel and reduced-motion support. `1a631f4` connected receipt links, wallet actions, and one-answer verification.
- **Release checks** — `npm run check` passed 35 Node tests, 38 Foundry tests and 12 integration checks. The build test checks the five pages, contract pin, policy headers and separation of wallet code. Vite still warns about an externalized Node worker module in a transitive dependency. The tested Chrome signing flows ran successfully.
- **Public reads** — In Chrome, checked the public rounds, legacy QR routing, the rank 4 receipt, approved outcomes, shortage, history and offline error states. Layout checks covered 390, 820 and 1366 px. A physical phone check remains open.
- **Isolated browser tests** — Chrome against local Anvil confirmed both withdrawals from synthetic kits. With the original link unchanged, rank 3 leaving gave Kabir General and four awards. Rank 5 leaving kept him waitlisted with three awards. A separate simulated RPC check with two kits and two simultaneous tabs accepted one signed answer and rejected its replay. No public withdrawals were sent.
- Verified all approved outcomes on local Anvil. The verifier now reconstructs shortage evidence, distinguishes comparisons from actual results, and checks the credential digest against registration.
- Added explicit credential choice for shared devices, exact disclosure preview, tab coordination for challenges and pending withdrawals, and wallet network checks.
- GitHub default confirmed as `main`. Fresh clones include the unified workspace.
- Integrated B's apps, issuer, credentials and adversarial tests at `7d935b9` with A's deployment, matcher, schemas and rehearsal at `fc44fd2`. Published the combined history on main at `6b14abb`.
- Rechecked Base Sepolia bytecode, coordinator, four alternatives per opening and both rank-4 waitlisted results at blocks 76419456 and 76419466.

## Remaining before submission

- [ ] B · Publish only `apps/onemore/dist/`. Run `npm run verify:site -- https://your-host.example` with the real origin. Check a receipt while signed out.
- [ ] A + B · [Select the pitch deployment](docs/OPERATIONS.md#keep-a-future-pitch-deployment-separate) before signing. Issue fresh kits, check deadlines and test gas, reserve two unused rounds for 27 Dec. Keep development samples read-only.
- [ ] Both · Rehearse with separate practice rounds and a clean physical phone. Show a one-fact answer, reject a changed answer, then close the portal and issuer. Show Isha's exit, Zoya's exit, unchanged QR links, history and offline failure. Save public transaction links.
- [ ] B · Confirm both names, six slides, screenshots, at most three minutes of video and a backup. Check permissions signed out. Confirm the pitch slot.
- [ ] A · Confirm Round 2 access and submit after both sign off. Team target 26 Dec at 6 pm IST. Save the confirmation.

## What a judge can verify

1. Open Overview with no wallet. Select **Isha**, then **Zoya** and compare the recipients and totals. Choose **View rank 4 receipt**, enable **Watch for changes**, then open **Why this result? Compare outcomes**. Compare exits 3 and 5. The table comes from contract reads. A comparison has no effect on the round.
2. Show one privately signed fact. The credential digest check is separate from proof of the answer. Registration can expose other answers permanently. The issuer remains trusted for identity, rank and eligibility.
3. For the live demo, use the separate fresh rounds above. Show the unchanged receipt after each real testnet withdrawal and open the transaction links. Keep a recording in case RPC access fails.

Scope remains five fictional applicants, four equal waivers, one final exit and no transfer of funds. The mock issuer signs registration consent with synthetic holder keys. Real college onboarding, production key custody and independent security review remain outside the hackathon demo.
