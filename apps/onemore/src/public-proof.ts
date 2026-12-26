import { FUNDS, type ReceiptRef } from '@onemore/shared/protocol';
import { publicProofReader } from '@onemore/ui/chain';
import { el, explorerLink, facts, short } from '@onemore/ui/labels';
import { deployment } from './config.ts';

export function disclosurePanel(ref: ReceiptRef) {
  const panel = el('details', '', 'publication paper');
  const body = el('div', '', 'stack');
  body.setAttribute('role', 'status');
  panel.append(el('summary', 'What did I publish?'), body);
  const read = publicProofReader(deployment);
  async function check() {
    body.replaceChildren(el('p', 'Checking the original transaction and both signatures…', 'hint'));
    try {
      const proof = await read(ref);
      if (!panel.isConnected) return;
      const rows = FUNDS.map((name, i) => {
        const bit = 1 << i;
        return [
          name,
          proof.yesMask & bit ? 'Public yes' : proof.noMask & bit ? 'Public no' : 'Not disclosed',
        ] as const;
      });
      const validity = new Date(Number(proof.expiresAt) * 1000).toLocaleString();
      body.replaceChildren(
        el('h2', 'Consent verified'),
        el(
          'p',
          'The issuer signed the credential. The holder signed exactly which answers could appear in this registration.',
          'hint',
        ),
        facts(rows),
        el(
          'p',
          'Undisclosed answers remain commitments. This historical check does not prove who holds the wallet today.',
          'hint',
        ),
        facts([
          ['Issuer', short(proof.issuer)],
          ['Holder', short(proof.holder)],
          ['Credential expiry', validity],
        ]),
        explorerLink('tx/' + proof.transactionHash, 'Registration at block ' + proof.blockNumber),
      );
    } catch {
      const retry = el('button', 'Retry verification', 'secondary');
      retry.onclick = check;
      body.replaceChildren(
        el(
          'p',
          'Could not confirm the original registration. Check your connection or try again.',
          'notice bad',
        ),
        retry,
      );
    }
  }
  panel.ontoggle = () => {
    if (!panel.open) return;
    panel.ontoggle = null;
    void check();
  };
  return panel;
}
