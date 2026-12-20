# OneMore

OneMore lets a student prove a scholarship eligibility fact and check what happened to their place when a recipient leaves. This ChainShift PS-04 prototype uses fictional records and four equal ₹25,000 tuition waivers.

**Building the student app or independent verifier?** Start with [the v1 developer handoff](docs/PROTOCOL.md) and its [signed example](packages/shared/examples/v1.json).

Use Node 24 and npm. The shared contract interface and signing example work without a live network.

```sh
npm ci --ignore-scripts
npm run test:protocol
```

For the contract, install [Foundry](https://getfoundry.sh/). The workspace pins Solidity 0.8.39. Run `npm run build` to regenerate the viem ABI and `npm run check` to check the workspace.

The intended public network is Base Sepolia. There is no public deployment in this initial handoff. The signing example is synthetic and offline. Keep private inputs and test keys under the ignored `.local/` directory.
