# Hosting OneMore

One Vite workspace, one static directory and one HTTPS origin serve the entire application. No backend, peer URL, upload token or student key is needed to build it.

## Public release

[OneMore](https://onemore.sharmadevansh7860.workers.dev/) runs as a static Cloudflare Worker named `onemore`. The build uses the existing Base Sepolia development contract `0xCd83794f9d4B8a9Df746ad8dD68e240D7F6B6E7B`. Keep [Demo round 01](https://onemore.sharmadevansh7860.workers.dev/receipt/?roundId=0xec65dbfb2c1b6abfdd1d1b35bbaab915603eee76e2f56e03706e7d23637a5d3a&applicationId=0x8c27e285871a77fa9a1786ac33231afa9d82a67be393254bf1cf6ef6945679eb) and [Demo round 02](https://onemore.sharmadevansh7860.workers.dev/receipt/?roundId=0x280f9a57bc0513bd189bd0f535f7cd6e1898287eb94a2d8d2df06b309aae402e&applicationId=0x549c7377df66159a3faddad5039c8ea783cf26109a95c64e6b0e4475098f4ed2) open for judges. Use local Anvil rounds for withdrawal tests.

## Run locally

Use Node 24 and npm 10 or newer. From the repository root, run the following.

```sh
npm ci --ignore-scripts
npm run dev
```

Open [localhost:5173](http://localhost:5173). The dev server binds to loopback. For a second phone, use a hosted HTTPS deployment. A QR that points to localhost opens the scanning device's own loopback interface.

| Route        | Purpose                                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------ |
| `/`          | Landing page, task guide and appearance switch. Legacy receipt queries open the receipt page.                      |
| `/overview/` | Explore a sample or linked receipt on the configured contract. Add `?practice=1` for an editable local simulation. |
| `/wallet/`   | Import a fictional student kit, display a receipt QR or withdraw. Add `?demo=1` for a temporary local proof.       |
| `/receipt/`  | Check a decision, public consent, approved exits and history using a receipt link.                                 |
| `/check/`    | Ask any applicant in a round or restrict the question to one receipt.                                              |
| `/present/`  | Review a pending request, choose a matching credential and sign or decline.                                        |

## Build once

```sh
npm run check
ONEMORE_ORIGIN=https://onemore.sharmadevansh7860.workers.dev npm run build:app
npm run preview
```

The check suite requires Foundry. Preview uses port 4173 and applies the release headers. Confirm that the printed contract matches the intended deployment. For an image in link previews, set `ONEMORE_ORIGIN` to the final address, such as `https://onemore.example`, when building. The pages work at any address either way. The default is the [development contract](DEPLOYMENT.md). For the separate pitch environment, first follow the [operator instructions](OPERATIONS.md#keep-a-future-pitch-deployment-separate), then set `ONEMORE_DEPLOYMENT=pitch` for the build and verification. Collect fresh signatures for that address. Rebuild after adding a public round manifest to the dashboard.

## Publish and verify

Upload **only the contents of `apps/onemore/dist/`** to the root of a static HTTPS host supporting `_headers`. Include all subdirectories, icons, the headers file and `THIRD-PARTY.txt` with [component notices](../apps/onemore/src/third-party/README.md). Preserve directory indexes. A catch-all rewrite to the homepage would break the other pages. Do not upload the repository, local kits, or the retired two-site archives.

For an update, open **Workers & Pages → onemore → New deployment** in the Cloudflare account for this subdomain. Choose the built folder and confirm that `index.html` and `_headers` appear at its root. After deployment, run these commands against the same build. The second command uses an isolated Chrome session and reads Base Sepolia without submitting a transaction.

```sh
npm run verify:site -- https://onemore.sharmadevansh7860.workers.dev
node scripts/test/browser.ts --site https://onemore.sharmadevansh7860.workers.dev --live
```

The first command reads the public pages, verifies the contract tag and response headers, and compares the HTML, JavaScript, CSS, SVG and third-party notice bytes to the local build. An edge rewrite can cause a mismatch. Investigate the named file before using the site in the demo.

## Handoff checks

From the landing page, switch themes with the keyboard and reload to confirm persistence. Edit a Practice fund name, then rapidly switch tabs and return to Overview. Check that the header stays mounted and the name remains. Test Back, Forward and reduced motion. In the Network panel, internal tab changes should request no new document.

1. Open **Live rounds** in Overview. Switch demo rounds, open rank 4's receipt and compare exits 3 and 5. Disable connectivity, press **Check again**, and confirm that the award disappears.
2. Open Wallet and import only a fictional kit for the pinned address. Credentials live in that browser origin. A kit from an old origin requires a manual reimport. Do not use real keys or personal information.
3. In Verify, paste a receipt to require the same application or select a round for an open question. Have the holder open the request, review the exact answer and sign. Return the answer to the requesting browser. A second use should fail. Use a browser with site storage and Web Locks.
4. Use fresh on-chain test rounds for the withdrawal rehearsal. Local Practice cannot sign or withdraw. Confirm the same QR works after the authorized wallet withdraws. Keep the two live pitch rounds unused.

## Privacy and availability

Direct visits to receipts read public data without loading wallet storage code. Signing modules load on Wallet or the answer screen and can remain in memory during subsequent same-document navigation. It needs neither a login nor a running issuer. The wallet and verifier now share one origin and one hosting failure domain. Code separation cannot protect browser storage from a compromised origin. The independent receipt client can also run from another trusted copy of the static build with the same deployment. Paste the original receipt link there. Private presentation requests remain bound to the exact issuing origin.

The generated security policy limits scripts and styles to the site and network connections to the [configured Base Sepolia RPCs](../packages/ui/src/rpc.ts). Each fallback repeats the complete read with its own chain and runtime checks. A server can lag or misreport state. Review the confirmed block and explorer links. No private inputs or fixture results substitute for an unavailable read.
