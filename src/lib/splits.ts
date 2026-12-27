/**
 * Pure split and balance calculation logic.
 * All monetary amounts are integers in minor units (paise for INR).
 */

export type SplitType = 'equal' | 'exact' | 'percent' | 'shares';

export interface SplitAllocation {
  user_id: string;
  owed_cents: number;
}

export interface NetBalance {
  user_id: string;
  net_cents: number;
}

export interface SimplifiedPayment {
  from_user: string;
  to_user: string;
  amount_cents: number;
}

/**
 * Allocates `totalCents` proportionally to non-negative integer weights using
 * the largest-remainder (Hamilton) method so the sum equals `totalCents` exactly.
 * Ties in remainder are broken deterministically by ascending `user_id`.
 */
function allocateLargestRemainder(
  totalCents: number,
  entries: Array<{ user_id: string; weight: number }>,
): SplitAllocation[] {
  if (!Number.isInteger(totalCents) || totalCents < 0) {
    throw new Error('Total amount must be a non-negative integer.');
  }
  if (entries.length === 0) {
    throw new Error('At least one participant is required.');
  }

  const sorted = [...entries].sort((a, b) => a.user_id.localeCompare(b.user_id));
  const totalWeight = sorted.reduce((acc, e) => acc + e.weight, 0);
  if (totalWeight <= 0) {
    throw new Error('Total weight must be greater than zero.');
  }

  const rows = sorted.map((entry, idx) => {
    const numerator = BigInt(totalCents) * BigInt(entry.weight);
    const denom = BigInt(totalWeight);
    const floorShare = Number(numerator / denom);
    const remainder = numerator % denom;
    return { user_id: entry.user_id, owed_cents: floorShare, remainder, idx };
  });

  const allocated = rows.reduce((sum, r) => sum + r.owed_cents, 0);
  let left = totalCents - allocated;

  // Give +1 paisa to entries with the largest remainder; ties broken by user_id ascending (already sorted)
  const order = [...rows].sort((a, b) => {
    if (b.remainder > a.remainder) return 1;
    if (b.remainder < a.remainder) return -1;
    return a.idx - b.idx;
  });

  for (let i = 0; i < left; i++) {
    order[i].owed_cents += 1;
  }

  return rows.map(({ user_id, owed_cents }) => ({ user_id, owed_cents }));
}

/**
 * Equal split: base = floor(amount / n), remainder given 1 extra paisa
 * to the first `remainder` participants sorted by user_id ascending.
 */
export function splitEqual(totalCents: number, userIds: string[]): SplitAllocation[] {
  if (!Number.isInteger(totalCents) || totalCents < 0) {
    throw new Error('Amount must be a non-negative integer.');
  }
  const uniqueIds = Array.from(new Set(userIds)).sort((a, b) => a.localeCompare(b));
  if (uniqueIds.length === 0) {
    throw new Error('At least one participant is required.');
  }

  const n = uniqueIds.length;
  const base = Math.floor(totalCents / n);
  const remainder = totalCents - base * n;

  return uniqueIds.map((user_id, i) => ({
    user_id,
    owed_cents: base + (i < remainder ? 1 : 0),
  }));
}

/**
 * Exact split: validates non-negative integers that sum exactly to `totalCents`.
 */
export function splitExact(
  totalCents: number,
  amounts: Array<{ user_id: string; owed_cents: number }>,
): SplitAllocation[] {
  if (!Number.isInteger(totalCents) || totalCents < 0) {
    throw new Error('Amount must be a non-negative integer.');
  }
  if (amounts.length === 0) {
    throw new Error('At least one participant is required.');
  }

  let sum = 0;
  for (const item of amounts) {
    if (!Number.isInteger(item.owed_cents) || item.owed_cents < 0) {
      throw new Error('Each exact amount must be a non-negative integer.');
    }
    sum += item.owed_cents;
  }

  if (sum !== totalCents) {
    throw new Error(`Exact splits sum to ${sum}, expected ${totalCents}.`);
  }

  return [...amounts]
    .sort((a, b) => a.user_id.localeCompare(b.user_id))
    .map(({ user_id, owed_cents }) => ({ user_id, owed_cents }));
}

/**
 * Percent split: percentages may have up to 2 decimal places and must sum to 100.
 * Internally converts each percentage to basis points (percent * 100, exact integer)
 * and allocates using the largest-remainder method.
 */
export function splitPercent(
  totalCents: number,
  percentages: Array<{ user_id: string; percent: number }>,
): SplitAllocation[] {
  if (percentages.length === 0) {
    throw new Error('At least one participant is required.');
  }

  const weights = percentages.map((p) => {
    if (!Number.isFinite(p.percent) || p.percent < 0) {
      throw new Error('Percentages must be non-negative numbers.');
    }
    const bps = Math.round(p.percent * 100);
    if (Math.abs(bps - p.percent * 100) > 1e-6) {
      throw new Error('Percentages support at most 2 decimal places.');
    }
    return { user_id: p.user_id, weight: bps };
  });

  const totalBps = weights.reduce((acc, w) => acc + w.weight, 0);
  if (totalBps !== 10000) {
    throw new Error(`Percentages must sum to 100% (got ${(totalBps / 100).toFixed(2)}%).`);
  }

  return allocateLargestRemainder(totalCents, weights);
}

/**
 * Shares split: positive integer weights allocated proportionally
 * with the largest-remainder method.
 */
export function splitShares(
  totalCents: number,
  shares: Array<{ user_id: string; shares: number }>,
): SplitAllocation[] {
  if (shares.length === 0) {
    throw new Error('At least one participant is required.');
  }

  const weights = shares.map((s) => {
    if (!Number.isInteger(s.shares) || s.shares <= 0) {
      throw new Error('Shares must be positive integers.');
    }
    return { user_id: s.user_id, weight: s.shares };
  });

  return allocateLargestRemainder(totalCents, weights);
}

/**
 * Greedy debt simplification:
 * Splits non-zero net balances into creditors (net > 0) and debtors (net < 0),
 * repeatedly matching the largest debtor with the largest creditor.
 * Output transfers settle all balances to zero.
 */
export function simplifyDebts(balances: NetBalance[]): SimplifiedPayment[] {
  const creditors: Array<{ user_id: string; amount: number }> = [];
  const debtors: Array<{ user_id: string; amount: number }> = [];

  for (const b of balances) {
    const net = Math.trunc(b.net_cents);
    if (net > 0) {
      creditors.push({ user_id: b.user_id, amount: net });
    } else if (net < 0) {
      debtors.push({ user_id: b.user_id, amount: -net });
    }
  }

  const payments: SimplifiedPayment[] = [];

  const sortDesc = (
    a: { user_id: string; amount: number },
    b: { user_id: string; amount: number },
  ) => (b.amount !== a.amount ? b.amount - a.amount : a.user_id.localeCompare(b.user_id));

  while (creditors.length > 0 && debtors.length > 0) {
    creditors.sort(sortDesc);
    debtors.sort(sortDesc);

    const creditor = creditors[0];
    const debtor = debtors[0];
    const transfer = Math.min(creditor.amount, debtor.amount);

    if (transfer > 0) {
      payments.push({
        from_user: debtor.user_id,
        to_user: creditor.user_id,
        amount_cents: transfer,
      });
    }

    creditor.amount -= transfer;
    debtor.amount -= transfer;

    if (creditor.amount === 0) creditors.shift();
    if (debtor.amount === 0) debtors.shift();
  }

  return payments;
}

/**
 * Helper to compute net balances in memory (mirrors Postgres `group_balances`).
 * net = paid - owed + settlements_sent - settlements_received
 */
export function computeBalances(
  memberIds: string[],
  expenses: Array<{ paid_by: string; amount_cents: number; splits: SplitAllocation[] }>,
  settlements: Array<{ from_user: string; to_user: string; amount_cents: number }> = [],
): NetBalance[] {
  const map = new Map<string, number>();
  for (const id of memberIds) {
    map.set(id, 0);
  }

  for (const exp of expenses) {
    map.set(exp.paid_by, (map.get(exp.paid_by) ?? 0) + exp.amount_cents);
    for (const s of exp.splits) {
      map.set(s.user_id, (map.get(s.user_id) ?? 0) - s.owed_cents);
    }
  }

  for (const st of settlements) {
    map.set(st.from_user, (map.get(st.from_user) ?? 0) + st.amount_cents);
    map.set(st.to_user, (map.get(st.to_user) ?? 0) - st.amount_cents);
  }

  return Array.from(map.entries())
    .map(([user_id, net_cents]) => ({ user_id, net_cents }))
    .sort((a, b) => a.user_id.localeCompare(b.user_id));
}
