// Run independently to check connectivity, data completeness and list coverage.
import { listCache } from "../api/_lib/payment/ofac.js";
const { index, version, count, digest, expires } = await listCache()(
  fetch,
  Date.now(),
);
const labels = {};
for (const records of index.values())
  for (const { label } of records) labels[label] = (labels[label] ?? 0) + 1;
console.log(
  JSON.stringify(
    {
      version,
      count,
      digest,
      expires: new Date(expires).toISOString(),
      uniqueAddresses: index.size,
      labels,
    },
    null,
    2,
  ),
);
