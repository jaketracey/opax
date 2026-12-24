// The electorate release that holds the 60th Parliament of Victoria as it stood when the term ended on
// 3 November 2026 (scripts/hubs/vic-election-2026.json roster_release, kept on disk for the election hub).
// Tests of how an ended house reads use it; the published release seats the 61st Parliament.
import { readFileSync } from 'node:fs';

const read = path => JSON.parse(readFileSync(new URL('../../' + path, import.meta.url), 'utf8'));
const release = read('../scripts/hubs/vic-election-2026.json').roster_release;
const published = read('public/electorates/manifest.json');
export const outgoingManifest = JSON.parse(JSON.stringify(published).replaceAll(published.release_id, release));
