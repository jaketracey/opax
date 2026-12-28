import { citationsFor } from '../src/features/records/citations';
import {
  decodeDocument,
  metaLine,
  recordHeadline,
} from '../src/features/records/model';
import { recordOriginal, recordSource } from '../src/features/records/source';

const source =
  'https://parlinfo.aph.gov.au/parlInfo/search/display/display.w3p;query=Id%3A%22committees%2Festimate%2F30043%2F0000%22';
const labels = {
  kind: 'speech',
  chamber: 'senate_committee',
  state: 'federal',
  source: 'committee_senate',
};
const metadata = {
  citation_anchor: 'committees/estimate/30043/lpdf/1403',
  source_url: source,
  date: '2026-10-29',
};
const hearing = {
  slug: 'speech-9001',
  title: 'Avery Quill — Committee evidence — 2026-10-29',
  speaker: 'Avery Quill',
  speaker_type: 'witness',
  labels,
  metadata,
  text: 'A reply.',
  url: '',
};
const context = {
  origin: 'https://opax.com.au',
  corpusVersion: '2026-12-28',
  accessed: '2026-12-28',
};
const proof = { ref: '30043', location: 'p. 79', revision: 'Proof' };

test('an older committee response can open the exact original without creating a page or revision', () => {
  const doc = decodeDocument(hearing);
  expect(doc.labels.speaker_type).toBe('witness');
  expect(metaLine(doc)).toContain('Witness evidence');
  expect(recordOriginal(doc)).toMatchObject({
    label: 'Committee Hansard',
    url: source,
  });
  expect(recordSource(doc).citation.label).toBe('Committee Hansard');
  expect(
    citationsFor(doc, context)
      .map((c) => c.text)
      .join('\n'),
  ).not.toMatch(/Proof|p\. 79|Parliamentary Debates/);
});

test.each([proof, { ...proof, location: 'pp. 79–80', revision: 'Official' }])(
  'the source line and all four citations preserve $revision and $location',
  (citation) => {
    const doc = decodeDocument({
      ...hearing,
      url: source,
      hearing_citation: citation,
    });
    const line = recordSource(doc);
    expect(line.citation.label).toContain(citation.location);
    expect(line.citation.label).toContain(citation.revision);
    expect(line.notes.some((note) => note.includes('Proof'))).toBe(
      citation.revision === 'Proof',
    );
    const citations = citationsFor(doc, context);
    expect(citations).toHaveLength(4);
    for (const c of citations) {
      expect(c.text).toContain('Committee Hansard');
      expect(c.text).toContain(citation.revision);
      expect(c.text).toContain(citation.location);
      expect(c.text).not.toContain('Parliamentary Debates');
    }
  },
);

test.each([
  source.replace('30043', '30033'),
  source.replace('gov.au', 'gov.au.example'),
  source.replace('https:', 'http:'),
  source + '?no',
  'javascript:alert(1)',
])('reject an unrelated fallback or anchor %s', (source_url) => {
  const doc = decodeDocument({
    ...hearing,
    metadata: { ...metadata, source_url },
    hearing_citation: proof,
  });
  expect(recordOriginal(doc)).toBeNull();
  expect(recordSource(doc).citation.label).toBe('Committee Hansard');
});
test.each([
  { ...proof, ref: '30044' },
  { ...proof, location: 'p. 0' },
  { ...proof, location: 'pp. 81–80' },
  { ...proof, revision: 'Pending' },
  null,
])(
  'an unverified location never replaces the primary link',
  (hearing_citation) => {
    const doc = decodeDocument({ ...hearing, hearing_citation });
    expect(doc.url).toBe(source);
    expect(recordSource(doc).citation.label).toBe('Committee Hansard');
  },
);
test('do not use committee metadata as a fallback on a chamber speech', () => {
  const doc = decodeDocument({
    ...hearing,
    labels: { kind: 'speech', chamber: 'senate' },
    hearing_citation: proof,
  });
  expect(recordOriginal(doc)).toBeNull();
  expect(recordSource(doc).citation.label).toBe('Hansard');
});
test.each([
  { speaker_attribution: 'multi_speaker' },
  { speaker_type: 'multi_speaker' },
  { labels: { kind: 'speech', speaker_type: 'multi_speaker' } },
])(
  'a combined debate suppresses the stale sole speaker in the reader and citations',
  (flags) => {
    const doc = decodeDocument({
      ...hearing,
      labels: { kind: 'speech', chamber: 'senate' },
      speaker_type: undefined,
      metadata: { date: '2026-10-29' },
      title: 'Avery Quill — Bills — 2026-10-29',
      debate: 'Bills',
      ...flags,
    });
    expect(doc.speaker).toBeNull();
    expect(doc.title).not.toContain('Avery Quill');
    expect(recordHeadline(doc)).toBe('Bills');
    expect(metaLine(doc)).toContain('Several speakers');
    for (const c of citationsFor(doc, context)) {
      expect(c.text).not.toMatch(/Quill|AU  -|author =/);
      expect(c.text).toContain('Several speakers');
    }
  },
);
