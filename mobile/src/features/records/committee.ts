import type { DocumentRecord } from './model';

export interface HearingCitation {
  ref: string;
  location: string;
  revision: 'Proof' | 'Official';
}

export function committeeSpeech(labels: Record<string, string>) {
  return (
    labels.kind === 'speech' &&
    labels.state === 'federal' &&
    /^(senate|house|joint)_committee$/.test(labels.chamber ?? '')
  );
}

// Older OPAX responses can have a blank original link. Only use a Senate
// estimates display link for the exact same hearing as this local PDF turn.
// A turn number is never a page number.
export function estimateSource(
  labels: Record<string, string>,
  metadata: Record<string, unknown>,
  original: string | null,
  citation: unknown,
): Pick<DocumentRecord, 'url' | 'hearingCitation'> {
  if (
    !committeeSpeech(labels) ||
    labels.chamber !== 'senate_committee' ||
    typeof metadata.citation_anchor !== 'string'
  )
    return { url: original };
  const ref = /^committees\/estimate\/(\d{5})\/lpdf\/\d+$/.exec(
    metadata.citation_anchor,
  )?.[1];
  const url = original ?? metadata.source_url;
  if (
    !ref ||
    typeof url !== 'string' ||
    /^https:\/\/parlinfo\.aph\.gov\.au\/parlInfo\/search\/display\/display\.w3p;query=Id%3A%22committees%2Festimate%2F(\d{5})%2F\d{4}%22$/i.exec(
      url,
    )?.[1] !== ref
  )
    return { url: original };
  if (!citation || typeof citation !== 'object') return { url };
  const {
    ref: cited,
    revision,
    location,
  } = citation as Record<string, unknown>;
  if (
    cited !== ref ||
    (revision !== 'Proof' && revision !== 'Official') ||
    typeof location !== 'string'
  )
    return { url };
  const pages = /^pp\. ([1-9]\d{0,3})–([1-9]\d{0,3})$/.exec(location);
  if (
    !/^p\. [1-9]\d{0,3}$/.test(location) &&
    !(pages && Number(pages[1]) < Number(pages[2]))
  )
    return { url };
  return { url, hearingCitation: { ref, revision, location } };
}

export function committeeReference(doc: DocumentRecord): string | null {
  if (!committeeSpeech(doc.labels)) return null;
  const page = doc.hearingCitation;
  return page
    ? `Committee Hansard · ${page.revision} · ${page.location}`
    : 'Committee Hansard';
}
