# Hosting OneMore

One Vite workspace, one static directory and one HTTPS origin serve the entire application. No backend, peer URL, upload token or student key is needed to build it.

## Run locally

Use Node 24 and npm 10 or newer. From the repository root, run the following.

```sh
npm ci --ignore-scripts
npm run dev
```

Open [localhost:5173](http://localhost:5173). The dev server binds to loopback. For a second phone, use a hosted HTTPS deployment. A QR that points to localhost opens the scanning device's own loopback interface.

| Route | Purpose |
| --- | --- |
| `/` | Live round allocations, help and navigation. Legacy receipt queries open the receipt page. |
| `/wallet/` | Import a fictional student kit, inspect public disclosures, display a receipt QR or withdraw. |
| `/receipt/` | Look up two receipt IDs, compare approved exits, inspect public history or copy a link. |
| `/check/` | Choose a round, request one fact and verify the student's reply. |
| `/present/` | Review a pending request, choose a matching credential and sign or decline. |

## Build once

```sh
npm run check
npm run build:app
npm run preview
```

The check suite requires Foundry. Preview uses port 4173 and applies the release headers. Confirm that the printed contract matches the intended deployment. The default is the [development contract](DEPLOYMENT.md). For the separate pitch environment, first follow the [operator instructions](OPERATIONS.md#keep-a-future-pitch-deployment-separate), then set `ONEMORE_DEPLOYMENT=pitch` for the build and verification. Collect fresh signatures for that address. Rebuild after adding a public round manifest to the dashboard.

## Publish and verify

Upload **only the contents of `apps/onemore/dist/`** to the root of a static HTTPS host supporting `_headers`. Include all subdirectories, the icons and the headers file. Preserve directory indexes. A catch-all rewrite to the homepage would break the other pages. Do not upload the repository, local kits, or the retired two-site archives.

Use the same checkout, release files and deployment setting to compare the live host with your build. Replace the example origin.

```sh
npm run verify:site -- https://onemore.example
```

This reads the public pages, verifies the contract tag and response headers, and compares the HTML, JavaScript, CSS and SVG bytes to the local build. An edge rewrite can cause a mismatch. Investigate the named file before using the site in the demo.

## Handoff checks

1. Open Overview in a clean browser. Switch demo rounds, open rank 4's receipt and compare exits 3 and 5. Disable connectivity, press **Check again**, and confirm that the award disappears.
2. Open Wallet and import only a fictional kit for the pinned address. Credentials live in that browser origin. A kit from an old origin requires a manual reimport. Do not use real keys or personal information.
3. In Verify, paste a receipt or select the appropriate round. Have the holder open the request, review the exact answer and sign. Return the answer to the requesting browser. A second use should fail. Use a browser with site storage and Web Locks.
4. Use fresh practice rounds for the withdrawal rehearsal. Confirm the same QR works after the authorized wallet withdraws. Keep the two live pitch rounds unused.

## Privacy and availability

The receipt entry point reads public data directly without loading wallet storage code. It needs neither a login nor a running issuer. The wallet and verifier now share one origin and one hosting failure domain. Code separation cannot protect browser storage from a compromised origin. The independent receipt client can also run from another trusted copy of the static build with the same deployment. Paste the original receipt link there. Private presentation requests remain bound to the exact issuing origin.

The generated security policy limits scripts and styles to the site and network connections to the [configured Base Sepolia RPCs](../packages/ui/src/rpc.ts). Each fallback repeats the complete read with its own chain and runtime checks. A server can lag or misreport state. Review the confirmed block and explorer links. No private inputs or fixture results substitute for an unavailable read.
