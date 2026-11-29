// Money is always integer cents. Helpers here keep it that way.

export function assertCents(n: number): number {
  if (!Number.isInteger(n)) throw new Error(`Money must be integer cents, got ${n}`);
  return n;
}

function roundHalfAway(v: number): number {
  return v < 0 ? -Math.round(-v) : Math.round(v);
}

/** Apply a rate in basis points and round half away from zero to whole cents. */
export function applyBps(cents: number, bps: number): number {
  return roundHalfAway((cents * bps) / 10_000);
}

export function mulRound(cents: number, factor: number): number {
  return roundHalfAway(cents * factor);
}

export function fmt(cents: number, opts: { sign?: boolean; noCents?: boolean } = {}): string {
  const neg = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100);
  const c = abs % 100;
  const d = dollars.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const body = opts.noCents ? `$${d}` : `$${d}.${c.toString().padStart(2, '0')}`;
  if (neg) return `-${body}`;
  return opts.sign && cents > 0 ? `+${body}` : body;
}

export function pct(num: number, den: number, digits = 1): string {
  if (!den) return '0%';
  return `${((num / den) * 100).toFixed(digits)}%`;
}

/** Monthly payment for an amortizing loan, rounded to cents. */
export function loanPayment(principal: number, aprBps: number, months: number): number {
  if (months <= 0) return principal;
  const r = aprBps / 10_000 / 12;
  if (r === 0) return Math.ceil(principal / months);
  return Math.round((principal * r) / (1 - Math.pow(1 + r, -months)));
}

export interface AmortRow { month: number; payment: number; interest: number; principal: number; balance: number }

/** Interest for one month on a balance, rounded to cents. */
export function monthInterest(balance: number, aprBps: number): number {
  return Math.round((balance * aprBps) / 10_000 / 12);
}

export function amortization(principal: number, aprBps: number, months: number): AmortRow[] {
  const pay = loanPayment(principal, aprBps, months);
  const rows: AmortRow[] = [];
  let bal = principal;
  for (let m = 1; m <= months && bal > 0; m++) {
    const interest = monthInterest(bal, aprBps);
    let payment = pay;
    if (m === months || payment - interest > bal) payment = bal + interest;
    const princ = payment - interest;
    bal -= princ;
    rows.push({ month: m, payment, interest, principal: princ, balance: bal });
  }
  return rows;
}

/** Split a total into n integer parts that add back to the total exactly. */
export function splitEven(total: number, n: number): number[] {
  if (n <= 0) return [];
  const base = Math.trunc(total / n);
  let rem = total - base * n;
  const out = new Array(n).fill(base);
  for (let i = 0; rem !== 0; i++) {
    const step = rem > 0 ? 1 : -1;
    out[i % n] += step;
    rem -= step;
  }
  return out;
}
