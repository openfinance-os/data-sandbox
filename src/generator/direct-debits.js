// /accounts/{AccountId}/direct-debits generation.
// AEReadDirectDebit requires DirectDebitId, MandateIdentification,
// DirectDebitStatusCode, Name, Frequency, PreviousPaymentAmount.

import { rngInt } from '../prng.js';

// Ledger collections for one commitment on one account, oldest first.
export function collectionsFor(transactions, accountId, purpose) {
  return (transactions ?? [])
    .filter((t) => t._accountId === accountId && t._commitment === purpose && t.Status === 'Booked')
    .sort((a, b) =>
      a.BookingDateTime < b.BookingDateTime ? -1 : a.BookingDateTime > b.BookingDateTime ? 1 : 0,
    );
}

// A mandate is listed only where the ledger collects it, and its previous
// payment is the latest booked collection. rng draws are kept either way.
export function generateDirectDebits({ persona, accounts, rng, transactions }) {
  const out = [];
  const currentAccounts = accounts.filter((a) => a._meta.kind === 'CurrentAccount');
  const hasAtSlotCommitments = (persona.fixed_commitments ?? []).some((c) => c.at_slot != null);
  for (const acc of currentAccounts) {
    const accSlot = acc._meta?.slotKey ?? null;
    const dds = (persona.fixed_commitments ?? []).filter((c) => {
      if (c.kind !== 'direct_debit') return false;
      if (hasAtSlotCommitments) return c.at_slot === accSlot;
      return true;
    });
    let n = 0;
    for (const c of dds) {
      if (c.amount_aed == null) rngInt(rng, c.amount_aed_band[0], c.amount_aed_band[1] + 1);
      const mandate = `MAND-${rngInt(rng, 100000, 999999)}`;
      const last = collectionsFor(transactions, acc.AccountId, c.purpose).at(-1);
      if (!last) continue;
      out.push({
        _accountId: acc.AccountId,
        DirectDebitId: `${acc.AccountId}-dd-${String(++n).padStart(2, '0')}`,
        MandateIdentification: mandate,
        DirectDebitStatusCode: 'Active',
        Name: prettyPurpose(c.purpose),
        Frequency: 'Monthly',
        PreviousPaymentDateTime: last.BookingDateTime,
        PreviousPaymentAmount: { ...last.Amount },
      });
    }
  }
  return out;
}

function prettyPurpose(p) {
  return p.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
