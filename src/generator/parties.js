// /accounts/{AccountId}/parties + /parties generation.
// AEParty requires PartyId, PartyType (Delegate|Joint|Sole), PartyCategory
// (Retail|SME|Corporate), AccountRole and VerifiedClaims. Each party carries
// one verified Person claim (CorporateClaims for a business calling user),
// built from src/generator/person.js so it matches the insurance
// policyholder for multi-domain personas.
//
// Joint and custodian-for-minor accounts emit multiple Party records per
// account: the primary holder + secondary holder for Joint, and the custodian
// + each minor dependent for custodian-for-minor.
//
// SME / Corporate personas (persona.organisation present) emit one Party per
// declared signatory in addition to (or in place of) the individual-side
// holder. PartyType + AccountRole come from the persona's organisation.signatories
// entries — values constrained to spec enums by
// tools/lint-persona-spec-conformance.mjs (EXP-01).

import { drawName } from './identity.js';
import { personFacts } from './person.js';

const ROLE_BY_INDEX = ['Granter', 'Beneficiary'];

export function generateParties({ persona, accounts, identity, rng, pools, now, seed, names }) {
  const perAccount = [];
  const personaSegment = persona.segment ?? 'Retail';
  const verifiedAt = accounts.map((a) => a.OpeningDate).sort()[0];
  const other = (key, given, surname, ageBand) =>
    personFacts({
      persona: {
        persona_id: `${persona.persona_id}-${key}`,
        demographics: { ...persona.demographics, ...(ageBand ? { age_band: ageBand } : {}) },
      },
      name: { given, surname },
      names,
      seed,
      now,
    });

  for (let i = 0; i < accounts.length; i++) {
    const acc = accounts[i];
    const accSpec = persona.accounts[i];
    const role = ROLE_BY_INDEX[Math.min(i, ROLE_BY_INDEX.length - 1)];

    if (acc.AccountType !== 'Retail' && Array.isArray(persona.organisation?.signatories)) {
      // Business-segment account: one Party per signatory. Spec values are
      // copied verbatim from the persona (lint guarantees they're valid).
      persona.organisation.signatories.forEach((sig, idx) => {
        const r = sig._resolved;
        const facts = r ? other(`sig-${idx + 1}`, r.given, r.surname) : identity.person;
        perAccount.push(
          makeParty({
            _accountId: acc.AccountId,
            partySuffix: String(idx + 1).padStart(2, '0'),
            personaId: persona.persona_id,
            type: sig.party_type ?? 'Sole',
            role: sig.account_role ?? 'Principal',
            category: acc.AccountType,
            claims: personClaim(facts, verifiedAt),
          }),
        );
      });
      continue;
    }

    // Retail-segment account (or no organisation declared): individual holder.
    perAccount.push(
      makeParty({
        _accountId: acc.AccountId,
        partySuffix: '01',
        personaId: persona.persona_id,
        type: accSpec?.party_type === 'Joint' ? 'Joint' : 'Sole',
        role,
        category: acc.AccountType,
        claims: personClaim(identity.person, verifiedAt),
      }),
    );

    // Secondary holder for Joint accounts.
    if (accSpec?.party_type === 'Joint' && persona.secondary_holder) {
      const secondary = persona.secondary_holder;
      perAccount.push(
        makeParty({
          _accountId: acc.AccountId,
          partySuffix: '02',
          personaId: persona.persona_id,
          type: 'Joint',
          role: 'Granter',
          category: acc.AccountType,
          claims: personClaim(other('joint', secondary.given, secondary.surname), verifiedAt),
        }),
      );
    }

    // Custodian-for-minor: one party per minor dependent.
    if (accSpec?.custodian_for_minor && Array.isArray(persona.minor_dependents)) {
      persona.minor_dependents.forEach((minor, idx) => {
        perAccount.push(
          makeParty({
            _accountId: acc.AccountId,
            partySuffix: String(idx + 2).padStart(2, '0'),
            personaId: `${persona.persona_id}-minor-${idx + 1}`,
            type: 'Sole',
            role: 'CustodianForMinor',
            category: acc.AccountType,
            claims: personClaim(
              other(`minor-${idx + 1}`, minor.given, minor.surname, minor.age_band),
              verifiedAt,
            ),
          }),
        );
      });
    }
  }

  // Calling-user /parties: the person, or for a business persona the
  // organisation (CorporateClaims).
  const org = persona.organisation;
  const callingUser = {
    PartyId: `${persona.persona_id.replace(/_/g, '-')}-party`,
    PartyType: org?.signatories?.[0]?.party_type ?? 'Sole',
    PartyCategory: personaSegment,
    VerifiedClaims:
      org?._resolved?.legalName && personaSegment !== 'Retail'
        ? [
            {
              Verification: { TrustFramework: 'FI', Time: verifiedAt },
              Claims: {
                IdentityType: 'Business',
                BusinessName: org._resolved.legalName,
                TradeLicenceNumber: `TL-${identity.person.emiratesId.slice(9, 16)}`,
                CountryOfIncorporation: 'AE',
                CorporateAddress: { AddressLine: identity.person.addressLine, Country: 'AE' },
              },
            },
          ]
        : [personClaim(identity.person, verifiedAt)],
  };

  void drawName;
  void rng;
  void pools;

  return { perAccount, callingUser };
}

function personClaim(f, time) {
  return {
    Verification: { TrustFramework: 'FI', Time: time },
    Claims: {
      IdentityType: 'Person',
      FullName: f.fullName,
      GivenName: f.given,
      Surname: f.surname,
      Salutation: f.salutation,
      DateOfBirth: f.dateOfBirth,
      Nationality: f.nationality,
      EmiratesId: f.emiratesId,
      EmiratesIdExpiryDate: f.emiratesIdExpiry,
      MobileNumber: f.mobile,
      Email: f.email,
      ResidentialAddress: { AddressType: 'Residential', AddressLine: f.addressLine, Country: 'AE' },
    },
  };
}

function makeParty({ _accountId, partySuffix, personaId, type, role, category, claims }) {
  const slug = personaId.replace(/_/g, '-');
  return {
    _accountId,
    PartyId: `${slug}-party-${partySuffix}`,
    PartyType: type,
    PartyCategory: category ?? 'Retail',
    AccountRole: role,
    VerifiedClaims: [claims],
  };
}
