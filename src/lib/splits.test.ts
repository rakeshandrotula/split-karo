import { describe, expect, it } from 'vitest';
import {
  computeBalances,
  simplifyDebts,
  splitEqual,
  splitExact,
  splitPercent,
  splitShares,
} from './splits';
import { parseMoneyToCents, formatMoney } from './money';

describe('splitEqual', () => {
  it('splits ₹100 (10000 paise) equally among 3 users as 3334/3333/3333 deterministically', () => {
    const result = splitEqual(10000, ['u3', 'u1', 'u2']);
    expect(result).toEqual([
      { user_id: 'u1', owed_cents: 3334 },
      { user_id: 'u2', owed_cents: 3333 },
      { user_id: 'u3', owed_cents: 3333 },
    ]);
    expect(result.reduce((s, r) => s + r.owed_cents, 0)).toBe(10000);
  });

  it('handles ₹0.01 (1 paisa) split among 3 users', () => {
    const result = splitEqual(1, ['u2', 'u1', 'u3']);
    expect(result).toEqual([
      { user_id: 'u1', owed_cents: 1 },
      { user_id: 'u2', owed_cents: 0 },
      { user_id: 'u3', owed_cents: 0 },
    ]);
  });

  it('handles a single participant', () => {
    expect(splitEqual(5000, ['solo'])).toEqual([{ user_id: 'solo', owed_cents: 5000 }]);
  });

  it('deduplicates participant ids', () => {
    const result = splitEqual(100, ['u1', 'u1', 'u2']);
    expect(result).toEqual([
      { user_id: 'u1', owed_cents: 50 },
      { user_id: 'u2', owed_cents: 50 },
    ]);
  });

  it('throws on empty participants', () => {
    expect(() => splitEqual(100, [])).toThrow();
  });
});

describe('splitExact', () => {
  it('accepts exact amounts summing to total', () => {
    const result = splitExact(1000, [
      { user_id: 'b', owed_cents: 700 },
      { user_id: 'a', owed_cents: 300 },
    ]);
    expect(result).toEqual([
      { user_id: 'a', owed_cents: 300 },
      { user_id: 'b', owed_cents: 700 },
    ]);
  });

  it('rejects when sum does not match total', () => {
    expect(() =>
      splitExact(1000, [
        { user_id: 'a', owed_cents: 400 },
        { user_id: 'b', owed_cents: 599 },
      ]),
    ).toThrow();
  });
});

describe('splitPercent', () => {
  it('splits using largest remainder with 2-decimal percentages', () => {
    const result = splitPercent(10000, [
      { user_id: 'a', percent: 33.33 },
      { user_id: 'b', percent: 33.33 },
      { user_id: 'c', percent: 33.34 },
    ]);
    expect(result.reduce((s, r) => s + r.owed_cents, 0)).toBe(10000);
    expect(result).toEqual([
      { user_id: 'a', owed_cents: 3333 },
      { user_id: 'b', owed_cents: 3333 },
      { user_id: 'c', owed_cents: 3334 },
    ]);
  });

  it('handles ₹0.01 edge case with 50/50', () => {
    const result = splitPercent(1, [
      { user_id: 'b', percent: 50 },
      { user_id: 'a', percent: 50 },
    ]);
    expect(result).toEqual([
      { user_id: 'a', owed_cents: 1 },
      { user_id: 'b', owed_cents: 0 },
    ]);
  });

  it('rejects percentages not summing to 100', () => {
    expect(() =>
      splitPercent(1000, [
        { user_id: 'a', percent: 60 },
        { user_id: 'b', percent: 30 },
      ]),
    ).toThrow();
  });
});

describe('splitShares', () => {
  it('allocates proportionally with largest remainder', () => {
    const result = splitShares(10000, [
      { user_id: 'a', shares: 1 },
      { user_id: 'b', shares: 1 },
      { user_id: 'c', shares: 1 },
    ]);
    expect(result).toEqual([
      { user_id: 'a', owed_cents: 3334 },
      { user_id: 'b', owed_cents: 3333 },
      { user_id: 'c', owed_cents: 3333 },
    ]);
  });

  it('handles weighted shares (2:1)', () => {
    const result = splitShares(1000, [
      { user_id: 'a', shares: 2 },
      { user_id: 'b', shares: 1 },
    ]);
    expect(result).toEqual([
      { user_id: 'a', owed_cents: 667 },
      { user_id: 'b', owed_cents: 333 },
    ]);
    expect(result.reduce((s, r) => s + r.owed_cents, 0)).toBe(1000);
  });

  it('rejects non-positive shares', () => {
    expect(() =>
      splitShares(1000, [
        { user_id: 'a', shares: 0 },
        { user_id: 'b', shares: 1 },
      ]),
    ).toThrow();
  });
});

describe('computeBalances & simplifyDebts', () => {
  it('handles payer not in the split', () => {
    const balances = computeBalances(
      ['payer', 'u1', 'u2'],
      [
        {
          paid_by: 'payer',
          amount_cents: 10000,
          splits: splitEqual(10000, ['u1', 'u2']),
        },
      ],
    );
    expect(balances).toEqual([
      { user_id: 'payer', net_cents: 10000 },
      { user_id: 'u1', net_cents: -5000 },
      { user_id: 'u2', net_cents: -5000 },
    ]);

    const simplified = simplifyDebts(balances);
    expect(simplified).toEqual([
      { from_user: 'u1', to_user: 'payer', amount_cents: 5000 },
      { from_user: 'u2', to_user: 'payer', amount_cents: 5000 },
    ]);
  });

  it('returns balances to zero after applying all simplified settlements', () => {
    const members = ['a', 'b', 'c', 'd'];
    const expenses = [
      { paid_by: 'a', amount_cents: 10000, splits: splitEqual(10000, ['a', 'b', 'c']) },
      { paid_by: 'b', amount_cents: 4500, splits: splitEqual(4500, ['b', 'c', 'd']) },
      { paid_by: 'c', amount_cents: 100, splits: splitEqual(100, members) },
    ];

    const initialBalances = computeBalances(members, expenses);
    expect(initialBalances.reduce((s, b) => s + b.net_cents, 0)).toBe(0);

    const payments = simplifyDebts(initialBalances);
    const settledBalances = computeBalances(members, expenses, payments);
    for (const b of settledBalances) {
      expect(b.net_cents).toBe(0);
    }
  });
});

describe('money helpers', () => {
  it('parses money strings to exact minor units without float drift', () => {
    expect(parseMoneyToCents('100')).toBe(10000);
    expect(parseMoneyToCents('19.99')).toBe(1999);
    expect(parseMoneyToCents('0.01')).toBe(1);
    expect(parseMoneyToCents('1,234.5')).toBe(123450);
    expect(parseMoneyToCents('-5')).toBeNull();
    expect(parseMoneyToCents('12.345')).toBeNull();
  });

  it('formats INR cleanly', () => {
    expect(formatMoney(10000, 'INR')).toContain('100');
    expect(formatMoney(3334, 'INR')).toContain('33.34');
  });
});
