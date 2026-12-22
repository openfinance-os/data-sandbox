// Party identity coherence: every banking party carries a verified identity
// claim, and a multi-domain persona is the same person on both sides.
import { describe, it, expect } from 'vitest';
import { buildBundle } from '../src/generator/index.js';
import { loadPersonasByDomain, loadAllPools } from '../tools/load-fixtures.mjs';

const pools = loadAllPools();
const banking = Object.values(loadPersonasByDomain('banking')).filter(
  (p) => p.persona_id !== 'atm_directory',
);
const insurance = Object.values(loadPersonasByDomain('insurance'));
const multi = banking.filter((p) => (p.domains ?? []).includes('insurance'));

const luhnValid = (digits) => {
  let sum = 0;
  [...digits].reverse().forEach((c, i) => {
    let n = Number(c);
    if (i % 2) n = n * 2 > 9 ? n * 2 - 9 : n * 2;
    sum += n;
  });
  return sum % 10 === 0;
};

function checkPerson(c) {
  for (const k of ['FullName', 'GivenName', 'Surname', 'EmiratesId', 'EmiratesIdExpiryDate']) {
    expect(c[k], k).toBeTruthy();
  }
  expect(c.ResidentialAddress.AddressType).toBe('Residential');
  expect(c.ResidentialAddress.Country).toBe('AE');
  expect(c.ResidentialAddress.AddressLine.length).toBeGreaterThan(0);
  expect(c.EmiratesId).toMatch(/^784-\d{4}-\d{7}-\d$/);
  expect(luhnValid(c.EmiratesId.replace(/-/g, ''))).toBe(false);
  if (c.DateOfBirth) expect(c.EmiratesId.slice(4, 8)).toBe(c.DateOfBirth.slice(0, 4));
}

describe('banking party identity claims', () => {
  for (const persona of banking) {
    it(`${persona.persona_id}: every party has a verified claim`, async () => {
      const b = await buildBundle({ persona, lfi: 'sparse', seed: persona.default_seed, pools });
      for (const party of [b.callingUserParty, ...b.parties]) {
        expect(party.VerifiedClaims.length).toBe(1);
        const { Verification, Claims } = party.VerifiedClaims[0];
        expect(Verification.TrustFramework).toBe('FI');
        if (Claims.IdentityType === 'Person') checkPerson(Claims);
        else expect(Claims.BusinessName).toBeTruthy();
      }
      if ((persona.segment ?? 'Retail') === 'Retail') {
        expect(b.callingUserParty.VerifiedClaims[0].Claims.FullName).toBe(b.identity.fullName);
      }
    });
  }
});

describe('insurance policyholder identity', () => {
  for (const persona of insurance) {
    it(`${persona.persona_id}: EID year matches date of birth`, async () => {
      const b = await buildBundle({ persona, lfi: 'rich', seed: persona.default_seed, pools });
      const lines = Object.keys(b).filter((k) => /Policies$/.test(k) && Array.isArray(b[k]));
      expect(lines.length).toBeGreaterThan(0);
      for (const key of lines) {
        for (const pol of b[key]) {
          const eid = pol.Identity?.EmiratesId?.EmiratesIdNumber;
          const dob = pol.PolicyHolder?.DateOfBirth;
          if (eid && dob) expect(eid.slice(4, 8)).toBe(dob.slice(0, 4));
          if (eid) expect(luhnValid(eid.replace(/-/g, ''))).toBe(false);
        }
      }
    });
  }
});

describe('multi-domain personas are one person', () => {
  it('has multi-domain personas to check', () => expect(multi.length).toBe(8));
  for (const persona of multi) {
    it(`${persona.persona_id}: bank claims match the policyholder`, async () => {
      const b = await buildBundle({ persona, lfi: 'rich', seed: persona.default_seed, pools });
      const c = b.callingUserParty.VerifiedClaims[0].Claims;
      const key = Object.keys(b).find((k) => /Policies$/.test(k) && b[k]?.length);
      for (const pol of b[key]) {
        const h = pol.PolicyHolder;
        expect([h.FirstName, h.LastName]).toEqual([c.GivenName, c.Surname]);
        expect(h.DateOfBirth).toBe(c.DateOfBirth);
        expect(h.MobileNumber).toBe(c.MobileNumber);
        expect(h.EmailAddress).toBe(c.Email);
        expect(pol.Identity.EmiratesId.EmiratesIdNumber).toBe(c.EmiratesId);
      }
    });
  }
});
