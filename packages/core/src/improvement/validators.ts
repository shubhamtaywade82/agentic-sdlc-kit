// packages/core/src/improvement/validators.ts
//
// Checksum validators for identifier scanning. A pattern alone matches too many random digit
// strings; a valid check digit cuts that to roughly one in ten (Verhoeff, Luhn). No dependencies.

// Verhoeff tables (dihedral group D5).
const D: ReadonlyArray<ReadonlyArray<number>> = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const P: ReadonlyArray<ReadonlyArray<number>> = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];
const INV: ReadonlyArray<number> = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9];

function cell(table: ReadonlyArray<ReadonlyArray<number>>, r: number, c: number): number {
  const v = table[r]?.[c];
  if (v === undefined) throw new RangeError('verhoeff table index out of range');
  return v;
}

/** True when the full digit string (payload plus check digit) is Verhoeff-valid. */
export function verhoeffValid(digits: string): boolean {
  if (!/^[0-9]+$/.test(digits)) return false;
  let c = 0;
  for (let i = 0; i < digits.length; i++) {
    const digit = digits.charCodeAt(digits.length - 1 - i) - 48;
    c = cell(D, c, cell(P, i % 8, digit));
  }
  return c === 0;
}

/** The check digit that makes `payload` Verhoeff-valid when appended. */
export function verhoeffCheckDigit(payload: string): string {
  if (!/^[0-9]+$/.test(payload)) throw new RangeError('payload must be digits');
  let c = 0;
  for (let i = 0; i < payload.length; i++) {
    const digit = payload.charCodeAt(payload.length - 1 - i) - 48;
    c = cell(D, c, cell(P, (i + 1) % 8, digit));
  }
  const inv = INV[c];
  if (inv === undefined) throw new RangeError('verhoeff inverse out of range');
  return String(inv);
}

/** True when the digit string passes the Luhn checksum. */
export function luhnValid(digits: string): boolean {
  if (!/^[0-9]+$/.test(digits)) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48;
    if (double) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    double = !double;
  }
  return sum % 10 === 0;
}
