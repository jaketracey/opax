import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

const source = new URL('../data/promoted/state-contracts/contracts.ndjson.gz', import.meta.url);
const manifest = new URL('../portal/public/state-contracts/manifest.json', import.meta.url);

export async function stateContractSnapshot() {
  const [receipt, compressed] = await Promise.all([
    readFile(manifest, 'utf8').then(JSON.parse),
    readFile(source),
  ]);
  if (receipt.schema !== 1 || compressed.length !== receipt.bytes ||
      createHash('sha256').update(compressed).digest('hex') !== receipt.sha256) {
    throw new Error('The state contracts snapshot differs from its receipt');
  }
  if (receipt.detail_inputs_sha256) {
    const details = await readFile(new URL('detail-inputs.ndjson', source));
    if (createHash('sha256').update(details).digest('hex') !== receipt.detail_inputs_sha256)
      throw new Error('Contract detail sources differ from their receipt');
  }
  const counts = new Map();
  const ids = new Set();
  const rows = gunzipSync(compressed).toString('utf8').trim().split('\n').map(line => {
    const { reference, ...row } = JSON.parse(line);
    if (!receipt.sources[row.jurisdiction] || typeof row.id !== 'string' || ids.has(row.id) ||
        (row.amount !== null && !Number.isFinite(row.amount)) || !/^https:\/\//.test(row.url)) {
      throw new Error('Invalid state contract record');
    }
    for (const day of [row.start_date, row.end_date, row.detail_captured, row.status_date]) {
      if (day != null && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < '1901' || day >= '2151' || !Number.isFinite(Date.parse(day)) ||
          new Date(day).toISOString().slice(0, 10) !== day))
        throw new Error('Invalid contract date for ' + row.id);
    }
    if ((row.start_date && row.end_date && row.start_date > row.end_date) ||
        (row.submissions != null && (!Number.isSafeInteger(row.submissions) || row.submissions < 0)) ||
        (!!row.status_date !== !!row.published_status) ||
        (row.detail_url && !row.detail_url.startsWith('https://')))
      throw new Error('Invalid contract details for ' + row.id);
    ids.add(row.id);
    counts.set(row.jurisdiction, (counts.get(row.jurisdiction) ?? 0) + 1);
    return { row: { ...row, contract_number: reference } };
  });
  if (!rows.length || rows.length !== receipt.count ||
      Object.entries(receipt.sources).some(([jurisdiction, info]) => counts.get(jurisdiction) !== info.count)) {
    throw new Error('State contract counts differ from their receipt');
  }
  return rows;
}
