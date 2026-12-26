import type { ReceiptRef } from '@onemore/shared/protocol';
import { parseReceiptLink } from '@onemore/shared/reader';

/** Read a pasted receipt link. People often drop the https:// or paste only an ID.
 * Only the two IDs are kept, so the host in the pasted link is never contacted.
 */
export function pastedReceipt(text: string): ReceiptRef {
  const value = text.trim();
  if (/^0x[0-9a-f]{64}$/i.test(value))
    throw new Error('That is only an ID. Paste the full receipt link.');
  try {
    return parseReceiptLink(
      new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : 'https://' + value),
    );
  } catch {
    throw new Error('That is not a complete OneMore receipt link. Copy the whole link again.');
  }
}
