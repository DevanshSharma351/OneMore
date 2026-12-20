/** Every field is indexed in ascending rank order. Bit f denotes fund f. */
export type Five<T> = readonly [T, T, T, T, T];
export type Matrix = Five<number>;
export interface Evidence {
  yes: Matrix;
  no: Matrix;
}
export interface Decision {
  funds: Five<number>;
  shortages: Five<number>;
}
export interface Plan {
  initial: Decision;
  alternatives: { exitRank: number; decision: Decision }[];
}

export const NO_FUND = 255;
const ALL_FUNDS = 0b1111;
const slots = [0, 1, 2, 3, 4] as const;

export function five<T>(values: readonly T[]): Five<T> {
  if (values.length !== 5) throw new RangeError('Expected five entries in rank order');
  return values as Five<T>;
}

function validate(matrix: Matrix): void {
  five(matrix);
  for (const mask of matrix) {
    if (!Number.isInteger(mask) || mask < 0 || mask > ALL_FUNDS) {
      throw new RangeError('Each fund mask must be an integer in 0..15');
    }
  }
}

/** All partial injections, including assigning nobody. Generate once, order once. */
function enumerate(): Five<number>[] {
  const out: Five<number>[] = [];
  const current: number[] = [];
  function visit(used: number) {
    if (current.length === 5) {
      out.push(Object.freeze(five([...current])));
      return;
    }
    for (let fund = 0; fund < 4; fund++) {
      const bit = 1 << fund;
      if (used & bit) continue;
      current.push(fund);
      visit(used | bit);
      current.pop();
    }
    current.push(NO_FUND);
    visit(used);
    current.pop();
  }
  visit(0);
  return out;
}

function countAssigned(funds: Five<number>) {
  return funds.filter((f) => f !== NO_FUND).length;
}

function compare(a: Five<number>, b: Five<number>): number {
  const size = countAssigned(b) - countAssigned(a);
  if (size) return size;
  for (const i of slots) {
    const left = a[i] !== NO_FUND;
    const right = b[i] !== NO_FUND;
    if (left !== right) return left ? -1 : 1;
  }
  for (const i of slots) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

export const assignments = Object.freeze(enumerate().sort(compare));

/** Maximize seats, prefer the highest-ranked membership, then lowest fund sequence. */
export function solve(eligible: Matrix, exitRank = 0): Five<number> {
  validate(eligible);
  if (!Number.isInteger(exitRank) || exitRank < 0 || exitRank > 5) {
    throw new RangeError('Exit rank must be 0 (opening) or a rank in 1..5');
  }
  // The empty assignment always qualifies.
  return assignments.find((funds) =>
    slots.every(
      (i) => funds[i] === NO_FUND || (i + 1 !== exitRank && !!(eligible[i] & (1 << funds[i]))),
    ),
  )!;
}

function countBits(bits: number): number {
  let count = 0;
  while (bits) {
    bits &= bits - 1;
    count++;
  }
  return count;
}

function shortage(no: Matrix, earlierRecipients: number, index: number): number {
  const self = 1 << index;
  // Prove impossibility even if every unknown is eligible. Prefer a small witness.
  let best = 0;
  for (let subset = 0; subset < self; subset++) {
    if ((subset & earlierRecipients) !== subset) continue;
    const witness = subset | self;
    let possible = 0;
    for (const i of slots) {
      if (witness & (1 << i)) possible |= ALL_FUNDS & ~no[i];
    }
    if (
      countBits(witness) > countBits(possible) &&
      (!best || countBits(witness) < countBits(best))
    ) {
      best = witness;
    }
  }
  if (!best) throw new Error('Insufficient public shortage evidence for rank ' + (index + 1));
  return best;
}

function prove(eligible: Matrix, evidence: Evidence, exitRank: number): Decision {
  const funds = solve(eligible, exitRank);
  let earlierRecipients = 0;
  const shortages = slots.map((i) => {
    if (i + 1 === exitRank) return 0;
    if (funds[i] === NO_FUND) return shortage(evidence.no, earlierRecipients, i);
    if (!(evidence.yes[i] & (1 << funds[i]))) {
      throw new Error('Missing public eligibility for rank ' + (i + 1) + ', fund ' + funds[i]);
    }
    earlierRecipients |= 1 << i;
    return 0;
  });
  return { funds, shortages: five(shortages) };
}

/** Fail before submission if the consented answers cannot prove every list. */
export function planRound(eligible: Matrix, evidence: Evidence): Plan {
  validate(eligible);
  validate(evidence.yes);
  validate(evidence.no);
  for (const i of slots) {
    if (evidence.yes[i] & ~eligible[i] || evidence.no[i] & eligible[i]) {
      throw new Error('Published answers conflict with eligibility at rank ' + (i + 1));
    }
  }
  const initial = prove(eligible, evidence, 0);
  const alternatives = slots
    .filter((i) => initial.funds[i] !== NO_FUND)
    .map((i) => {
      const exitRank = i + 1;
      const decision = prove(eligible, evidence, exitRank);
      if (
        slots.some((j) => j !== i && initial.funds[j] !== NO_FUND && decision.funds[j] === NO_FUND)
      ) {
        throw new Error('Replacement would drop a continuing recipient');
      }
      return { exitRank, decision };
    });
  return { initial, alternatives };
}
