// Loan and mortgage accounts carry an outstanding (debit) balance, and each
// repayment the current account pays is credited to the loan on the same day.
// Savings accounts earn a monthly interest credit. Runs after ./budget.js and
// before balances, statements and enrichment.

import { attachBankTransactionCode } from './banking/transaction-codes.js';
import { bankishNarrative } from './realism.js';
import { formatMinor, minorUnits } from '../core/ledger.js';

const TERM_MONTHS = { Mortgage: 300, Finance: 60 };
const PURPOSE = { Mortgage: /mortgage/, Finance: /loan|finance/ };

const ibanOf = (a) => a.AccountIdentifiers?.find((i) => i.SchemeName === 'IBAN')?.Identification;

/** The repayment commitment purpose that funds a loan account, if any. */
export function loanPurposeFor(persona, account) {
  const kind = account._meta.kind;
  if (!PURPOSE[kind]) return null;
  const slot = account._meta.slotKey;
  const c = (persona.fixed_commitments ?? []).find(
    (x) =>
      PURPOSE[kind].test(x.purpose) &&
      !(kind === 'Finance' && /mortgage/.test(x.purpose)) &&
      (x.at_slot == null || slot == null || x.at_slot === slot),
  );
  return c?.purpose ?? null;
}

export function applyLoans({ persona, accounts, transactions, now }) {
  const out = [...transactions];
  for (const loan of accounts) {
    if (loan._meta.kind === 'Savings') {
      out.push(...savingsInterest(loan, now));
      continue;
    }
    const term = TERM_MONTHS[loan._meta.kind];
    if (!term) continue;
    const purpose = loanPurposeFor(persona, loan);
    const paid = purpose
      ? transactions.filter(
          (t) =>
            t._commitment === purpose &&
            t.Status === 'Booked' &&
            t.CreditDebitIndicator === 'Debit' &&
            t.BookingDateTime >= loan.OpeningDate,
        )
      : [];
    const from = accounts.find((a) => a.AccountId === paid[0]?._accountId);
    let n = 0;
    let repaid = 0;
    for (const t of paid) {
      repaid += minorUnits(t.Amount.Amount, loan.Currency);
      out.push(
        attachBankTransactionCode({
          _accountId: loan.AccountId,
          TransactionId: `${loan.AccountId}-tx-${t.BookingDateTime.slice(0, 10)}-L${String(++n).padStart(4, '0')}`,
          TransactionReference: t.TransactionReference,
          CreditDebitIndicator: 'Credit',
          Status: 'Booked',
          BookingDateTime: t.BookingDateTime,
          TransactionDateTime: t.BookingDateTime,
          ValueDateTime: t.ValueDateTime ?? t.BookingDateTime,
          TransactionInformation: bankishNarrative('RPY', [
            'FROM',
            String(ibanOf(from) ?? '').slice(-4),
          ]),
          Amount: { ...t.Amount },
          TransactionType: 'SameBankTransfer',
          SubTransactionType: 'Repayments',
          DebtorAccount: {
            SchemeName: 'IBAN',
            Identification: ibanOf(from),
            Name: from?.AccountHolderName,
          },
        }),
      );
    }
    // Outstanding at `now` = monthly repayment x months left on the term
    // (principal only). Without a repayment in the ledger, the drawn opening
    // figure stands in for one month.
    const monthly = paid.length
      ? minorUnits(paid.at(-1).Amount.Amount, loan.Currency)
      : minorUnits(loan._meta.openingBalance, loan.Currency);
    const elapsed = Math.round((new Date(now) - new Date(loan.OpeningDate)) / 2629800000);
    const outstanding = monthly * Math.max(term - elapsed, 6);
    loan._meta.openingBalance = Number(formatMinor(-(outstanding + repaid), loan.Currency));
  }
  return out;
}

// 3% a year, credited on the last day of each month the account was open,
// compounding on the opening balance. Booked at 23:00 UTC.
function savingsInterest(account, now) {
  const out = [];
  let balance = minorUnits(account._meta.openingBalance, account.Currency);
  const opened = new Date(account.OpeningDate);
  const end = new Date(now);
  const d = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 24, 1));
  for (let n = 1; ; n++) {
    d.setUTCMonth(d.getUTCMonth() + 1, 0);
    d.setUTCHours(23, 0, 0, 0);
    if (d >= end) break;
    const at = d.toISOString().replace(/\.\d{3}Z$/, 'Z');
    const interest = Math.round(balance * 0.0025);
    if (d > opened && interest > 0) {
      balance += interest;
      out.push(
        attachBankTransactionCode({
          _accountId: account.AccountId,
          TransactionId: `${account.AccountId}-tx-${at.slice(0, 10)}-I${String(n).padStart(4, '0')}`,
          CreditDebitIndicator: 'Credit',
          Status: 'Booked',
          BookingDateTime: at,
          TransactionDateTime: at,
          ValueDateTime: at,
          TransactionInformation: 'INTEREST CREDIT',
          Amount: { Amount: formatMinor(interest, account.Currency), Currency: account.Currency },
          TransactionType: 'Other',
          SubTransactionType: 'Interest',
        }),
      );
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}
