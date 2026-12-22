/** Public Base Sepolia servers, in order. Build inputs only: never read one from a link.
 * Each must allow browser requests, serve state back to the deployment and 200-block log queries.
 * packages/ui/vite.ts puts exactly these origins in the Content-Security-Policy.
 */
export const PUBLIC_RPCS = [
  'https://sepolia.base.org',
  'https://base-sepolia-rpc.publicnode.com',
  'https://base-sepolia.gateway.tenderly.co',
] as const;
