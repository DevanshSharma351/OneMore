# OneMore | Team status

**25 December 2026 · Integration day · Work from [main](https://github.com/DevanshSharma351/OneMore/tree/main)**

Use `git fetch origin` and branch from `origin/main`. Both developers update this file at each handoff, after a deployment and when a blocker changes. Record the commit, test or public transaction and the next owner. Keep keys, kits, private inputs and unpublished recordings out of Git.

## In progress · release handoff

- A → B · Both development builds are ready. Run `npm run build:sites` from main and follow [the paired upload instructions](docs/HOSTING.md). The code is on GitHub. The two Worker deployments are separate.
- B · Hosting needs an update. Both live Workers returned HTTP 200 but served a different contract (`0xDE28…992c`) and only one RPC. The repo uses [development](docs/DEPLOYMENT.md) at `0xCd83…6E7B`. Public sample links cannot work across those contracts. On 25 Dec, `npm run verify:sites` flagged both home pages. Rerun it after upload and record the result here.

## Done

- **25 Dec · Release checks** — `npm run check` passed 33 Node tests, 38 Foundry tests and 11 integration checks. Both app type checks and production builds passed. The Vite student build reports an externalized Node worker module in a transitive dependency. No runtime error surfaced in the Chrome flows below.
- **Public reads** — Chrome at 360 px read the opening, all four comparisons, shortage and confirmed history for the live sample. The decision was checked at Base Sepolia block 76421906. Disabling the network cleared the prior award and comparison.
- **Isolated browser tests** — Chrome against local Anvil confirmed both withdrawals from synthetic kits. With the original link unchanged, rank 3 leaving gave Kabir General and four awards. Rank 5 leaving kept him waitlisted with three awards. A separate simulated RPC check with two kits and two simultaneous tabs accepted one signed answer and rejected its replay. No public withdrawals were sent.

- Verified all approved outcomes on local Anvil. The verifier now reconstructs shortage evidence, distinguishes comparisons from actual results, and checks the credential digest against registration.
- Added explicit credential choice for shared devices, exact disclosure preview, tab coordination for challenges and pending withdrawals, and wallet network checks.
- GitHub default confirmed as `main`. Fresh clones include both apps.
- Integrated B's apps, issuer, credentials and adversarial tests at `7d935b9` with A's deployment, matcher, schemas and rehearsal at `fc44fd2`. Published the combined history on main at `6b14abb`.
- Rechecked Base Sepolia bytecode, coordinator, four alternatives per opening and both rank-4 waitlisted results at blocks 76419456 and 76419466.

## Remaining before submission

- [ ] B · Publish matching builds of both apps. Confirm the exact address, peer links, security headers and a live receipt while signed out.
- [ ] A + B · [Select the pitch deployment](docs/OPERATIONS.md#keep-a-future-pitch-deployment-separate) before signing. Issue fresh kits, check deadlines and test gas, reserve two unused rounds for 27 Dec. Keep development samples read-only.
- [ ] Both · Rehearse with separate practice rounds and a clean physical phone. Show a one-fact answer, reject a changed answer, then close the portal and issuer. Show Isha's exit, Zoya's exit, unchanged QR links, history and offline failure. Save public transaction links.
- [ ] B · Confirm both names, six slides, screenshots, at most three minutes of video and a backup. Check permissions signed out. Confirm the pitch slot.
- [ ] A · Confirm Round 2 access and submit after both sign off. Team target 26 Dec at 6 pm IST. Save the confirmation.

## What a judge can verify

1. Open the verifier with no wallet, choose **Try a live fictional receipt** on the development build, then **Why this result? Compare outcomes**. Compare exits 3 and 5. The table comes from contract reads. A comparison has no effect on the round.
2. Show one privately signed fact. The credential digest check is separate from proof of the answer. Registration can expose other answers permanently. The issuer remains trusted for identity, rank and eligibility.
3. For the live demo, use the separate fresh rounds above. Show the unchanged receipt after each real testnet withdrawal and open the transaction links. Keep a recording in case RPC access fails.

Scope remains five fictional applicants, four equal waivers, one final exit and no transfer of funds. The mock issuer signs registration consent with synthetic holder keys. Real college onboarding, production key custody and independent security review remain outside the hackathon demo.
