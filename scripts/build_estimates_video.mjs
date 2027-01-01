// Offline only. Approved local summaries and Parliament's video metadata are joined to
// staged Hansard by committee AND day. Never request a model, a video or a transcript.
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
const json = async path => JSON.parse(await readFile(path, 'utf8'));
const channel = 'https://www.youtube.com/@AUSParliamentLive';

// Staged page pairs are inclusive endpoints. Read each intervening page from
// the same PDF rather than interpolating across a missing or unnumbered page.
function printedPages(turn, pages) {
  const [first, last] = turn.pdf_pages;
  const error = turn.turn_id + ' invalid page range';
  assert(turn.pdf_pages.length === 2 && Number.isSafeInteger(first) && Number.isSafeInteger(last) &&
    first >= 1 && first <= last && last <= pages.length, error);
  const printed = pages.slice(first - 1, last).map((page, i) => {
    assert(page.page === first + i && Number.isSafeInteger(page.printed) && page.printed > 0 &&
      page.printed === turn.printed_pages[0] + i && page.classes.speech > 0, error);
    return page.printed;
  });
  assert.deepEqual([printed[0], printed.at(-1)], turn.printed_pages, error);
  return printed;
}

export async function buildEstimatesVideo(out, base = root) {
  const dir = join(base, 'scripts/hubs/estimates-video');
  const index = { updated: '', channel, hearings: [], recordings: [] };
  const ids = new Set(), refs = new Set();
  await mkdir(join(out, 'hearing-turns'), { recursive: true });
  for (const file of (await readdir(dir)).filter(f => /^\d{4}-\d{2}\.json$/.test(f)).sort()) {
    const pack = await json(join(dir, file));
    assert.equal(pack.channel, channel);
    const stage = join(base, 'data/staged/committee-pdf', pack.stage);
    const manifest = await json(join(stage, 'manifest.json'));
    assert.equal(manifest.round, pack.stage);
    if (pack.updated > index.updated) index.updated = pack.updated;
    for (const [ref, entry] of Object.entries(pack.hearings)) {
      assert(/^\d{5}$/.test(ref) && !refs.has(ref), 'Invalid or duplicate hearing ' + ref);
      refs.add(ref);
      const h = [...manifest.hearings, ...manifest.pending].find(row => row.ref === ref);
      assert(h && h.date.startsWith(file.slice(0, 7)) && entry.videos.length, 'Unknown hearing ' + ref);
      const { committee, date } = h;
      const day = date.split('-').reverse().join('/');
      for (const [i, {id, title}] of entry.videos.entries()) {
        assert(/^[A-Za-z0-9_-]{11}$/.test(id) && !ids.has(id), 'Bad or repeated video ' + id);
        ids.add(id);
        const labelled = title.replace(/\s*[|]\s*/g, ' ').replace(/\s+/g, ' ').trim();
        const part = entry.videos.length > 1 ? ' [Part ' + (i + 1) + ']' : '';
        assert.equal(labelled, 'Senate ' + h.committee_name + part + ' ' + day, ref + ' wrong committee, date or part');
      }
      const common = { ref, committee, date, videos: entry.videos };
      if (h.schedule_status === 'Pending') {
        assert(!entry.summary && !entry.highlights);
        index.recordings.push(common);
        continue;
      }
      const source = h.source_url.replace(/^http:/, 'https:');
      assert(source.startsWith('https://parlinfo.aph.gov.au/') && source.includes(ref));
      const verifiedFile = async file => {
        const raw = await readFile(join(stage, file));
        assert.equal(createHash('sha256').update(raw).digest('hex'), manifest.files[file], ref + ' ' + file);
        return raw.toString('utf8');
      };
      const map = JSON.parse(await verifiedFile(h.files.pages));
      assert(map.hearing_id === h.hearing_id && /^[a-f0-9]{64}$/.test(map.pdf_sha256) &&
        map.pdf_sha256 === h.pdf.sha256 && Array.isArray(map.pages) && map.pages.length === h.pdf.pages, ref + ' mismatched page map');
      const raw = await verifiedFile(h.files.turns);
      const turns = raw.trim().split('\n').map((line, i) => {
        const t = JSON.parse(line);
        assert.equal(t.turn_id, h.hearing_id + '/lpdf/' + String(i + 1).padStart(4, '0'));
        assert.equal(t.seq, i + 1);
        return { speaker: t.named_as || t.speaker_name, text: t.text, pages: printedPages(t, map.pages) };
      });
      assert.equal(turns.length, h.turns);
      const { summary, highlights } = entry;
      assert(summary?.trim() && highlights?.length);
      for (const item of highlights) {
        assert(item.title && item.text && item.question && item.seq.length);
        for (const seq of item.seq) assert(Number.isInteger(seq) && turns[seq-1]?.pages.length, ref + ' invalid turn ' + seq);
      }
      index.hearings.push({ ...common, summary, highlights, source, revision: h.revision });
      await writeFile(join(out, 'hearing-turns', ref + '.json'), JSON.stringify({ ref, turns }));
    }
  }
  index.hearings.sort((a,b) => b.date.localeCompare(a.date) || a.committee.localeCompare(b.committee));
  await writeFile(join(out, 'estimates-video.json'), JSON.stringify(index) + '\n');
  return index;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const index = await buildEstimatesVideo(join(root, 'portal/public/hubs'));
  console.log('Estimates hearings with video:', index.hearings.length);
}
