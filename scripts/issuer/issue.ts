/** B's mock college issuer. Produces the B -> A round input and one private kit per student.
 *
 *   node scripts/issuer/issue.ts <label> [--pitch]
 *
 * Writes only to .local/ (gitignored):
 *   <prefix><label>.round.json    RoundInput for `npm run round -- check|publish <label>`
 *   <prefix><label>.holders.json  five synthetic holder keys, A's withdraw CLI format
 *   <prefix><label>.kits/<rank>-<name>.json  bundle + test key to import into the student app
 * Issuer and sponsor keys are generated, used once and never stored.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { hashTypedData } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import {
  BENEFIT_INR,
  domain,
  FUND_RULES_HASH,
  policyMessage,
  priorityHash,
  SCHEMA_VERSION,
  type Policy,
  type Registration,
  type RoundInput,
} from '@onemore/shared/protocol';
import { issueCredential, publicRegistration, randomBytes32 } from '@onemore/credentials';
import { toJson } from '@onemore/credentials/codec';
import { five } from '@onemore/matcher';
import { deploymentTarget, readPublicRecord, run } from '../deploy/commands.ts';
import { ensurePrivateDirectory, privateDirectory } from '../deploy/wallet.ts';
import { eligibility, publication } from '../round/example.ts';
import { deploymentSchema, preflight } from '../round/input.ts';

export const NAMES = ['meera', 'arjun', 'isha', 'kabir', 'zoya'] as const;
const REGISTRATION_WINDOW = 3_600n;
const WITHDRAWAL_WINDOW = 14n * 86_400n;

await run(async () => {
  const { positional, deploymentFile, privatePrefix } = deploymentTarget(process.argv.slice(2));
  const [label, ...extra] = positional;
  if (!label || extra.length || !/^[a-z][a-z0-9-]{0,39}$/.test(label) || label === 'contract')
    throw new Error('Usage: node scripts/issuer/issue.ts <label> [--pitch]');

  const deployment = deploymentSchema.parse(readPublicRecord(deploymentFile));
  // A's ensurePrivateDirectory checks POSIX modes, which Windows cannot report.
  if (process.platform === 'win32') mkdirSync(privateDirectory, { recursive: true });
  else ensurePrivateDirectory();
  const file = (suffix: string) => new URL(privatePrefix + label + suffix, privateDirectory);
  const inputFile = file('.round.json');
  const holdersFile = file('.holders.json');
  const kitsDir = file('.kits/');
  if (existsSync(inputFile) || existsSync(holdersFile) || existsSync(kitsDir))
    throw new Error('Choose a fresh label. Existing inputs are never overwritten.');

  // Local clock only; A's `round check` re-checks against the chain before publishing.
  const now = BigInt(Math.floor(Date.now() / 1000));
  const d = domain(deployment.chainId, deployment.contractAddress);
  const issuer = privateKeyToAccount(generatePrivateKey());
  const sponsorA = privateKeyToAccount(generatePrivateKey());
  const sponsorB = privateKeyToAccount(generatePrivateKey());
  const holderKeys = NAMES.map(() => generatePrivateKey());
  const holders = holderKeys.map((k) => privateKeyToAccount(k));
  const ids = five(NAMES.map(() => randomBytes32()));

  const policy: Policy = {
    roundId: randomBytes32(),
    issuer: issuer.address,
    sponsorA: sponsorA.address,
    sponsorB: sponsorB.address,
    priorityHash: priorityHash(ids),
    fundRulesHash: FUND_RULES_HASH,
    benefitInr: BENEFIT_INR,
    allowSourceChanges: true,
    registrationDeadline: now + REGISTRATION_WINDOW,
    withdrawalDeadline: now + WITHDRAWAL_WINDOW,
  };
  const policyTyped = policyMessage(d, policy);
  const policyHash = hashTypedData(policyTyped);

  const registrations: Registration[] = [];
  const kits: { name: string; json: string }[] = [];
  for (const [i, name] of NAMES.entries()) {
    const holder = holders[i]!;
    const bundle = await issueCredential(issuer, {
      domain: d,
      roundId: policy.roundId,
      policyHash,
      applicationId: ids[i]!,
      holder: holder.address,
      rank: i + 1,
      expiresAt: policy.withdrawalDeadline,
      eligibility: eligibility[i]!,
    });
    // Each synthetic holder consents to exactly the answers in the shared publication table.
    registrations.push(
      await publicRegistration(bundle, holder, publication.yes[i]! | publication.no[i]!),
    );
    kits.push({
      name: `${i + 1}-${name}`,
      json: toJson(
        {
          kind: 'onemore/student-kit',
          note: 'Fictional applicant. Testnet-only key. Never fund with real assets.',
          label: name,
          bundle,
          testHolderKey: holderKeys[i],
        },
        2,
      ),
    });
  }

  const input: RoundInput = {
    schemaVersion: SCHEMA_VERSION,
    chainId: deployment.chainId,
    contractAddress: deployment.contractAddress,
    policy,
    approvalA: await sponsorA.signTypedData(policyTyped),
    approvalB: await sponsorB.signTypedData(policyTyped),
    registrations: five(registrations),
    privateEligibility: eligibility,
  };
  // Same checks A runs before publishing: signatures, consent, openings and the matcher plan.
  const plan = await preflight(input, deployment, now);

  writeFileSync(holdersFile, toJson(holderKeys, 2) + '\n', { flag: 'wx', mode: 0o600 });
  writeFileSync(inputFile, toJson(input, 2) + '\n', { flag: 'wx', mode: 0o600 });
  mkdirSync(kitsDir, { mode: 0o700 });
  for (const kit of kits)
    writeFileSync(new URL(kit.name + '.json', kitsDir), kit.json + '\n', {
      flag: 'wx',
      mode: 0o600,
    });

  console.log(
    `Issued ${label} on chain ${deployment.chainId} · ${plan.alternatives.length} exits checked`,
  );
  console.log(
    'Registration closes',
    new Date(Number(policy.registrationDeadline) * 1000).toISOString(),
    '· withdrawals close',
    new Date(Number(policy.withdrawalDeadline) * 1000).toISOString(),
  );
  console.log('Round input, holder keys and student kits saved only in .local/.');
  console.log(`Next (A): npm run round -- check ${label}${privatePrefix ? ' --pitch' : ''}`);
});
