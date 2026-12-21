# Base Sepolia development deployment

These records were published on 21 December 2026 for integration. All applications, sponsors, issuer accounts and waivers are fictional. No real funds are held by OneMore.

| Item | Public record |
| --- | --- |
| Network | Base Sepolia · chain 84532 |
| Contract | [`0xCd83794f9d4B8a9Df746ad8dD68e240D7F6B6E7B`](https://sepolia.basescan.org/address/0xCd83794f9d4B8a9Df746ad8dD68e240D7F6B6E7B) |
| Deployment | [Block 74,541,560](https://sepolia.basescan.org/tx/0xa26fad8d977b046a50eafaeda8143669d35d4666736de3c77b39e1ba7b543854) · 2,654,722 gas |
| Build | [Source at deployment](https://github.com/DevanshSharma351/OneMore/tree/67d0c1c0d406fc9d8984209cd1e6fd34b3bfb728/contracts/src) · Solidity 0.8.39 · Cancun · optimizer 200 |
| Integration | [Contract manifest](../packages/shared/deployments/84532/contract.json) · [Generated ABI](../packages/shared/src/generated/oneMore.ts) · [Signing protocol](PROTOCOL.md) |

## Public samples

| Round | Opening transaction | Setup gas · 8 transactions | Withdrawal deadline · UTC |
| --- | --- | ---: | --- |
| [Isha](../packages/shared/deployments/84532/dev-isha.json) | [Block 74,541,845](https://sepolia.basescan.org/tx/0x69022736717d36b8e7bb445f1b535dece4279b3bb587b8ed0661b64dde1097be) | 1,226,939 | 4 Jan 2027 05:16:53 |
| [Zoya](../packages/shared/deployments/84532/dev-zoya.json) | [Block 74,542,026](https://sepolia.basescan.org/tx/0x4e8675b79962ff7cb6bf4140f386430e444c073edca5a9191ed6e966ae61307c) | 1,226,951 | 4 Jan 2027 05:17:29 |

The names distinguish two separate rehearsal scenarios. Each opened with the full five-person roster and four pre-approved exits. At blocks 74,542,116 and 74,542,125 respectively, both sample receipts showed rank 4, waitlisted (2), no fund (255), shortage (1) and open phase (2). Each sample has its own round and application ID. Read again for current results. Only the appropriate original holder can trigger an exit. Use fresh rounds with the team's own test wallets for the final presentation.

## Reproduce the checks

Start with Node 24 in a clean checkout. No secrets are required.

```sh
npm ci --ignore-scripts
npm run round -- read dev-isha
npm run round -- read dev-zoya
npm run preview:base
```

Stop the read-only preview with Ctrl+C. With Foundry installed, rebuild the creation bytecode and compare public state through two RPC providers.

```sh
npm run verify:base
BASE_SEPOLIA_RPC_URL=https://base-sepolia-rpc.publicnode.com npm run verify:base
```

The deployment check compares the original creation transaction with the compiled code, the onchain runtime hash with the manifest, and the recorded coordinator with the deployer. For each round the verifier checks the deadline, opening logs, every approved decision and the sample receipt. This is a reproducible local comparison. Explorer source verification is separate.

Both sample pages were checked in a browser at phone widths, including opening their details and refreshing a live result. A physical second device, hosted independent verifier and student wallet flow still need an integration rehearsal.
