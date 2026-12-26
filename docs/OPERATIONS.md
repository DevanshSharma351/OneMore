# Running OneMore

## Local rehearsal

From the repository root run `npm ci --ignore-scripts` once. Run `npm run build` after a Solidity interface or wire schema change. Commit the generated ABI and schemas with the interface. `npm run check` detects drift.

```sh
npm run local
```

Open the receipt preview URL printed in the terminal. Choose a round, check the rank and leave the tab open. Type `isha` or `zoya` in the terminal and select **Check again** on the original receipt. This development preview has no wallet, sample fallback or signing route.

For a phone on the same **trusted private Wi-Fi**, use `npm run local -- --phone` instead. Open the printed URL on the computer and scan one of the two QR codes. This explicitly shares only the development preview and its four permitted read methods on a private IPv4 interface. Anvil stays on loopback. Other devices on that network can view these synthetic receipts while the process is running. Do not forward the port or serve the workspace directory. A phone connected to an isolated guest network may be unable to reach the computer.

This starts a new node at `http://127.0.0.1:8545` with no unlocked accounts. It writes two ignored manifests to `packages/shared/deployments/31337/`. In a second terminal, run the following before and after typing `isha` or `zoya` in the first terminal.

```sh
npm run round -- read-local isha
npm run round -- read-local zoya
```

Both should begin with rank 4, status 2 and fund 255. Isha's round changes to status 3 and fund 0. Zoya's stays at status 2 and fund 255. Both finish in phase 3. The terminal shows the five-person table before and after each exit. Stop with `quit` to close the preview and remove unchanged local manifests. Each restart creates fresh addresses and IDs. Discard old receipt URLs when the node stops.

## Read a public round

After `npm ci --ignore-scripts`, use a checkout containing the confirmed development manifests. Reading a receipt needs neither a private wallet nor Foundry.

```sh
npm run round -- read dev-isha
npm run round -- read dev-zoya
npm run preview:base
```

For QR codes on trusted private Wi-Fi, use `npm run preview:base -- --phone`. Scan from a second device with internet access. The computer serves only the preview files. Each browser calls `https://sepolia.base.org` directly. Open **Receipt details** to retrieve confirmed event links. The public preview has no RPC proxy, private endpoint, local fallback or signing route. Stop with Ctrl+C. This is a development test on a private network. Use the unified HTTPS build for a hosted verifier.

With Foundry installed, `npm run verify:base` recompiles the contract, checks the creation transaction against the compiled bytecode and compares the deployed code hash and coordinator to the public record. For each manifest it checks the opening event, deadline, all approved lists and the sample receipt at a single block. To compare providers, rerun with `BASE_SEPOLIA_RPC_URL` set to another trusted Base Sepolia HTTPS RPC. This override affects the operator commands only.

## Base Sepolia deployment

The [published development contract](DEPLOYMENT.md) already has a coordinator. If you are integrating the apps, use the public read commands above. Only the original coordinator can add rounds to that contract. Generating another wallet will not grant access.

Use this sequence only for fictional test data. The Base Sepolia coordinator is an isolated disposable account. Never supply a personal key, recovery phrase or real funds. The public RPC defaults to `https://sepolia.base.org`. Set `BASE_SEPOLIA_RPC_URL` to a trusted Base Sepolia HTTPS endpoint if needed. The client checks chain 84532 before signing.

```sh
npm run check
npm run wallet:testnet
```

The wallet command prints only a public address and reuses the same account on this machine. Fund that address with [Base Sepolia test ETH](https://docs.base.org/get-started/get-funds). Ethereum Sepolia is a separate network. Run the following once funded.

```sh
npm run deploy:base
```

The command stores the submitted transaction hash privately before waiting for confirmation. It checks the creation transaction against the local build, the deployment receipt, code hash, rules and coordinator. It writes `packages/shared/deployments/84532/contract.json`. A retry verifies the existing deployment or recovers the saved transaction. Review any failed or pending hash on [BaseScan](https://sepolia.basescan.org/). Keep the same build and coordinator while recovering.

### Keep a future pitch deployment separate

The default commands and the exported `@onemore/shared/base-sepolia.json` always refer to development. For a separate pitch deployment, append `--pitch` to every operator command. The network stays Base Sepolia. The same disposable coordinator can create a second contract. Deployment and publication consume test gas and create public records.

```sh
npm run deploy:base -- --pitch
npm run verify:base -- --pitch
```

This uses `packages/shared/deployments/84532/pitch/` for public manifests and `.local/pitch.base-sepolia-deployment.tx` for deployment recovery. Review the new address with both developers. Configure the unified app with that confirmed contract before collecting fresh signatures. Each signature is bound to its contract.

For a pitch round named `live-isha`, place the team-signed input in `.local/pitch.live-isha.round.json`. Use the student app with the actual test holder wallets. For synthetic practice only, `npm run round -- prepare live-isha --pitch` generates fresh inputs and stores disposable accounts in `.local/pitch.live-isha.holders.json`. Choose just one source of input.

```sh
npm run round -- check live-isha --pitch
npm run round -- publish live-isha --pitch
npm run round -- read live-isha --pitch
npm run verify:base -- --pitch
```

Use a separate label and fresh applications for Zoya. Check the assigned presentation time against both deadlines. Reserve those two rounds for the live session. The read-only preview and local replay stay pinned to development.

### Publish one fresh development round

Choose a unique lowercase label such as `rehearsal-isha`. The prepare command is a synthetic signing adapter for development. For teammate-supplied input, skip prepare and put the [signed RoundInput](PROTOCOL.md) in `.local/rehearsal-isha.round.json` with file mode 0600 and parent mode 0700.

```sh
npm run round -- prepare rehearsal-isha
npm run round -- check rehearsal-isha
npm run round -- publish rehearsal-isha
npm run round -- read rehearsal-isha
```

- `prepare` uses fresh mock sponsors, issuer, holder wallets, application IDs and salts. Finish publication within one hour. The synthetic withdrawal window closes 14 days after preparation. Check the exact deadline against the planned presentation time.
- `check` validates the structure, chain, policy, approval signatures, credential expiry, exact consent mask, opening commitments and all lists without sending transactions.
- `publish` creates the round, registers five applications, freezes and opens. It verifies each confirmed decision and rank 4 before publishing the public manifest. If interrupted, reuse the same input and label. Check unresolved transactions first. The script checks existing registrations before resuming and cannot replace a different published manifest.
- `read` needs only the public manifest and a working RPC. On a clean machine run `npm ci --ignore-scripts` and then the read command. No coordinator key or private round file is needed.
- To try Zoya, use a **fresh** label such as `rehearsal-zoya`. Never use up a live pitch round to verify setup. Use separate demo and rehearsal labels.

### Withdraw or finalize

The app sends `withdraw(roundId)` from the appropriate holder. For an operator-generated synthetic round the CLI can sign with the corresponding local test holder. Only that recipient needs test gas. If it has zero, the command reports the public address before sending anything. Top it up with Base Sepolia test ETH and retry.

```sh
npm run round -- withdraw rehearsal-isha 3
npm run round -- read rehearsal-isha
npm run round -- withdraw rehearsal-zoya 5
npm run round -- read rehearsal-zoya
```

For a no-exit round run `npm run round -- finalize <label>` once the deadline has passed. The contract allows anyone to finalize. The CLI uses the local coordinator as a gas payer for this call.

## Files and privacy

Only the generated ABI and public Base Sepolia manifests belong in Git. Review the files before pushing. No private input is needed in either public page.

| Location                              | Handling                                                                                                                      |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `.local/base-sepolia-coordinator.key` | Plaintext disposable test key on this machine, mode 0600. Keep it private.                                                    |
| `.local/<label>.holders.json`         | Synthetic holder keys for the CLI. Anyone with a key can exercise that holder's exit.                                         |
| `.local/<label>.round.json`           | Local signed input and private eligibility masks. Never copy into apps, static hosting or logs.                               |
| `packages/shared/deployments/84532/`  | Verified public records only. Review the chain, address, deployment block, code hash, sample reference and transaction links. |
| `packages/shared/examples/v1.json`    | Offline signing example for tests. The sample domain is a dummy address.                                                      |

The ignored directory uses owner-only permissions and stores its contents unencrypted. Keep it out of backups and development server roots. Serve only the app's built output. When setting up Vite, deny `**/.local/**`, `**/*.key` and local round files in addition to its default deny list. Never put keys or unpublished answers in a `VITE_*` variable. A lost coordinator prevents new setup on that deployment. Already open rounds remain independently usable.
