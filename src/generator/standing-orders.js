// /accounts/{AccountId}/standing-orders generation.
// Standing orders are persona.fixed_commitments[kind=standing_order] surfaced
// at the resource level. v2.1 AEReadStandingOrder requires StandingOrderId,
// Frequency, FirstPaymentDateTime, StandingOrderStatusCode, FirstPaymentAmount,
// NextPaymentAmount, LastPaymentAmount, FinalPaymentAmount, CreditorAgent,
// CreditorAccount.

import { rngInt } from '../prng.js';
import { drawIban, drawCounterpartyBank } from './identity.js';
import { pickFootprintBankForPurpose } from './multi-lfi.js';
import { collectionsFor } from './direct-debits.js';
import { loanPurposeFor } from './loans.js';

// Listed only where the ledger pays it; first and last payments come from
// the ledger. rng draws are kept either way.
export function generateStandingOrders({ persona, accounts, rng, pools, now, transactions }) {
  const out = [];
  const currentAccounts = accounts.filter((a) => a._meta.kind === 'CurrentAccount');
  // If any commitment declares at_slot, each routes to its slot's account.
  const hasAtSlotCommitments = (persona.fixed_commitments ?? []).some((c) => c.at_slot != null);
  for (const acc of currentAccounts) {
    const accSlot = acc._meta?.slotKey ?? null;
    const sos = (persona.fixed_commitments ?? []).filter((c) => {
      if (c.kind !== 'standing_order') return false;
      if (hasAtSlotCommitments) return c.at_slot === accSlot;
      return true;
    });
    let n = 0;
    for (const c of sos) {
      const day = parseScheduleDay(c.schedule);
      if (day == null) continue;
      const amount = c.amount_aed ?? rngInt(rng, c.amount_aed_band[0], c.amount_aed_band[1] + 1);
      // D-14: a purpose tied to a footprint role pays a bank from that slot.
      const counterpartyBank =
        pickFootprintBankForPurpose(persona, c.purpose, pools.counterpartyBanks) ??
        drawCounterpartyBank(rng, pools.counterpartyBanks);
      const loan = accounts.find((a) => loanPurposeFor(persona, a) === c.purpose);
      const drawnIban = drawIban(rng, pools.ibans, counterpartyBank);
      const creditorIban =
        loan?.AccountIdentifiers?.find((x) => x.SchemeName === 'IBAN')?.Identification ?? drawnIban;
      const paid = collectionsFor(transactions, acc.AccountId, c.purpose);
      if (!paid.length) continue;
      const nextPayment = nextOccurrence(now, day);
      out.push({
        _accountId: acc.AccountId,
        StandingOrderId: `${acc.AccountId}-so-${String(++n).padStart(2, '0')}`,
        // AEStandingOrder spec field is `CreditorReference` (not `Reference`).
        CreditorReference: c.purpose,
        // The purpose-as-name lives at the AEStandingOrder.AccountHolderName
        // level (allowed by spec); AECashAccount5_0 (which CreditorAccount
        // uses on this resource) is locked to {SchemeName, Identification}
        // and disallows Name.
        AccountHolderName: prettyPurpose(c.purpose),
        Frequency: `IntervalMonthDay:1:${day}`,
        FirstPaymentDateTime: paid[0].BookingDateTime,
        NextPaymentDateTime: isoOf(nextPayment),
        StandingOrderStatusCode: 'Active',
        FirstPaymentAmount: { ...paid[0].Amount },
        NextPaymentAmount: amountObj(amount, acc.Currency),
        LastPaymentAmount: { ...paid.at(-1).Amount },
        FinalPaymentAmount: amountObj(amount, acc.Currency),
        // AEStandingOrder.CreditorAgent uses
        // AEBranchAndFinancialInstitutionIdentification5_1, which is locked
        // to { SchemeName, Identification } with additionalProperties: false
        // — so the bank Name cannot be surfaced here. The synthetic per-bank
        // BIC stem from the pool gives bank-distinctive Identification.
        CreditorAgent: {
          SchemeName: 'BICFI',
          Identification: loan
            ? loan.Servicer.Identification
            : (counterpartyBank.bic ?? creditorIban.slice(0, 8)),
        },
        CreditorAccount: [{ SchemeName: 'IBAN', Identification: creditorIban }],
      });
    }
  }
  return out;
}

function amountObj(amount, currency) {
  return { Amount: amount.toFixed(2), Currency: currency };
}
function parseScheduleDay(schedule) {
  const m = /^monthly_(\d{1,2})$/.exec(schedule);
  return m ? parseInt(m[1], 10) : null;
}
function nextOccurrence(now, day) {
  const d = new Date(now.getTime());
  d.setUTCDate(Math.min(day, 28));
  d.setUTCHours(11, 0, 0, 0);
  if (d <= now) d.setUTCMonth(d.getUTCMonth() + 1);
  return d;
}
function isoOf(date) {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}
function prettyPurpose(p) {
  return p.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
