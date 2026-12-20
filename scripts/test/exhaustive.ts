/**
 * Optional, exhaustive model check. It uses every 5x4 matrix with all answers
 * known. No wallets, network access or Solidity calls. Keep the independent
 * oracle separate from the production partial-injection enumerator.
 */
import { five, NO_FUND, planRound, type Decision, type Matrix } from '@onemore/matcher';

// Greedy insertion in priority order with augmenting paths is an independent
// way to find the maximum, highest-priority group. Only membership matters here.
function recipients(matrix: Matrix, exit: number) {
  const owner = [-1, -1, -1, -1];
  let visited = 0;
  function insert(rankIndex: number): boolean {
    for (let f = 0; f < 4; f++) {
      const bit = 1 << f;
      if (visited & bit || !(matrix[rankIndex]! & bit)) continue;
      visited |= bit;
      const displaced = owner[f]!;
      if (displaced < 0 || insert(displaced)) {
        owner[f] = rankIndex;
        return true;
      }
    }
    return false;
  }
  let mask = 0;
  for (let i = 0; i < 5; i++) {
    if (i + 1 === exit) continue;
    visited = 0;
    if (insert(i)) mask |= 1 << i;
  }
  return mask;
}

function check(matrix: Matrix, exit: number, list: Decision) {
  let awarded = 0;
  let used = 0;
  for (let i = 0; i < 5; i++) {
    const f = list.funds[i]!;
    const group = list.shortages[i]!;
    if (exit === i + 1) {
      if (f !== NO_FUND || group !== 0) throw new Error('Departed applicant present');
    } else if (f !== NO_FUND) {
      const bit = 1 << f;
      if (used & bit || !(matrix[i]! & bit) || group !== 0) throw new Error('Invalid award');
      used |= bit;
      awarded |= 1 << i;
    } else {
      if (!(group & (1 << i)) || group & ~(awarded | (1 << i)))
        throw new Error('Invalid witness members');
      let available = 0,
        people = 0;
      for (let j = 0; j <= i; j++)
        if (group & (1 << j)) {
          people++;
          available |= matrix[j]!;
        }
      let seats = 0;
      for (let bit = 1; bit < 16; bit <<= 1) if (available & bit) seats++;
      if (seats >= people) throw new Error('Insufficient shortage witness');
    }
  }
  if (awarded !== recipients(matrix, exit)) throw new Error('Membership mismatch for exit ' + exit);
  return awarded;
}

const count = 1 << 20;
let replacements = 0;
for (let code = 0; code < count; code++) {
  const matrix: Matrix = [
    code & 15,
    (code >> 4) & 15,
    (code >> 8) & 15,
    (code >> 12) & 15,
    code >> 16,
  ];
  try {
    const plan = planRound(matrix, { yes: matrix, no: five(matrix.map((m) => 15 ^ m)) });
    const opening = check(matrix, 0, plan.initial);
    let required = opening;
    for (const { exitRank, decision } of plan.alternatives) {
      const bit = 1 << (exitRank - 1);
      if (!(required & bit)) throw new Error('Unexpected or duplicate exit');
      const replacement = check(matrix, exitRank, decision);
      if ((opening & ~replacement) !== bit) throw new Error('Continuing recipient lost');
      required &= ~bit;
      replacements++;
    }
    if (required) throw new Error('Missing exit');
  } catch (error) {
    throw new Error('Failed for synthetic matrix ' + matrix.join(','), { cause: error });
  }
}
console.log(
  'Verified ' +
    count +
    ' opening matrices and ' +
    replacements +
    ' permitted exits (' +
    (count + replacements) +
    ' lists).',
);
