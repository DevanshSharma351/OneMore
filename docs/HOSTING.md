# Hosting the student app and verifier

Both apps are static sites. Each one reads Base Sepolia directly from the public servers listed in `packages/ui/src/rpc.ts`, and the contract is pinned at build time (see step 2). Neither needs a server, database or secret.

| App | Folder | Pages | Needs the other app's URL in |
| --- | --- | --- | --- |
| Independent verifier | `apps/verifier/dist` | `/` receipt · `/check/` one-fact check | `VITE_STUDENT_URL` |
| Student app | `apps/student/dist` | `/` credential and receipt · `/present/` answer a request | `VITE_VERIFIER_URL` |

## Release both existing Workers together

From a clean checkout on `main`, use Node 24, npm 10+ and Foundry. These commands leave both upload folders on your machine.

```sh
npm ci --ignore-scripts
npm run check
npm run build:sites
```

The default build pins the repository's development contract. For a new pitch contract, first confirm the pitch manifest and set `ONEMORE_DEPLOYMENT=pitch` for both build and verification. The development receipt shortcut only appears for a matching development deployment. A pitch link needs a fresh pitch round.

| Upload only this folder | Existing Worker |
| --- | --- |
| `apps/verifier/dist/` | `onemore-verify-aryan.aruu13579.workers.dev` |
| `apps/student/dist/` | `onemore-student-aryan.aruu13579.workers.dev` |

After uploading both folders including their `_headers` files, run `npm run verify:sites` from the same checkout with the same environment. This compares the served pages and assets byte for byte with the build and checks the HTML security and referrer headers. A mismatch can also indicate a CDN rewrite. Inspect the named path before using the demo links. This command performs no uploads.

Set both `VITE_STUDENT_URL` and `VITE_VERIFIER_URL` in the shell to override the existing addresses for another pair of hosts. Use separate HTTPS origins. The verifier and student app use Web Locks for single-use requests and withdrawal coordination. Use a current browser with site storage enabled.

## 1. Choose both addresses first

Each app links to the other: receipt QR codes point at the verifier, and verifier requests point at the student app. Both URLs are baked into the build, so choose them before building.

We use **Cloudflare Workers** static hosting with direct upload. You choose the project name when you create it, and the address is `https://<name>.<account>.workers.dev`. **Netlify** also works: drag-and-drop a folder, then rename the site. Both read the generated `_headers` file.

Example names: `onemore-verify.example.workers.dev` and `onemore-student.example.workers.dev`.

## 2. Build

Run from the repository root after `npm ci --ignore-scripts`:

```sh
VITE_STUDENT_URL=https://onemore-student.example.workers.dev/ npm run build -w @onemore/verifier
VITE_VERIFIER_URL=https://onemore-verify.example.workers.dev/ npm run build -w @onemore/student
```

On Windows PowerShell:

```powershell
$env:VITE_STUDENT_URL='https://onemore-student.example.workers.dev/'; npm run build -w @onemore/verifier
$env:VITE_VERIFIER_URL='https://onemore-verify.example.workers.dev/'; npm run build -w @onemore/student
```

The build **fails** if the other app's URL is missing or isn't a bare `https://` origin, so a deployed page can never link to localhost. It also fails if any page contains an inline script or style, because the security policy would block it.

### Choose the contract

By default, a build pins the development contract in `packages/shared/deployments/84532/contract.json`. To pin the separate pitch contract in `deployments/84532/pitch/contract.json`, set `ONEMORE_DEPLOYMENT` for **both** builds:

```sh
ONEMORE_DEPLOYMENT=pitch VITE_STUDENT_URL=https://onemore-student.example.workers.dev/ npm run build -w @onemore/verifier
```

On Windows PowerShell, run `$env:ONEMORE_DEPLOYMENT='pitch'` first, and `Remove-Item Env:ONEMORE_DEPLOYMENT` afterwards.

Each build prints the contract it pinned, such as `Contract: 0x… (pitch)`. Check it before uploading. The build fails if the record is missing or the name is misspelled. Student kits work only with the contract they were signed for, so issue fresh kits after switching.

## 3. Upload

Upload the whole `dist` folder for each app, including `_headers`.

- **Cloudflare:** Workers & Pages → Create application → Get started → Drag and drop your files. Enter the project name chosen in step 1, drop in the `dist` folder, then select Deploy site. If the name is taken, the address may gain extra characters: rebuild the other app with the real address.
- **Netlify:** Add new site → Deploy manually, drop in the `dist` folder, then rename it under Site configuration → Change site name. If the name changes the URL, rebuild the other app and upload it again.

## 4. Check, signed out, on a phone

1. Open `https://<verifier>/?roundId=…&applicationId=…` for a published sample round from `docs/DEPLOYMENT.md`. It should show rank 4, Waitlisted.
2. In the browser's dev tools, check that the response has `Content-Security-Policy` and `Referrer-Policy: no-referrer` headers.
3. Turn on flight mode, then select **Check again**. It must say **Unable to verify** and never show a sample result.
4. Import a student kit for the pinned contract on the phone and open **Show receipt QR**. Scanning it from a second phone should open the hosted verifier.

## Security headers

`packages/ui/vite.ts` generates `_headers` at build time:

- **Content-Security-Policy:** only the site's own scripts and styles; the only network access allowed is to the servers in `packages/ui/src/rpc.ts`; no framing.
- **Other headers:** `Referrer-Policy: no-referrer`, `nosniff`, `X-Frame-Options: DENY`, and no camera, microphone or location access.
- **Caching:** hashed `/assets/*` files are cached for a year; HTML pages are always revalidated.

`npm run preview -w @onemore/<app>` serves a build with the same headers. To rehearse locally without real URLs, build with `--mode rehearsal`, which skips the URL check.

## Limits

- Public servers are rate-limited. If one fails or takes more than 8 seconds to reply, the app repeats the whole check on the next one, including the network and contract checks. If all of them fail, the app says **Unable to verify**. It never falls back to sample data.
- The app trusts the server that answers to report the chain honestly. It doesn't compare servers, and a backup may lag by a few blocks. Use the explorer link to cross-check a result.
- A one-fact answer link is under 1,000 characters and scans between phones. If a phone camera can't read it, use **Copy answer link** in the student app and the paste box on the verifier.
- Kits contain a testnet-only demo key that is stored in the phone's browser. Use only fictional data and wallets with no real funds.
