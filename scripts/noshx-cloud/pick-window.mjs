// Offline planning only: use an independently sourced, fresh regional
// forecast. This does not launch training, provision compute, or buy offsets.
export function pickWindow(rows, { now, deadline, durationHours, regions, maxAgeMs = 3 * 3_600_000 }) {
  const hour = 3_600_000;
  if (!Array.isArray(rows) || rows.length > 10_000 || !Array.isArray(regions) || !Number.isFinite(now) ||
      !Number.isFinite(deadline) || !Number.isInteger(durationHours) ||
      durationHours < 1 || durationHours > 24 || !Number.isFinite(maxAgeMs) || !(maxAgeMs > 0)) return null;
  const source = rows.find(r => regions.includes(r?.region) && r?.source)?.source;
  if (typeof source !== "string" || rows.some(r => regions.includes(r?.region) && r?.source !== source)) return null;
  const best = [];
  for (const region of new Set(regions)) {
    const valid = rows.filter(r => r?.region === region && typeof r.source === "string" && r.source &&
      Number.isFinite(r.start) && r.start % hour === 0 && r.start >= now && r.start + hour <= deadline &&
      Number.isFinite(r.issued) && r.issued <= now && now - r.issued <= maxAgeMs &&
      Number.isFinite(r.gramsPerKwh) && r.gramsPerKwh >= 0);
    const latest = Math.max(-Infinity, ...valid.map(r => r.issued));
    const hours = new Map();
    for (const row of valid) {
      if (row.issued !== latest) continue;
      // Ambiguous hours in the same forecast are invalid.
      hours.set(row.start, hours.has(row.start) ? null : row);
    }
    for (const [start, first] of hours) {
        if (!first) continue;
        let sum = 0, n = 0;
        for (; n < durationHours; n++) {
          const row = hours.get(start + n * hour);
          if (!row) break;
          sum += row.gramsPerKwh;
        }
        if (n === durationHours) best.push({ region, source: first.source, forecastIssued: first.issued,
          start, end: start + durationHours * hour, meanGramsPerKwh: sum / durationHours });
    }
  }
  return best.sort((a, b) => a.meanGramsPerKwh - b.meanGramsPerKwh ||
    a.start - b.start || b.forecastIssued - a.forecastIssued || a.region.localeCompare(b.region))[0] ?? null;
}
