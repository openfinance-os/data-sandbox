// Insurance identity helpers — Phase 2.0 Motor MVP.
// Synthesizes PolicyHolder + Identity (EmiratesId, Visa) sub-objects from the
// persona's demographics + the synthetic-identity-pool. All output is shaped
// to match the v2.1-errata1 Motor schema's mandatory + format constraints
// (UUID, ISO date, E.164 mobile, 3-letter nationality code, 2-letter country,
// Emirates ID dashed pattern, Visa digits-only).

import { drawName } from '../identity.js';
import { MS_PER_DAY } from '../constants.js';
import { NATIONALITY_BY_POOL, personFacts, syntheticEmiratesId } from '../person.js';

// nationality_pool → ISO 3166-1 alpha-3 code; shared with the policy builders.
export { NATIONALITY_BY_POOL };

export function isoDate(now, offsetDays) {
  const d = new Date(now.getTime() + offsetDays * MS_PER_DAY);
  return d.toISOString().slice(0, 10);
}

export function genUuid(rng) {
  const hex = () => Math.floor(rng() * 16).toString(16);
  let id = '';
  for (let i = 0; i < 8; i++) id += hex();
  id += '-';
  for (let i = 0; i < 4; i++) id += hex();
  id += '-4'; // version 4
  for (let i = 0; i < 3; i++) id += hex();
  id += '-';
  id += '89ab'[Math.floor(rng() * 4)];
  for (let i = 0; i < 3; i++) id += hex();
  id += '-';
  for (let i = 0; i < 12; i++) id += hex();
  return id;
}

// Pattern ^784-?[0-9]{4}-?[0-9]{7}-?[0-9]$. Pass the holder's birth year
// (or a DateOfBirth) so the ID agrees with it; three draws either way.
export function genEmiratesId(rng, birth) {
  const drawnYear = 1960 + Math.floor(rng() * 50);
  const seq = Math.floor(rng() * 9_999_999);
  rng();
  const year = birth ? Number(String(birth).slice(0, 4)) : drawnYear;
  return syntheticEmiratesId(year, seq);
}

function genMobileNumber(rng) {
  // E.164: +9715XXXXXXXX (UAE mobile prefix is 5).
  const digits = Math.floor(rng() * 100_000_000);
  return `+9715${String(digits).padStart(8, '0')}`;
}

export function genVisaNumber(rng) {
  return String(Math.floor(rng() * 1_000_000_000)).padStart(9, '0');
}

/**
 * ISO date of birth for a known age — two PRNG draws (month, day), the
 * exact body the health/life/travel builders used to carry locally.
 */
export function dobFromAge(age, rng, now) {
  const year = now.getUTCFullYear() - age;
  const month = 1 + Math.floor(rng() * 12);
  const day = 1 + Math.floor(rng() * 28);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function genDob(persona, rng, now) {
  const [lo, hi] = String(persona.demographics.age_band).split('-').map(Number);
  const age = lo + Math.floor(rng() * (hi - lo + 1));
  return dobFromAge(age, rng, now);
}

function emailLocal(given, surname) {
  return `${given}.${surname}`.toLowerCase().replace(/[^a-z0-9.+_-]/g, '');
}

// Re-key a drawn ID to a holder's DateOfBirth, keeping its sequence number.
export function withBirthYear(party) {
  const id = party.Identity?.EmiratesId;
  if (id && party.DateOfBirth) {
    const seq = Number(id.EmiratesIdNumber.split('-')[2]);
    id.EmiratesIdNumber = syntheticEmiratesId(Number(party.DateOfBirth.slice(0, 4)), seq);
  }
  return party;
}

export function generateInsuranceIdentity({ persona, names, rng, now, seed }) {
  const name = drawName(rng, names);
  const person = personFacts({ persona, name, names, seed, now });
  const gender = rng() < 0.5 ? 'Male' : 'Female';
  const nationality = NATIONALITY_BY_POOL[persona.demographics.nationality_pool] ?? 'ARE';

  const policyHolder = {
    Salutation: gender === 'Male' ? 'Mr' : 'Ms', // optional; LFI-redactable.
    FirstName: name.given,
    LastName: name.surname,
    Gender: gender,
    DateOfBirth: genDob(persona, rng, now),
    Nationality: nationality,
    MobileNumber: genMobileNumber(rng),
    EmailAddress: `${emailLocal(name.given, name.surname)}@example.test`,
    Address: [
      {
        AddressLine: [
          `Building ${1 + Math.floor(rng() * 99)}`,
          `Street ${1 + Math.floor(rng() * 30)}`,
          persona.demographics.emirate,
        ],
        Country: 'AE',
      },
    ],
  };

  const identity = {
    EmiratesId: { EmiratesIdNumber: genEmiratesId(rng) },
  };
  if (persona.demographics.has_visa) {
    identity.Visa = {
      VisaType: 'Employment',
      VisaNumber: genVisaNumber(rng),
    };
  }

  // The same person on every line and in the banking /parties claims; the
  // draws above still run so the rest of the line is unchanged.
  Object.assign(policyHolder, {
    Salutation: person.salutation,
    Gender: person.gender,
    DateOfBirth: person.dateOfBirth,
    MobileNumber: person.mobile,
    EmailAddress: person.email,
    Address: [{ AddressLine: person.addressLine, Country: 'AE' }],
  });
  identity.EmiratesId.EmiratesIdNumber = person.emiratesId;
  return { name, policyHolder, identity };
}
