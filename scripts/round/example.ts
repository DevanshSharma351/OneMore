import type { Evidence, Matrix } from '@onemore/matcher';

// Synthetic full matrix for the local operator. Never import this module in a browser.
export const eligibility: Matrix = [0b0011, 0b0111, 0b0101, 0b0001, 0b1001];
export const publication: Evidence = {
  yes: [0b0011, 0b0110, 0b0100, 0b0001, 0b1000],
  no: [0b1000, 0b1000, 0b1000, 0b1000, 0b0000],
};
