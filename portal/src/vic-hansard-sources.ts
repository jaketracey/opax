// These early imports lacked source URLs. Each entry was checked against
// the named contribution in the Victorian Parliament proof, including the
// unique HTML fragment. Keep an amended or replaced text out of this fallback.
const proofs = new Map<number, {
  speaker: string; chamber: string; date: string; entry: string; digest: string; decision?: string
}>([
  [1640222, { speaker: "David Southwick", chamber: 'vic_la', date: '2026-12-23', entry: '2145855009-37842#88',
    digest: '27e8023f4df66001f98ae4b4cc36797a676ebbecda0e1030a8828c36b77c1d12' }],
  [1640223, { speaker: "Ellen Sandell", chamber: 'vic_la', date: '2026-12-23', entry: '2145855009-37842#100',
    digest: 'a6d0e26bc89da3ffdc2b4859d271aef569708f6e1557fb1367780cce093b72e1' }],
  [1640224, { speaker: "Danny O’Brien", chamber: 'vic_la', date: '2026-12-23', entry: '2145855009-37842#110',
    digest: '40067bec02cd79873bea20934e49a7f60c0589d0931deb488923a42b4c3e99cb' }],
  [1640225, { speaker: "Campbell Gome", chamber: 'vic_la', date: '2026-12-23', entry: '2145855009-37842#1863',
    digest: 'f4c782090dbe7854958bd98fdd9ff2f5e1b8d5ce8026963aaff350dde4aa77e3' }],
  [1640226, { speaker: "Nick McGowan", chamber: 'vic_la', date: '2026-12-23', entry: '2145855009-37842#1794',
    digest: '98554706e28cc3f9c8eb1bef2d7a2886f193d94ce83a9c4907a47bf252235264' }],
  [1640227, { speaker: "Gabrielle Williams", chamber: 'vic_la', date: '2026-12-23', entry: '2145855009-37842#15',
    digest: 'e69656e6fecacbbed009372627ea17fe72619a40e16eb8f9f73b3daf6d26ca32' }],
  [1640228, { speaker: "Nicole Werner", chamber: 'vic_la', date: '2026-12-23', entry: '2145855009-37842#1813',
    digest: 'e6a0f52faa469462471fd554b474d2b41d141dc553459eae5e22110b617cb861' }],
  [1640229, { speaker: "Jess Wilson", chamber: 'vic_la', date: '2026-12-23', entry: '2145855009-37842#1771',
    digest: '728a8c610a55587d49714981c7050844adea653693d83f6793d5831d3eae855c' }],
  [1640230, { speaker: "Amelia Hamer", chamber: 'vic_la', date: '2026-12-23', entry: '2145855009-37842#1820',
    digest: '42a9fc43db9c81d2d47db92d9fa38e6ee152fc18e3bde500972a9959be2d55ce' }],
  [1640231, { speaker: "Frank Schiefler", chamber: 'vic_la', date: '2026-12-23', entry: '2145855009-37842#1861',
    digest: '0e9bc23e5c5ae4499324123c949cb921b848341f569b350801054cc155ed604e' }],
  [1640232, { speaker: "Paul Byrnes", chamber: 'vic_la', date: '2026-12-23', entry: '2145855009-37842#1831',
    digest: 'da10f5dbb996fa7a69f8a76944e3f95fe1a4640af6a146db75fbdc4192c28748' }],
  [1640233, { speaker: "Theo Zographos", chamber: 'vic_la', date: '2026-12-23', entry: '2145855009-37842#1821',
    digest: '726aa92a5334097e926fcd1a5cbf2243e05e2c99ac63515512d1e0bbc2885013',
    decision: 'Sitting suspended 12:59 pm until 2:01 pm.' }],
  [1640302, { speaker: "Maryam Nasim", chamber: 'vic_la', date: '2026-12-23', entry: '2145855009-37886#1843',
    digest: '900ad993643b37750ee82ded33a9e23df54d95578809e0a382dafbb6075bf787',
    decision: 'Members applauded.' }],
  [1640337, { speaker: "Sarah Mansfield", chamber: 'vic_lc', date: '2026-12-23', entry: '974425065-37474#1811',
    digest: '9c44626853cfa3c5f70392062d1fdd00a9a563db8d633b23f604b4573aaaad5a' }],
  [1640338, { speaker: "Ryan Batchelor", chamber: 'vic_lc', date: '2026-12-23', entry: '974425065-37474#1804',
    digest: '857bb84fc9fa2192746a1505504b1268543d0eaafe1f216558d2f10b4738fbcb' }],
  [1640339, { speaker: "Katherine Copsey", chamber: 'vic_lc', date: '2026-12-23', entry: '974425065-37474#1805',
    digest: 'c39d14433ec13a25e1e7549b01252db4bc5e03a58e2bb5ea20702be81cde73bb' }],
  [1640340, { speaker: "Mat Morgan", chamber: 'vic_lc', date: '2026-12-23', entry: '974425065-37474#1882',
    digest: '1b0a684a34fbdaf330afdf9d2d48628e7c0d88e04444362af6308d79afbaeb27' }],
  [1640341, { speaker: "Aiv Puglielli", chamber: 'vic_lc', date: '2026-12-23', entry: '974425065-37474#1795',
    digest: 'b23843f064ea9d302e93b4b683250d44ce5b7c59e0533e521c61f541db2a9dd4' }],
  [1640342, { speaker: "Sam Drummond", chamber: 'vic_lc', date: '2026-12-23', entry: '974425065-37474#1886',
    digest: '97ea7540572350b15926138827dd6ccdff3a993a52f1171516d0a6ea71178f97' }],
  [1640350, { speaker: "Sam Drummond", chamber: 'vic_lc', date: '2026-12-23', entry: '974425065-37476#1886',
    digest: '41e1e1531154ac14c49002e2e98d6152e42052843442de16817c7edeb722dffb' }],
  [1640352, { speaker: "Mark Nicholson", chamber: 'vic_lc', date: '2026-12-23', entry: '974425065-37476#1885',
    digest: '99b5755bb3e4d4bc39e6866e818c57656e7e30ec91f86926bc408bb51d8c452e',
    decision: 'Business interrupted pursuant to resolution of Council of 21 December.' }],
  [1640354, { speaker: "David Davis", chamber: 'vic_lc', date: '2026-12-23', entry: '974425065-37477#12',
    digest: '073340e7332eac91d577cb0d6492ef398c23975d2b9e479b71311da165804d68' }],
  [1640356, { speaker: "David Davis", chamber: 'vic_lc', date: '2026-12-23', entry: '974425065-37478#12',
    digest: 'fe515e9af1a73ae8993091109d39a738141eb23a11cdf22f56ff3a73ecd4ab16' }],
  [1640357, { speaker: "Georgie Crozier", chamber: 'vic_lc', date: '2026-12-23', entry: '974425065-37479#102',
    digest: 'ddd59a7035841029a4230e93e6fc7724f691ff7521c19f183e52d14b001a41a8' }],
  [1640359, { speaker: "David Davis", chamber: 'vic_lc', date: '2026-12-23', entry: '974425065-37480#12',
    digest: '3de2a1a96dda2ceee6bab17e5aef9b93d4fa7187cea5771f302429eb2cdf1c4f' }],
  [1640388, { speaker: "Mark Nicholson", chamber: 'vic_lc', date: '2026-12-23', entry: '974425065-37503#1885',
    digest: 'b210c43839c1afddf9d485d7ee8205447751fbc0096119c50b9db6f56e5cf76a' }],
  [1640390, { speaker: "Brittney Henderson", chamber: 'vic_lc', date: '2026-12-23', entry: '974425065-37503#1896',
    digest: '5685f187b18fdc9ac1d42c1c8a11c0ebd0d648c5b3d05e54d2e910678fabc5a1' }],
  [1640391, { speaker: "Xavier Boffa", chamber: 'vic_lc', date: '2026-12-23', entry: '974425065-37503#1893',
    digest: '1165e0d4cd1d23268315fc86e523b8a4cfefa1d51a6534fd73fa1afa1bd2de9c' }],
  [1640392, { speaker: "Ryan Batchelor", chamber: 'vic_lc', date: '2026-12-23', entry: '974425065-37503#1804',
    digest: '44f934c7e9e4c8540ed6d81a24e8d982f45343719298d70c5f7e36607ee746f9' }],
  [1640393, { speaker: "Anasina Gray-barberio", chamber: 'vic_lc', date: '2026-12-23', entry: '974425065-37503#1816',
    digest: '376880b64f32cab6f88667423ca84a88eba19e0f2d49e477f1c63bb852f23c9b' }],
  [1640394, { speaker: "Evan Mulholland", chamber: 'vic_lc', date: '2026-12-23', entry: '974425065-37503#1796',
    digest: '5e60b2fd72808bccf45e8ffec4fd6ce355c85a566051731c127e66a7169d2d8c',
    decision: 'Council divided on amendment:' }],
  [1640397, { speaker: "Colleen Harkin", chamber: 'vic_lc', date: '2026-12-23', entry: '974425065-37503#1891',
    digest: 'b7896494e9fe676bb39a51f4c27efa9048344668371f39a3a2c99dcc7061eed2' }],
  [1640399, { speaker: "Natalie Adams", chamber: 'vic_lc', date: '2026-12-23', entry: '974425065-37503#1883',
    digest: 'c8ba039ffb3f59718de01b355d337286ce70709359931e7ee2e03d2ee38fcc66' }],
  [1640400, { speaker: "Chris Burson", chamber: 'vic_lc', date: '2026-12-23', entry: '974425065-37503#1897',
    digest: 'ce442fce2c54aa99ee252741d8681d8d082f63bd9b16e09c43e8b2c37fa161a4' }],
  [1640401, { speaker: "David Davis", chamber: 'vic_lc', date: '2026-12-23', entry: '974425065-37503#12',
    digest: '0a247fc826ad583acb8541ee3b35bf2634f705ff4c0836dcc2bf188fccd8156b' }],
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
  // Some HTML wrappers end with a separately typeset procedural notice.
  // Preserve that text, but keep it out of the member's words and excerpts.
  const metadata = { source_url, proof: true }
  if (!row.decision) return { text, metadata }
  const spoken = beforeChamberDecision(text, row.decision)
  if (!spoken) return null
  return { text: spoken, metadata: { ...metadata, chamber_decision: row.decision, word_count: spoken.split(/\s+/).length } }
}
