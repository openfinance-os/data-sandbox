// Old-core-banking realism helpers — emit transactions that look like what
// a Finacle / T24 / FlexCube / Equation core would actually serve via the

import { rngInt, rngPick } from '../prng.js';

/** Bank-shape narrative — uppercase, slash-separated channel prefix + payload, truncated to a typical 80-char display window. */
export function bankishNarrative(prefix, parts, maxLen = 80) {
  // Phase R2 — the normaliser keeps `*` (aggregator-prefix marker
  // like `TST*` / `PYPL*` / `STRP*`) and `/` (parent-group separator
  const cleaned = parts
    .filter(Boolean)
    .map((p) =>
      String(p)
        .toUpperCase()
        .replace(/[^A-Z0-9 */.]+/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean);
  let out = `${prefix}/${cleaned.join('/')}`;
  if (out.length > maxLen) out = out.slice(0, maxLen);
  return out;
}

/** Push a weekend booking date (Sat/Sun in modern UAE) forward to the next working day with high probability. */
export function weekdayBias(date, rng, weekendShiftProbability = 0.7) {
  const d = new Date(date.getTime());
  const dow = d.getUTCDay(); // 0 Sun, 6 Sat
  if ((dow === 6 || dow === 0) && rng() < weekendShiftProbability) {
    while (d.getUTCDay() === 6 || d.getUTCDay() === 0) {
      d.setUTCDate(d.getUTCDate() + 1);
    }
  }
  return d;
}

// Realistic batch-posting times — most cores process in clusters at
// scheduled batch windows rather than continuously.
const POSTING_SLOTS = [
  { h: 0, m: 30 }, // overnight batch
  { h: 4, m: 15 }, // early-morning settlement
  { h: 8, m: 30 }, // morning posting
  { h: 11, m: 0 }, // mid-day (existing default)
  { h: 13, m: 45 }, // afternoon
  { h: 18, m: 0 }, // EOD batch
  { h: 23, m: 50 }, // late-night cut-off
];
export function pickPostingTime(rng) {
  return rngPick(rng, POSTING_SLOTS);
}
export function withPostingTime(date, slot) {
  const d = new Date(date.getTime());
  d.setUTCHours(slot.h, slot.m, 0, 0);
  return d;
}

/** Add realistic fils noise to a POS amount — most real card transactions carry a fractional component (AED 199.50, AED 87.99) rather than round AED. */
export function fractionalAmount(rng, baseInt) {
  const fils = rngInt(rng, 0, 100);
  // 60% of POS transactions carry .x0 / .x5 / .x9 (typical retail pricing);
  // the rest are random fils.
  if (rng() < 0.6) {
    const tail = rngPick(rng, [0, 25, 50, 75, 90, 95, 99]);
    return Number((baseInt + tail / 100).toFixed(2));
  }
  return Number((baseInt + fils / 100).toFixed(2));
}

/** Value-date drift relative to booking date — typical real-world offsets by transaction type. */
export function valueDateOffset(transactionType, rng) {
  switch (transactionType) {
    case 'POS':
    case 'ECommerce':
    case 'ATM':
    case 'Teller':
      return 0;
    case 'BillPayments':
      return rng() < 0.3 ? 1 : 0;
    case 'LocalBankTransfer':
    case 'SameBankTransfer':
      return rng() < 0.5 ? 1 : 0;
    case 'InternationalTransfer':
      return rngPick(rng, [1, 2, 2, 3]);
    default:
      return 0;
  }
}

/** Reference-number formats — real cores use channel-specific patterns and are far less uniform than placeholders. */
export function referenceNumber(rng, transactionType, date, hint = '') {
  const yyyymm = `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
  const yyyymmdd = `${yyyymm}${String(date.getUTCDate()).padStart(2, '0')}`;
  switch (transactionType) {
    case 'POS':
    case 'ECommerce': {
      const len = rngPick(rng, [6, 7, 8, 9]);
      const code = String(rngInt(rng, 0, 10 ** len)).padStart(len, '0');
      return rng() < 0.3 ? `AUTH${code}` : code;
    }
    case 'ATM': {
      const term = String(rngInt(rng, 1000, 9999));
      const seq = String(rngInt(rng, 100000, 999999));
      return `ATM${term}${seq}`;
    }
    case 'BillPayments': {
      const biller = (hint || 'BILR')
        .toUpperCase()
        .replace(/[^A-Z]+/g, '')
        .slice(0, 4)
        .padEnd(4, 'X');
      return `${biller}${yyyymm}${String(rngInt(rng, 0, 10000)).padStart(4, '0')}`;
    }
    case 'Teller': {
      const branch = String(rngInt(rng, 100, 999));
      return `BRN${branch}${yyyymmdd}${String(rngInt(rng, 0, 10000)).padStart(4, '0')}`;
    }
    case 'InternationalTransfer': {
      const chars = 'ABCDEFGHJKLMNPRSTUVWXYZ0123456789';
      let s = '';
      for (let i = 0; i < 16; i++) s += chars[Math.floor(rng() * chars.length)];
      return `INW${s}`;
    }
    case 'LocalBankTransfer':
    case 'SameBankTransfer': {
      const seq = String(rngInt(rng, 0, 1e10)).padStart(10, '0');
      return `IPP${seq}`;
    }
    default: {
      const seq = String(rngInt(rng, 100000, 999999));
      return `REF${seq}`;
    }
  }
}

// ─── Phase R2 — narrative-dirtying grammar ──────────────────────────────
//

// Payment-rail aggregator prefixes. `TST*` / `SQ *` / `PYPL*` / `STRP*`
// / `APL*` / `GPAY*` are global; `NOON*` / `CRT*` are UAE-locally common.
const POS_AGGREGATORS = ['TST*', 'SQ *', 'PYPL*', 'STRP*', 'APL*', 'GPAY*', 'NOON*', 'CRT*'];
const ECM_AGGREGATORS = ['STRP*', 'PYPL*', 'APL*', 'GPAY*', 'NOON*'];
// Emirate codes — population-weighted. DXB / AUH dominate. Codified
// here so the generator doesn't keep open-coding 'DXB' as a constant.
const EMIRATES = [
  'DXB',
  'DXB',
  'DXB',
  'DXB',
  'AUH',
  'AUH',
  'AUH',
  'SHJ',
  'SHJ',
  'AJM',
  'RAK',
  'UAQ',
  'FUJ',
];

/** Pick a payment-rail aggregator prefix. */
export function aggregatorPrefix(rng, channel = 'pos', prob = 0.25) {
  if (rng() >= prob) return '';
  const deck = channel === 'ecommerce' ? ECM_AGGREGATORS : POS_AGGREGATORS;
  return rngPick(rng, deck);
}

/** Append a 4-7 digit terminal / merchant ID. */
export function terminalSuffix(rng, prob = 0.5) {
  if (rng() >= prob) return '';
  const len = rngInt(rng, 4, 8);
  return String(rngInt(rng, 0, 10 ** len)).padStart(len, '0');
}

/** Population-weighted emirate code (DXB/AUH/SHJ/AJM/RAK/UAQ/FUJ). */
export function emirateCode(rng) {
  return rngPick(rng, EMIRATES);
}

/** DBA-drift display variant. */
export function dbaDrift(merchant, rng, fallback, prob = 0.3) {
  // Prob-gate draw runs unconditionally so the rng-consumption count
  // doesn't depend on whether the merchant happens to declare
  if (rng() >= prob) return fallback;
  const variants = Array.isArray(merchant?.display_variants) ? merchant.display_variants : [];
  if (variants.length === 0) return fallback;
  return String(rngPick(rng, variants))
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Family-group acronym prefix — UAE-specific realism per the R2 plan. */
export function parentGroupPrefix(merchant, registry, rng, prob = 0.25) {
  if (rng() >= prob) return '';
  const groupId = merchant?.parent_group;
  if (!groupId || !registry) return '';
  const acronym = registry[groupId]?.acronym;
  return acronym ? `${acronym}/` : '';
}

/** FX-clutter suffix for cross-currency transactions. */
const FX_COUNTRIES = {
  USD: 'US',
  EUR: 'DE',
  GBP: 'LDN',
  INR: 'IN',
  PKR: 'PK',
  PHP: 'PH',
  SAR: 'SA',
};
export function fxClutter(currency, foreignAmount, rng, prob = 0.7) {
  if (rng() >= prob) return '';
  const amt = Number.isFinite(foreignAmount) ? foreignAmount.toFixed(2) : '';
  const country = FX_COUNTRIES[currency] ?? '';
  return [currency, amt, country].filter(Boolean).join(' ');
}

/** Arabic-Latin transliterated descriptor — low-probability shape that some UAE acquirers emit for local merchants. */
export function arabicDescriptor(merchant, rng, prob = 0.1) {
  // Prob-gate runs unconditionally — see dbaDrift's note for the
  // pool-stability reasoning.
  if (rng() >= prob) return '';
  const variants = Array.isArray(merchant?.display_variants_ar) ? merchant.display_variants_ar : [];
  if (variants.length === 0) return '';
  return String(rngPick(rng, variants))
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Compose a Phase R2 dirty POS / ECommerce narrative. */
export function buildDirtyPosNarrative({ rng, channel, prefix, merchant, registry, fx }) {
  const canonical = String(merchant?.name ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Both helpers are invoked unconditionally so each consumes its
  // prob-gate rng draw regardless of which one's output wins the
  const ar = arabicDescriptor(merchant, rng);
  const drifted = dbaDrift(merchant, rng, canonical);
  const merchantToken = ar || drifted;
  const group = parentGroupPrefix(merchant, registry, rng);
  const agg = aggregatorPrefix(rng, channel);
  const terminal = terminalSuffix(rng);
  const emirate = emirateCode(rng);
  const fxTail = fx ? fxClutter(fx.currency, fx.amount, rng) : '';

  const head = `${group}${agg}${merchantToken}`;
  const parts = [head, emirate];
  if (terminal) parts.splice(1, 0, terminal);
  if (fxTail) parts.push(fxTail);
  return bankishNarrative(prefix, parts);
}

/** Decide whether a transaction at this date is recent enough to render as Pending (auth-hold not yet settled). */
export function pendingForRecent(transactionDate, now, rng) {
  const ageMs = now.getTime() - transactionDate.getTime();
  const days = ageMs / (24 * 60 * 60 * 1000);
  if (days < 0) return false; // future-dated → not pending
  if (days < 1) return rng() < 0.7; // most recent are pending
  if (days < 2) return rng() < 0.3; // some still pending
  return false;
}
