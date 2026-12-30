import { parseLedgerSample } from "./ledger-samples.mjs";
/** Fresh, derived sample only; animation geometry is not evidence. */
export function readLedgerSnapshot(data, now = Date.now()) {
  const sample = parseLedgerSample(data, now);
  return sample ? { sequence: sample.index, transactionCount: sample.txnCount, closedAt: sample.closedAt,
    sampledAt: sample.sampledAt, source: sample.source } : null;
}
export function meridianPaths(angle) {
  // Rotating meridians give the sphere depth. Coordinates are design geometry,
  // never wallet/node locations or observed transaction routes.
  return Array.from({ length: 12 }, (_, i) => {
    const longitude = angle + i * Math.PI / 6;
    const front = Math.cos(longitude) >= 0;
    const points = Array.from({ length: 41 }, (_, j) => {
      const latitude = -Math.PI / 2 + j * Math.PI / 40;
      return `${j ? 'L' : 'M'}${(260 + 153 * Math.cos(latitude) * Math.sin(longitude)).toFixed(2)},${(210 + 153 * Math.sin(latitude)).toFixed(2)}`;
    }).join(' ');
    return { d: points, opacity: front ? 0.8 : 0.16 };
  });
}
