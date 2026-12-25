# A two-minute demonstration of the decision

The question for the audience is simple. Can a fourth student keep a tuition waiver when a recipient leaves? Show both outcomes with Kabir’s original receipt visible.

## Before presenting

Use a fresh terminal at the repository root. Install Node 24 and Foundry, then run the checks before the session.

```sh
npm ci --ignore-scripts
npm run check
npm run verify:base
```

Choose one path and tell the audience which one they are seeing.

| What to show | How to run it | Where changes happen |
| --- | --- | --- |
| Live public receipt and confirmed history | `npm run preview:base` and open **Receipt details** | Reads the two development rounds directly from Base Sepolia. |
| All exits against the published contract | `npm run replay:base` | A local fork of the public opening block. All five results are checked after each scenario. |
| Interactive rehearsal with test signers | `npm run local -- --phone` on trusted Wi-Fi, or `npm run local` on one computer | A fresh local Anvil chain. This is the route for the script below. |
| Combined presentation with the student app | [Prepare separate pitch rounds](OPERATIONS.md#keep-a-future-pitch-deployment-separate) with two unused recipient wallets and the independent verifier | Transactions signed by the appropriate test holder on Base Sepolia. Check the contract, round IDs, gas and deadlines before taking the stage. |

## What to show and say

**First 25 seconds.** Open Isha’s round. Leave the same receipt on screen. Point to rank 4 of 5 and **Waitlisted**.

> Four tuition waivers are available. Each is worth ₹25,000. Kabir is fourth in priority, yet the fifth applicant has a waiver. The first four applicants all have a verified no for First-year. Together they can use only three of the four funds. Zoya can use First-year.

**Next 45 seconds.** Type `isha` and wait for confirmation. In the combined app, Isha signs her own withdrawal instead. Select **Check again** on the original receipt. Show the before-and-after rows.

> Isha released Hostel. Kabir qualifies for General, so filling just the empty seat would leave him waiting. Watch the funding sources. Arjun moves to Hostel, Meera moves to Engineering, and General opens for Kabir. Every continuing recipient still has ₹25,000. The same ₹1,00,000 budget covers four students.

**Next 30 seconds.** Point to **At opening** and **Current result**. Leave the issuer offline. In the public app, show the confirmed transaction history.

> Both sponsors signed the same policy. The contract checked every permitted replacement before opening offers. Isha can activate only her own exit. The issuer cannot choose a new recipient after seeing who leaves.

**Last 20 seconds.** Open the separate Zoya round. Confirm that Kabir starts waitlisted. Type `zoya` or have Zoya sign in the student app. Refresh the original Zoya-round receipt.

> Here the empty waiver is First-year. None of the four remaining students qualifies. The correct outcome is three awards and a verifiable explanation for the empty seat.

Use `quit` to finish the local run. Restart for new references. A completed public round is final.

## Likely questions

| Question | Short answer |
| --- | --- |
| Could an unpublished answer change who gets funded? | Each award needs a disclosed yes. For a shortage, an undisclosed answer counts as possible. For this example, all 512 completions of the hidden answers preserve membership across the five decisions. |
| What does the issuer control? | Identity, eligibility and rank. The contract verifies signed commitments, public openings, eligibility, priority and continuity. A dishonest issuer can still misstate a real-world fact. |
| Who can read a receipt? | Anyone with the reference and an available RPC. Addresses and disclosed facts are public and can be linked. A private presentation opens one selected answer to a named verifier. |
| What happens if nobody leaves? | At the deadline, anyone can submit finalization. The original offers stay in place. |
| Can this run for a whole university? | The prototype covers five applicants, four equal one-seat waivers and one exit. Scaling and multi-exit rules require further design and testing. |

If the network fails, show the verification error and retry. Label any local demonstration clearly. The [deployment evidence](DEPLOYMENT.md) links the public records, and the [verification guide](VERIFICATION.md) covers the tests and trust assumptions.
