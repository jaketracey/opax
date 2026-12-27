// These early imports lacked source URLs. Each entry was checked against
// the named contribution in the Victorian Parliament proof, including the
// unique HTML fragment. Keep an amended or replaced text out of this fallback.
const proofs = new Map<number, {
  speaker: string; chamber: string; date: string; entry: string; digest: string; decision?: string
}>([
  [1640263, { speaker: "Brad Battin", chamber: 'vic_la', date: '2026-12-23', entry: '2145855009-37855#80',
    digest: '7205eba7ef1eab2bc59353f0d267fb2eef8b4c371cd04134f3df397d616500ab' }],
  [1640404, { speaker: "Sheena Watt", chamber: 'vic_lc', date: '2026-12-24', entry: '974425065-37532#1762',
    digest: '7a56fbddbd4641b0fdb46766b56fb1a8cbdc4425dba161f329f05d62e04efd6a',
    decision: 'Leave refused.' }],
  [1640405, { speaker: "Deirdre Diamante", chamber: 'vic_lc', date: '2026-12-24', entry: '974425065-37533#1884',
    digest: '73fc094a1decb6cb263c079b2e6f5bfce0395ac7ac04593b878fa8585a09182e' }],
  [1640406, { speaker: "Matthew Kirwan", chamber: 'vic_lc', date: '2026-12-24', entry: '974425065-37534#1892',
    digest: '01c46f1a6d3c4a6c2f7d0833ee95e6c93d6296e027be6486bc98fb542dd2220a' }],
  [1640407, { speaker: "Chris Burson", chamber: 'vic_lc', date: '2026-12-24', entry: '974425065-37535#1897',
    digest: '4d20c23bc816aedd7faaadaa792b7a2d63b8b2adcd008e28c253e71ebc4ac7a7' }],
  [1640408, { speaker: "Roshena Campbell", chamber: 'vic_lc', date: '2026-12-24', entry: '974425065-37536#1894',
    digest: '66113b61da09385c16b40c5232c77093780da5f59735d0fbf17ac6c4eedc0b02' }],
  [1640409, { speaker: "Ann-Marie Hermans", chamber: 'vic_lc', date: '2026-12-24', entry: '974425065-37537#1801',
    digest: '8ecc1577af329a01662b0a98803e8268c189a6290ddda41dbefda0661dfb53c2' }],
  [1640410, { speaker: "Katherine Copsey", chamber: 'vic_lc', date: '2026-12-24', entry: '974425065-37538#1805',
    digest: '15b471e93d2e9beb0211af9597789e8f65cbd47290910d5409ff1b18ac46503e' }],
  [1640411, { speaker: "Mark Nicholson", chamber: 'vic_lc', date: '2026-12-24', entry: '974425065-37539#1885',
    digest: '6901f228be4fa81edfe978c161247c9233dfd22e3e6a0643693668e8fa1bf1ea' }],
  [1640412, { speaker: "Phillip Pease", chamber: 'vic_lc', date: '2026-12-24', entry: '974425065-37540#1890',
    digest: '70fe99f692c799f9f00cbc10d07e5941982d70b9a5f198dff21fc2601e3a0181',
    decision: 'Motion agreed to.' }],
  [1640414, { speaker: "Ryan Batchelor", chamber: 'vic_lc', date: '2026-12-24', entry: '974425065-37541#1804',
    digest: '88f334f0b9d4deb71daf7b5adced16e9a769e62d0891e1b163df1dd471944f0a' }],
  [1640415, { speaker: "Sam Drummond", chamber: 'vic_lc', date: '2026-12-24', entry: '974425065-37541#1886',
    digest: '45b07e4cab99962e4f2a3f827804c47201f89553a343946be53eb7df57da4216' }],
  [1640416, { speaker: "Evan Mulholland", chamber: 'vic_lc', date: '2026-12-24', entry: '974425065-37541#1796',
    digest: 'f6114aeafa0db094f178a3830bf494dc13af5930b0a6067a4d42d5e672f344ac',
    decision: 'Amendment negatived; clause agreed to; clauses 3 to 13 agreed to.' }],
  [1640419, { speaker: "Aiv Puglielli", chamber: 'vic_lc', date: '2026-12-24', entry: '974425065-37543#1795',
    digest: 'bba5dd172b2e33cce27c9f43187a9a118b1befd795988405af1825ab15e793cd' }],
  [1640420, { speaker: "Fiona Lopez", chamber: 'vic_lc', date: '2026-12-24', entry: '974425065-37543#1895',
    digest: '94bfb793e404027d058d8bb242c3cacccd936b7c5ed1f81554bebe92b7a056a4' }],
  [1640421, { speaker: "Roshena Campbell", chamber: 'vic_lc', date: '2026-12-24', entry: '974425065-37543#1894',
    digest: 'e22ceab35a71082ab57cb44f80e2c0daf9574b2f23538505c45265ec40474710' }],
  [1640422, { speaker: "Ryan Batchelor", chamber: 'vic_lc', date: '2026-12-24', entry: '974425065-37543#1804',
    digest: '855affcd8aa00880480669f7e4a9b506068b466582ae6b8be6b81f6a828fb239' }],
  [1640423, { speaker: "Mat Morgan", chamber: 'vic_lc', date: '2026-12-24', entry: '974425065-37543#1882',
    digest: '8252c1c206a7cfba52a2b07f7827fcbd23e27a3b1d50d44985f5765df68ba312' }],
  [1640424, { speaker: "Cate Sinclair", chamber: 'vic_lc', date: '2026-12-24', entry: '974425065-37543#1889',
    digest: '92cdcda7469402abebe54695c673184b4e5a2e0500d7ee9500a4050741f72dfe' }],
  [1640425, { speaker: "Evan Mulholland", chamber: 'vic_lc', date: '2026-12-24', entry: '974425065-37543#1796',
    digest: '826fea86c468fd3506c9cc59b5d0366260c1a76a090a392976763aa13b1770d1' }],
])

export function beforeChamberDecision(text: string, decision: string): string | null {
  // Use the digest's whitespace rules for the decision (including NBSP),
  // but keep the original characters and paragraph breaks in the speech.
  const start = Array.from(text.matchAll(/\S+/g)).at(-decision.split(' ').length)?.index
  if (start == null || text.slice(start).trimEnd().replace(/\s+/g, ' ') !== decision) return null
  return text.slice(0, start).trimEnd()
}

export async function reviewedVicProof(slug: string, speaker: string | null,
  labels: Record<string, unknown>, meta: Record<string, unknown>, text: string) {
  if (labels.source !== 'vic_hansard' || labels.state !== 'vic' || labels.kind !== 'speech'
      || meta.source_url || meta.proof === false || typeof meta.speech_id !== 'number'
      || slug !== 'speech-' + meta.speech_id) return null
  const row = proofs.get(meta.speech_id)
  if (!row || speaker !== row.speaker || meta.date !== row.date || labels.chamber !== row.chamber) return null
  const bytes = new TextEncoder().encode(text.replace(/\s+/g, ' ').trim())
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  if (Array.from(digest, b => b.toString(16).padStart(2, '0')).join('') !== row.digest) return null
  const source_url = 'https://www.parliament.vic.gov.au/parliamentary-activity/hansard/hansard-details/HANSARD-' + row.entry
  // Three HTML wrappers end with a separately typeset chamber decision.
  // Preserve that text, but keep it out of the member's words and excerpts.
  const metadata = { source_url, proof: true }
  if (!row.decision) return { text, metadata }
  const spoken = beforeChamberDecision(text, row.decision)
  if (!spoken) return null
  return { text: spoken, metadata: { ...metadata, chamber_decision: row.decision, word_count: spoken.split(/\s+/).length } }
}
