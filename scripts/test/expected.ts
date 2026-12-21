// The agreed example, independent of any matcher or onchain result.
export const opening = [0, 1, 2, 255, 3];
export const expected = new Map([
  [1, [255, 1, 2, 0, 3]],
  [2, [1, 255, 2, 0, 3]],
  [3, [1, 2, 255, 0, 3]],
  [5, [0, 1, 2, 255, 255]],
  [0, opening],
]);
