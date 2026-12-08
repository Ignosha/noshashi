/*
 * Revenue targets: how far the Stripe run rate is from the goal, and, when
 * enough real readings exist, how long it would take at their trend.
 *
 * Readings are the hosted desk's fresh Stripe run-rate observations, recorded
 * on this Mac as they arrive. Nothing is projected from fewer than two
 * readings a week apart, and a flat or falling trend says so instead of
 * inventing a date.
 */

export const TARGET = 100_000;

export type Reading = { at: Date; value: number };

export function readReadings(raw: unknown): Reading[] {
  const list = (raw as { readings?: unknown })?.readings;
  if (!Array.isArray(list)) return [];
  return list
    .map((r) => ({ at: new Date(String((r as { at?: unknown })?.at)), value: Number((r as { value?: unknown })?.value) }))
    .filter((r) => !Number.isNaN(r.at.getTime()) && Number.isFinite(r.value) && r.value >= 0)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Share of the target reached, 0 to 1. */
export const progress = (value: number | null, target = TARGET) => (value === null ? null : Math.max(0, Math.min(1, value / target)));

export type Forecast =
  | { kind: "reached" }
  | { kind: "too-few"; needDays: number }
  | { kind: "flat" }
  | { kind: "days"; days: number; perMonth: number };

/**
 * Least-squares trend over the readings. Needs at least two readings spanning
 * seven days; reports the monthly change and the days left to the target.
 */
export function forecast(readings: Reading[], target = TARGET, now = new Date()): Forecast {
  const last = readings[readings.length - 1];
  if (last && last.value >= target) return { kind: "reached" };
  if (readings.length < 2) return { kind: "too-few", needDays: 7 };
  const t0 = readings[0].at.getTime();
  const span = (last.at.getTime() - t0) / 86400000;
  if (span < 7) return { kind: "too-few", needDays: Math.ceil(7 - span) };
  const xs = readings.map((r) => (r.at.getTime() - t0) / 86400000);
  const ys = readings.map((r) => r.value);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  const perDay = den ? num / den : 0;
  if (perDay <= 0) return { kind: "flat" };
  const elapsed = (now.getTime() - last.at.getTime()) / 86400000;
  const days = Math.max(0, Math.ceil((target - last.value) / perDay - Math.max(0, elapsed)));
  return { kind: "days", days, perMonth: perDay * 30.4375 };
}

export const usd = (n: number, digits = 0) => "$" + n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
