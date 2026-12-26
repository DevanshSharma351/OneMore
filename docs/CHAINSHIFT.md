# ChainShift 2026 submission review

OneMore addresses **PS-04, Identity, privacy and credentials**. A college can attest to eligibility, a student can share a single answer, and an aid officer can verify it. The waitlist demonstrates a decision people can check using those credentials.

The [official event page](https://hack4hack.com/hackathons/chainshift-2026-web3-hackathon) lists **26 December 2026, 11:59 pm IST** for submissions and **27 December** for the five-minute pitch and three-minute Q&A. The published confirmation cutoff was **23 December**. The team’s earlier target of 21 December was an internal buffer. Confirm workspace access and the emailed pitch slot directly with the organizer.

## Submission fields

| Field             | Value                                                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Public repository | [DevanshSharma351/OneMore](https://github.com/DevanshSharma351/OneMore)                                                         |
| Live application  | [OneMore on Cloudflare](https://onemore.sharmadevansh7860.workers.dev/)                                                         |
| Network           | Base Sepolia, chain 84532                                                                                                       |
| Contract          | [`0xCd83794f9d4B8a9Df746ad8dD68e240D7F6B6E7B`](https://sepolia.basescan.org/address/0xCd83794f9d4B8a9Df746ad8dD68e240D7F6B6E7B) |
| Demo              | [1 minute 45 seconds, captioned MP4](submission/OneMore.mp4)                                                                    |
| Deck              | [Six slides including the cover, with presenter notes](submission/OneMore.pptx)                                                 |

**Short description for the team workspace**

A student can prove eligibility for one tuition waiver without handing over an entire file. OneMore verifies the college’s signature and the student’s one-time reply. Students separately approve the facts made public for allocation. On Base Sepolia, the contract checks the initial offers and every permitted replacement before anyone withdraws. A wallet-free receipt explains why a student is waiting and what happens if a place opens up.

## Evidence against the judging criteria

| Criterion                       | Demonstration                                                                                                                                                                 | Limitation to explain                                                                                               |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Problem and impact, 25          | Show the four questions, choose one and inspect the single opening. Then show how a change of funding source can preserve a fourth waiver.                                    | These are fictional examples. There is no measured pilot impact.                                                    |
| Onchain design and security, 25 | Open **What did I publish?** and follow the transaction. Explain the [signature and contract checks](VERIFICATION.md).                                                        | The issuer supplies the original facts and ranks. Public evidence is permanent. The RPC remains a trust dependency. |
| Working demo and UX, 20         | Start without a wallet, inspect a public receipt, then compare the approved outcomes. With a matching kit, answer a live request in Verify.                                   | The quick proof uses temporary local accounts. Registration checks read a different application on Base Sepolia.    |
| Innovation, 15                  | Show the [shortage proof](../contracts/src/DecisionVerifier.sol) and why it still holds when hidden facts are treated as possible matches. Compare rank 3 and rank 5 leaving. | V1 covers five students, four equal awards and a single withdrawal.                                                 |
| Presentation, 15                | Use the six slides, captioned recording and [live script](REHEARSAL.md).                                                                                                      | Keep an offline copy and avoid claiming a preview was a withdrawal.                                                 |

## What we learned from other projects

The organizer schedules ChainShift results for 30 December. There was no current winner list to evaluate at this review. We sampled seven prize-winning identity projects from ETHGlobal, including sponsor and pool prizes. This is a comparison of public examples, not a forecast of scores.

- [Singlefact](https://ethglobal.com/showcase/singlefact-gyy5i) puts the [demo and use cases](https://github.com/cbonoz/trifecta25) up front. OneMore now starts with a proof a reviewer can try without a kit.
- [Web2ENS](https://ethglobal.com/showcase/web2ens-g4kd0) separates [verification steps and security assumptions](https://github.com/Chmarusso/web2-ens-bridge). OneMore shows private presentation and public consent as distinct checks with an inspectable message and transaction.
- [ZKredentials](https://ethglobal.com/showcase/zkredentials-costv) walks through [holder and verifier views](https://github.com/ZKredentials). The OneMore guide now follows the task on screen.
- [Digital Interaction and Data Exchange](https://ethglobal.com/showcase/digital-interaction-and-data-exchange-using-ssi-j4o0d) documents [schemas and setup](https://github.com/virajpatva/ethindia-ssi). We link to the signing schema and include a reproducible browser test.
- We also reviewed the public entries for [Credible Anonymous Whistleblowers](https://ethglobal.com/showcase/credible-anonymous-whistleblowers-mn8ss), [Identifi](https://ethglobal.com/showcase/identifi-hbpyp) and [Worldcoin with ENS](https://ethglobal.com/showcase/worldcoin-ens-3t0c9). Source availability varied. Our guidance distinguishes selective disclosure from anonymity and says which data a verifier receives.

## Final team checks

Confirm both members and the selected track in the team workspace. Check that the portal accepts the submitted file formats or download links. Keep the repo public and verify the links signed out. Submit once, save confirmation and check the pitch email. [Team status](../PROJECT-STATUS.md) tracks ownership. No personal data, mainnet assets or token sales belong in this demo.
