# Hosting the student app and verifier

Both apps are static sites. Each one reads Base Sepolia directly through `https://sepolia.base.org`, and the contract is pinned at build time from `packages/shared/deployments/84532/contract.json`. Neither needs a server, database or secret.

| App | Folder | Pages | Needs the other app's URL in |
| --- | --- | --- | --- |
| Independent verifier | `apps/verifier/dist` | `/` receipt · `/check/` one-fact check | `VITE_STUDENT_URL` |
| Student app | `apps/student/dist` | `/` credential and receipt · `/present/` answer a request | `VITE_VERIFIER_URL` |

## 1. Choose both addresses first

Each app links to the other: receipt QR codes point at the verifier, and verifier requests point at the student app. Both URLs are baked into the build, so choose them before building.

We recommend **Cloudflare Pages** with direct upload, because you choose the project name, and therefore the URL, when you create it. **Netlify** also works: drag-and-drop a folder, then rename the site. Both read the generated `_headers` file.

Example names: `onemore-verifier.pages.dev` and `onemore-student.pages.dev`.

## 2. Build

Run from the repository root after `npm ci --ignore-scripts`:

```sh
VITE_STUDENT_URL=https://onemore-student.pages.dev/ npm run build -w @onemore/verifier
VITE_VERIFIER_URL=https://onemore-verifier.pages.dev/ npm run build -w @onemore/student
```

On Windows PowerShell:

```powershell
$env:VITE_STUDENT_URL='https://onemore-student.pages.dev/'; npm run build -w @onemore/verifier
$env:VITE_VERIFIER_URL='https://onemore-verifier.pages.dev/'; npm run build -w @onemore/student
```

The build **fails** if the other app's URL is missing or isn't a bare `https://` origin, so a deployed page can never link to localhost. It also fails if any page contains an inline script or style, because the security policy would block it.

## 3. Upload

Upload the whole `dist` folder for each app, including `_headers`.

- **Cloudflare Pages:** Workers & Pages → Create application → Get started → Drag and drop your files. Enter the project name chosen in step 1, drop in the `dist` folder, then select Deploy site. If the name is taken, the address may gain extra characters: rebuild the other app with the real address.
- **Netlify:** Add new site → Deploy manually, drop in the `dist` folder, then rename it under Site configuration → Change site name. If the name changes the URL, rebuild the other app and upload it again.

## 4. Check, signed out, on a phone

1. Open `https://<verifier>/?roundId=…&applicationId=…` for a published sample round from `docs/DEPLOYMENT.md`. It should show rank 4, Waitlisted.
2. In the browser's dev tools, check that the response has `Content-Security-Policy` and `Referrer-Policy: no-referrer` headers.
3. Turn on flight mode, then select **Check again**. It must say **Unable to verify** and never show a sample result.
4. Import a student kit on the phone and open **Show receipt QR**. Scanning it from a second phone should open the hosted verifier.

## Security headers

`packages/ui/vite.ts` generates `_headers` at build time:

- **Content-Security-Policy:** only the site's own scripts and styles; the only network reads allowed are to the Base Sepolia public RPC; no framing.
- **Other headers:** `Referrer-Policy: no-referrer`, `nosniff`, `X-Frame-Options: DENY`, and no camera, microphone or location access.
- **Caching:** hashed `/assets/*` files are cached for a year; HTML pages are always revalidated.

`npm run preview -w @onemore/<app>` serves a build with the same headers. To rehearse locally without real URLs, build with `--mode rehearsal`, which skips the URL check.

## Limits

- The public RPC is rate-limited. If it's slow or down, both apps say so and offer a retry. There is no fallback to fixtures.
- A one-fact answer link is about 2 KB, so its QR code is dense. If a phone camera can't read it, use **Copy answer link** in the student app and the paste box on the verifier.
- Kits contain a testnet-only demo key that is stored in the phone's browser. Use only fictional data and wallets with no real funds.
