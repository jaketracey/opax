import comparisons from '../public/social/speeches.json' with {type: 'json'}

// Only carry over a Proof qualification from the exact contribution checked
// against the chamber XML. A date, a nearby speech or a missing excerpt
// cannot establish the edition of the transcript.
const proofs = new Map(comparisons.speeches.flatMap(pair =>
  [pair.earlier, pair.recent].filter(s => s.excerpt?.proof === true)
    .map(s => [s.slug, {speaker: pair.speaker, chamber: pair.chamber, date: s.date, gid: s.excerpt!.gid}] as const)))

export function reviewedProof(slug: string, speaker: string | null, chamber: string, metadata: Record<string, unknown>) {
  const proof = proofs.get(slug)
  return !!proof && proof.speaker === speaker && proof.chamber === chamber
    && proof.date === metadata.date && proof.gid === metadata.gid
}
