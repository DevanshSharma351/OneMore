import type { Deployment, ReceiptRef } from '@onemore/shared/protocol';
import { parseReceiptLink, receiptLink } from '@onemore/shared/reader';

// One key per public reference keeps unrelated saves in different tabs independent.
// Never persist a pasted URL, a label supplied by the user, or a previous outcome.
export function bookmarks(
  target: Pick<Deployment, 'chainId' | 'contractAddress'>,
  base: URL,
  storage: () => Pick<Storage, 'key' | 'getItem' | 'setItem' | 'length' | 'removeItem'> = () =>
    localStorage,
) {
  const prefix = 'onemore.receipt.' + target.chainId + '.' + target.contractAddress.toLowerCase();
  const key = (ref: ReceiptRef) => prefix + receiptLink(base, ref).search;

  function list() {
    const items: ReceiptRef[] = [];
    try {
      const data = storage();
      for (let i = 0; i < data.length; i++) {
        const raw = data.key(i);
        if (!raw?.startsWith(prefix + '?')) continue;
        try {
          const ref = parseReceiptLink(new URL(raw.slice(prefix.length), base));
          if (key(ref) === raw && data.getItem(raw) === '1') items.push(ref);
        } catch {
          /* Ignore malformed entries. */
        }
      }
    } catch {
      /* Browsing without storage still supports public reads. */
    }
    return items;
  }

  function set(ref: ReceiptRef, saved: boolean) {
    const data = storage();
    if (saved) data.setItem(key(ref), '1');
    else data.removeItem(key(ref));
  }
  return { prefix, list, set, key };
}
