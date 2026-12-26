import { el } from '@onemore/ui/labels';
import { icon } from './shell.ts';

const tasks = [
  [
    'Try a proof without a kit',
    'Try a proof',
    '/wallet/?demo=1',
    [
      'Choose one question for a fictional student. Review the answer marked Share and the three marked Omit.',
      'Sign and verify in this tab. Inspect the signed message or try changing the answer and using the proof again.',
      'Open the separate Base Sepolia receipt and choose “What did I publish?” to check the original issuer signature and the holder’s public consent.',
    ],
  ],
  [
    'Check a decision',
    'Open Receipts',
    '/receipt/',
    [
      'Get the public receipt link from your issuer or open a receipt from Wallet. You can also pick a sample on the Receipts screen.',
      'Paste the link and choose Open receipt. Check the current result and priority rank. No wallet is required.',
      'Open “Why this result?” to compare the opening list with approved outcomes. Watch for changes while the tab is visible, or save a shortcut on a private device.',
    ],
  ],
  [
    'Add a student kit',
    'Open Wallet',
    '/wallet/',
    [
      'Ask the issuer for your fictional student kit. Use a private browser profile. Never upload a real key.',
      'Choose the JSON file, drop it on the page or paste the kit text. Check the name and round before choosing Add credential.',
      'Open “My answers and public disclosures” to see which answers are already public. Removing the kit clears the browser copy only.',
    ],
  ],
  [
    'Understand the waitlist',
    'Explore a round',
    '/overview/',
    [
      'In Overview, choose a public example or paste your receipt link. Your rank determines your place in line. Each fund has its own eligibility rules.',
      'Choose an offered rank to preview a departure. A recipient can move to a different fund so that someone waiting can take the available place.',
      'Look for “Recorded” to find the result on the contract. A preview changes nothing. Practice lets you edit eligibility locally and try other round sizes.',
    ],
  ],
  [
    'Practice with your own example',
    'Build a round',
    '/overview/?practice=1',
    [
      'Choose the number of students and funds, then enter the waiver amount. Each fund has one place. Rank 1 has first priority.',
      'Name each fund and tick the boxes for the students who qualify. Read the opening list in Allocation preview.',
      'Choose a departure to compare the assignments. Changes stay in this tab until you reset the round or reload. Practice never signs or submits anything.',
    ],
  ],
  [
    'Ask for one answer',
    'Open Verify',
    '/check/',
    [
      'Paste a receipt for one application, or enter a round ID to allow any applicant in that round. Select a fund. Choose Create request.',
      'Send the request link or show the QR to the student. Have them review and sign before the five-minute timer ends.',
      'On this same browser, open the returned answer link or paste it into the request. Check the signed answer and the separate registration result. Each request works once.',
    ],
  ],
  [
    'Answer a request',
    'Check my kit',
    '/wallet/',
    [
      'Open the link your verifier sent or scan their QR with your camera. Check the site address, student and requested fund.',
      'Import a matching kit if prompted. Review the exact answer and accompanying identifiers. Decline if the request is unexpected.',
      'Choose Share this one answer and sign. Send the answer link directly to the verifier. Do not post it publicly.',
    ],
  ],
  [
    'Release an offer',
    'Review my offer',
    '/wallet/',
    [
      'Select the credential with an active offer. Check the deadline in Wallet. An offer can only be released while the round is open.',
      'Use the matching holder wallet on Base Sepolia with test ETH for gas. Choose Give up my waiver and read the confirmation.',
      'Confirm only if you want to give it up permanently. Wait for the transaction, then reopen the original receipt. A release does not guarantee another student a waiver.',
    ],
  ],
] as const;

export function setupGuide() {
  const help = el('button', 'How it works', 'guide-open');
  help.id = 'help';
  help.prepend(icon('help'));
  const dialog = el('dialog', '', 'guide paper');
  dialog.setAttribute('aria-labelledby', 'guide-title');
  const row = el('div', '', 'section-head');
  const title = el('h2', 'How it works');
  title.id = 'guide-title';
  const close = el('button', '', 'circle');
  close.append(icon('close'));
  close.setAttribute('aria-label', 'Close guide');
  row.append(title, close);
  dialog.append(
    row,
    el(
      'p',
      'Choose what you want to do. OneMore uses fictional credentials on the Base Sepolia test network.',
    ),
  );
  tasks.forEach(([name, cta, href, steps], i) => {
    const item = el('details');
    item.name = 'task';
    item.open = i === 0;
    const list = el('ol');
    for (const text of steps) list.append(el('li', text));
    const link = el('a', cta, 'link-out');
    link.href = href;
    link.append(icon('arrow'));
    item.append(el('summary', name), list, link);
    dialog.append(item);
  });
  document.body.append(dialog);
  help.onclick = () => {
    const current = location.pathname === '/present/' ? 'Answer a request' : null;
    const destination =
      location.pathname +
      (['?practice=1', '?demo=1'].includes(location.search) ? location.search : '');
    const index = tasks.findIndex(([name, , path]) =>
      current ? name === current : path === destination,
    );
    dialog.querySelectorAll('details')[Math.max(0, index)]!.open = true;
    dialog.showModal();
    dialog.scrollTop = 0;
  };
  close.onclick = () => dialog.close();
  dialog.onclick = (e) => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientY < r.top || e.clientX > r.right || e.clientY > r.bottom)
      dialog.close();
  };
  return help;
}
