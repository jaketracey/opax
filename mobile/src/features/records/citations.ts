import { decodeEntities } from '../../api/passage-text';
import { formatDate } from '../../design/format';
import { isRelease, releasePublisher } from './release';
import type { DocumentRecord } from './model';
import { victorianProof, victorianContinuation } from './victorian';
import { committeeReference } from './committee';
// Ports of portal/public/app.js splitName, fmtDate, titleSubject, bibtexFor,
// risFor and citePanelHTML. Tests execute those web functions for parity.
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const STATE_NAMES: Record<string, string> = {
  federal: 'Federal',
  nsw: 'NSW',
  vic: 'VIC',
  sa: 'SA',
  qld: 'QLD',
  act: 'ACT',
};
export function citeDate(iso: string) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso || '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d} ${MONTHS[m! - 1]} ${y}`;
}
function splitName(full: string | null) {
  const parts = String(full || '')
    .trim()
    .split(/\s+/);
  if (parts.length < 2) return { family: full || '', given: '' };
  return {
    family: parts[parts.length - 1],
    given: parts.slice(0, -1).join(' '),
  };
}
const titleKey = (value: unknown) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
export function titleSubject(rec: {
  title: string;
  speaker?: string | null;
  date?: string | null;
  labels?: Record<string, string>;
  metadata?: Record<string, unknown>;
}) {
  const parts = String(rec.title ?? '')
    .trim()
    .split(/(\s+\u2014\s+)/);
  if (rec.speaker && titleKey(parts[0]) === titleKey(rec.speaker))
    parts.splice(0, 2);
  else if (
    rec.labels?.kind === 'press_release' &&
    rec.metadata?.role &&
    titleKey(parts[0]) === titleKey(rec.metadata.role)
  )
    parts.splice(0, 2);
  const iso = String(rec.date ?? rec.metadata?.date ?? '').slice(0, 10);
  const dates = /^\d{4}-\d{2}-\d{2}$/.test(iso)
    ? [iso, titleKey(citeDate(iso))]
    : iso
      ? [titleKey(iso)]
      : [];
  if (parts.length && dates.includes(titleKey(parts[parts.length - 1])))
    parts.splice(-2);
  return parts.join('').trim();
}
export interface CitationSource {
  slug: string;
  title: string;
  speaker?: string | null;
  date?: string;
  sourceUrl?: string | null;
  continuationUrl?: string;
  url?: string | null;
  publication?: { type: string; publisher?: string; description: string };
}
export interface CitationContext {
  origin: string;
  corpusVersion: string;
  accessed: string;
}
function attribution(context: CitationContext) {
  return context.corpusVersion && context.corpusVersion !== 'unversioned'
    ? `OPAX corpus v${context.corpusVersion}`
    : 'OPAX';
}
function originalLinks(s: CitationSource) {
  const first = s.sourceUrl ?? s.url;
  return first && s.continuationUrl
    ? `${first}; next contribution: ${s.continuationUrl}`
    : first;
}
export function bibtexFor(s: CitationSource, context: CitationContext) {
  const { family, given } = splitName(s.speaker ?? null),
    year = (s.date || '').slice(0, 4),
    month = Number((s.date || '').slice(5, 7)) || '';
  const fields = [
    s.speaker ? `  author = {${family}, ${given}}` : null,
    `  title = {${decodeEntities(s.title || s.slug).replace(/[{}]/g, '')}}`,
    year ? `  year = {${year}}` : null,
    month ? `  month = {${month}}` : null,
    `  howpublished = {${s.publication?.description ?? 'Public record'}, via ${attribution(context)}}`,
    `  url = {${context.origin}/doc/${s.slug}}`,
    `  urldate = {${context.accessed}}`,
    (s.sourceUrl ?? s.url)
      ? `  note = {Official record: ${originalLinks(s)}}`
      : null,
  ].filter(Boolean);
  return `@misc{opax-${s.slug},\n${fields.join(',\n')}\n}`;
}
export function risFor(s: CitationSource, context: CitationContext) {
  const { family, given } = splitName(s.speaker ?? null),
    lines = ['TY  - GOVDOC'];
  if (s.speaker) lines.push(`AU  - ${family}, ${given}`);
  lines.push(`TI  - ${decodeEntities(s.title || s.slug)}`);
  if (s.publication) {
    lines.push(`M3  - ${s.publication.type}`);
    if (s.publication.publisher) lines.push(`PB  - ${s.publication.publisher}`);
  }
  if (s.date) {
    lines.push(`PY  - ${s.date.slice(0, 4)}`);
    if (s.date.length >= 10)
      lines.push(`DA  - ${s.date.slice(0, 10).replace(/-/g, '/')}`);
  }
  lines.push(`UR  - ${context.origin}/doc/${s.slug}`);
  const official = originalLinks(s);
  lines.push(
    `N1  - Via ${attribution(context)}${official ? `; official record: ${official}` : ''}`,
    'ER  - ',
  );
  return lines.join('\n');
}
// Ask can request every format for a mixed list of sources, including AGLC.
// Keep the publication date even for statements with identical headlines.
function releaseCitations(doc: DocumentRecord, context: CitationContext) {
  const raw =
    typeof doc.metadata.date === 'string' ? doc.metadata.date.trim() : '';
  const iso = /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(raw) ? raw.slice(0, 10) : '';
  const date = iso && formatDate(iso) ? iso : '';
  const year = date.slice(0, 4) || (/^\d{4}$/.test(raw) ? raw : '');
  const day = date ? formatDate(date, 'short') : year;
  const apaDate = date
    ? formatDate(date).replace(/^(\d+) (\w+) (\d+)$/, '$3, $2 $1')
    : year || 'n.d.';
  const headline =
    typeof doc.metadata.headline === 'string'
      ? doc.metadata.headline.trim()
      : '';
  const subject =
    headline ||
    titleSubject({ title: doc.title, date, speaker: doc.speaker }) ||
    doc.title ||
    doc.slug;
  const clean = (value: string) =>
    decodeEntities(value)
      .replace(/[\r\n{}]+/g, ' ')
      .trim();
  const title = clean(subject);
  const type = clean(doc.labels.release_type || 'Government release');
  const publisher = releasePublisher(doc.url);
  const original = doc.url?.startsWith('https://') ? doc.url : null;
  const archive = `${context.origin}/doc/${doc.slug}`;
  const link = original || archive;
  const full = [type, publisher, day].filter(Boolean).join(', ');
  const src = {
    slug: doc.slug,
    title: subject.replace(/[\r\n]+/g, ' '),
    date: date || year,
    sourceUrl: original,
    publication: { type, publisher, description: full },
  };
  return [
    {
      id: 'aglc',
      label: 'AGLC-style',
      extension: 'txt',
      text: `‘${title}’ (${full}) <${link}>.`,
    },
    {
      id: 'apa',
      label: 'APA 7',
      extension: 'txt',
      text: `${title} [${type}]. (${apaDate}). ${publisher ? publisher + '. ' : ''}${link}`,
    },
    {
      id: 'bibtex',
      label: 'BibTeX',
      extension: 'bib',
      text: bibtexFor(src, context),
    },
    {
      id: 'ris',
      label: 'RIS',
      extension: 'ris',
      text: risFor(src, context),
    },
  ];
}
export function citationsFor(doc: DocumentRecord, context: CitationContext) {
  if (isRelease(doc.slug, doc.labels.kind))
    return releaseCitations(doc, context);
  const d = typeof doc.metadata.date === 'string' ? doc.metadata.date : '',
    year = d.slice(0, 4),
    { family, given } = splitName(doc.speaker);
  const committee = committeeReference(doc);
  const proof = victorianProof(doc);
  const next = victorianContinuation(doc);
  const qualifier = committee ?? (proof ? 'Proof Hansard' : '');
  const several = doc.labels.speaker_type === 'multi_speaker';
  const state = doc.labels.state,
    chamber =
      state && state !== 'federal'
        ? `Parliament of ${STATE_NAMES[state] || state}${proof ? ', Proof Hansard' : ''}`
        : committee
          ? `Commonwealth, ${committee}`
          : 'Commonwealth, Parliamentary Debates';
  const url = `${context.origin}/doc/${doc.slug}`;
  const src = {
    slug: doc.slug,
    title: qualifier ? `${doc.title}. ${qualifier}` : doc.title,
    speaker: doc.speaker,
    date: d,
    sourceUrl: doc.url,
    ...(next ? { continuationUrl: next.url } : {}),
  };
  if (doc.labels.kind === 'bill_text')
    return [
      {
        id: 'source',
        label: 'Source citation',
        extension: 'txt',
        text: [
          decodeEntities(doc.title),
          doc.metadata.stage,
          doc.metadata.date,
          doc.url || url,
        ]
          .filter(Boolean)
          .join('. '),
        note: 'Use the original bill document for authoritative wording and page or clause references.',
      },
    ];
  return [
    {
      id: 'aglc',
      label: 'AGLC-style',
      extension: 'txt',
      text: `${chamber}, ${citeDate(d)}${several ? ' (Several speakers)' : doc.speaker ? ` (${doc.speaker})` : ''} <${url}>.`,
      note: doc.hearingCitation
        ? 'Page references use the printed Committee Hansard. Check the original before quoting.'
        : 'For AGLC-compliant page references, use the official record via the source link. OPAX never invents Hansard page numbers.',
    },
    {
      id: 'apa',
      label: 'APA 7',
      extension: 'txt',
      text: several
        ? `${decodeEntities(src.title)}. (${year || 'n.d.'}). Parliamentary record, Australia. OPAX. ${url}`
        : `${family}${given ? `, ${given[0]}.` : ''} (${year || 'n.d.'}). ${decodeEntities(src.title)}. Parliamentary record, Australia. OPAX. ${url}`,
    },
    {
      id: 'bibtex',
      label: 'BibTeX',
      extension: 'bib',
      text: bibtexFor(src, context),
    },
    { id: 'ris', label: 'RIS', extension: 'ris', text: risFor(src, context) },
  ];
}
