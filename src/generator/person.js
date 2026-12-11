// One synthetic person per (persona, seed): the facts the banking /parties
// claims and every insurance policyholder share, from a side-channel PRNG so
// no other draw moves. The name comes from the main generator rng (its first
// draw in both domains).

import { makePrng } from '../prng.js';

export const NATIONALITY_BY_POOL = { emirati: 'ARE', expat_arab: 'EGY', expat_indian: 'IND' };

const pad = (n, w) => String(n).padStart(w, '0');
const day = (d) => d.toISOString().slice(0, 10);

// 784-YYYY-NNNNNNN-C with YYYY the birth year. The check digit is always one
// off the Luhn value, so the number can never be a real Emirates ID.
export function syntheticEmiratesId(year, seq) {
  const digits = `784${year}${pad(seq, 7)}`;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let v = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 0) v = v * 2 > 9 ? v * 2 - 9 : v * 2;
    sum += v;
  }
  return `784-${year}-${pad(seq, 7)}-${(((10 - (sum % 10)) % 10) + 1) % 10}`;
}

export function personFacts({ persona, name, names, seed, now }) {
  const rng = makePrng(persona.persona_id, 'person', seed);
  const d = persona.demographics ?? {};
  const [lo, hi] = String(d.age_band ?? '30-40')
    .split('-')
    .map(Number);
  const birth = new Date(now);
  birth.setUTCFullYear(birth.getUTCFullYear() - lo - Math.floor(rng() * (hi - lo + 1)));
  birth.setUTCMonth(Math.floor(rng() * 12), 1 + Math.floor(rng() * 28));
  const expiry = new Date(now);
  expiry.setUTCDate(expiry.getUTCDate() + 60 + Math.floor(rng() * 1700));
  const female = (names?.female_given_names ?? []).includes(name.given);
  return {
    given: name.given,
    surname: name.surname,
    fullName: `${name.given} ${name.surname}`,
    gender: female ? 'Female' : 'Male',
    salutation: female ? 'Ms' : 'Mr',
    dateOfBirth: day(birth),
    nationality: NATIONALITY_BY_POOL[d.nationality_pool] ?? 'ARE',
    emiratesId: syntheticEmiratesId(birth.getUTCFullYear(), Math.floor(rng() * 9999999)),
    emiratesIdExpiry: day(expiry),
    mobile: `+9715${pad(Math.floor(rng() * 1e8), 8)}`,
    email: `${name.given}.${name.surname}@example.test`.toLowerCase().replace(/[^a-z0-9.@_-]/g, ''),
    addressLine: [
      `Building ${1 + Math.floor(rng() * 99)}`,
      `Street ${1 + Math.floor(rng() * 30)}`,
      emirateLabel(d.emirate),
    ],
  };
}

const EMIRATES = [
  'Abu Dhabi',
  'Dubai',
  'Sharjah',
  'Ajman',
  'Umm Al Quwain',
  'Ras Al Khaimah',
  'Fujairah',
];
// Persona manifests spell the emirate as `abu_dhabi`, `AbuDhabi` or `Dubai`.
function emirateLabel(raw) {
  const key = String(raw ?? '')
    .replace(/[^a-z]/gi, '')
    .toLowerCase();
  return EMIRATES.find((e) => e.replace(/ /g, '').toLowerCase() === key) ?? 'Dubai';
}
