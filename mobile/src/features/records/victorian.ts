import type { DocumentRecord } from './model';

/** The source links are specific to the sitting and chamber, even for Proof. */
export function victorianProof(doc: DocumentRecord) {
  const { labels, metadata, url } = doc;
  if (
    labels.kind !== 'speech' ||
    labels.state !== 'vic' ||
    labels.source !== 'vic_hansard' ||
    metadata.proof !== true ||
    !url ||
    metadata.source_url !== url
  )
    return false;
  const entry =
    /^https:\/\/www\.parliament\.vic\.gov\.au\/parliamentary-activity\/hansard\/hansard-details\/HANSARD-(2145855009|974425065)-\d+(?:#\d+(?:X\d+)?)?$/.exec(
      url,
    );
  return (
    !!entry &&
    labels.chamber === (entry[1] === '2145855009' ? 'vic_la' : 'vic_lc')
  );
}

/** Never infer a second contribution from punctuation or the speaker's name.
 * A cached transcript must still match the reviewed chamber note and byline. */
export function victorianContinuation(doc: DocumentRecord) {
  const raw = doc.metadata.hansard_continuation;
  if (
    !raw ||
    typeof raw !== 'object' ||
    !victorianProof(doc) ||
    !doc.url ||
    !/#\d+$/.test(doc.url)
  )
    return null;
  const turn = raw as Record<string, unknown>;
  if (turn.source_url !== doc.url + 'X1') return null;
  const parts = doc.text.split('\n\n');
  if (
    parts.length !== (turn.decision ? 5 : 4) ||
    !parts.every((p) => p.trim()) ||
    parts[1] !== turn.interruption ||
    parts[2] !== turn.byline ||
    parts[4] !== turn.decision
  )
    return null;
  return {
    url: turn.source_url,
    sections: [
      { title: 'First contribution', text: parts[0]! },
      { title: 'In the chamber', text: parts[1]! },
      { title: 'Next contribution', text: parts.slice(2, 4).join('\n\n') },
      ...(parts[4] ? [{ title: 'Chamber decision', text: parts[4] }] : []),
    ],
  };
}
