// Read-time repairs to specific releases in the create-only index. Keep the source
// text and the stored record intact. Drop a repair once its upstream record agrees.
interface PressResource {
  id?: string
  slug?: string
  title?: string | null
  origin?: { collaborators?: string[]; url?: string; created?: string }
  usermetadata?: { classifications?: { labelset: string; label: string }[] }
  extra?: { metadata?: Record<string, unknown> }
}

// https://www.premier.vic.gov.au/celebrate-new-year-safely quotes two ministers.
// Only the original export missed the second one, whose portfolio contains a comma.
// Bind the correction to the exact Tide node and complete indexed text, including
// the headline. Never alter an issuer, a collaborator or a later attribution.
export const vicNewYearSlug = 'press-vic-celebrate-new-year-safely'
export function reviewedReleaseQuotes(resource: PressResource, bodyDigest: string) {
  const meta = resource.extra?.metadata
  const labels = resource.usermetadata?.classifications
  if (resource.slug !== vicNewYearSlug || resource.id !== 'd270dfa4c58444a3abb5c2334c262fbc' ||
      resource.title !== 'Celebrate the New Year safely — 2026-12-30' ||
      resource.origin?.url !== 'https://www.premier.vic.gov.au/celebrate-new-year-safely' ||
      resource.origin.collaborators?.length || meta?.nid !== 'd0819f73-c6c4-4c3d-8e24-013f52ab101a' ||
      meta.date !== '2026-12-30' || meta.headline !== 'Celebrate the New Year safely' ||
      meta.speaker_raw != null || meta.speaker_from != null || meta.role != null ||
      !Array.isArray(meta.speakers) || meta.speakers.length ||
      bodyDigest !== '88d5f32d81e88ce2eef0425513668fa56f049d77c1956623f6116eb075cf3d9a') return null
  for (const [key, value] of [['kind', 'press_release'], ['source', 'vic'], ['state', 'vic']]) {
    const matches = labels?.filter(c => c.labelset === key)
    if (matches?.length !== 1 || matches[0].label !== value) return null
  }
  const quotes = meta.quoted_speakers
  if (!Array.isArray(quotes) || quotes.length !== 1 || quotes[0]?.name !== 'Brad Battin' ||
      quotes[0].role !== 'Minister for Police and Emergency Services') return null
  return [...quotes, { name: 'David Southwick', role: 'Minister for Melbourne and Minister for Sport, Tourism and Major Events' }]
}

// On 26 Dec 2026 we compared the publisher's date on https://statements.qld.gov.au/
// with the embedded UTC datePublished and OPAX's public document dates. Each ID
// resolves to https://statements.qld.gov.au/statements/<id>. Pairs are the UTC
// day previously indexed and the Brisbane day printed by the publisher.
const queensland: Record<string, [string, string]> = {
  'press-qld-105972': ['2026-08-31', '2026-09-01'],
  'press-qld-105980': ['2026-09-01', '2026-09-02'],
  'press-qld-106037': ['2026-09-10', '2026-09-11'],
  'press-qld-106038': ['2026-09-10', '2026-09-11'],
  'press-qld-106051': ['2026-09-14', '2026-09-15'],
  'press-qld-106052': ['2026-09-14', '2026-09-15'],
  'press-qld-106059': ['2026-09-15', '2026-09-16'],
  'press-qld-106067': ['2026-09-16', '2026-09-17'],
  'press-qld-106070': ['2026-09-16', '2026-09-17'],
  'press-qld-106075': ['2026-09-17', '2026-09-18'],
  'press-qld-106091': ['2026-09-20', '2026-09-21'],
  'press-qld-106092': ['2026-09-21', '2026-09-22'],
  'press-qld-106096': ['2026-09-21', '2026-09-22'],
  'press-qld-106106': ['2026-09-22', '2026-09-23'],
  'press-qld-106107': ['2026-09-22', '2026-09-23'],
  'press-qld-106118': ['2026-09-23', '2026-09-24'],
  'press-qld-106125': ['2026-09-23', '2026-09-24'],
  'press-qld-106131': ['2026-09-24', '2026-09-25'],
  'press-qld-106155': ['2026-09-29', '2026-09-30'],
  'press-qld-106166': ['2026-09-30', '2026-10-01'],
  'press-qld-106195': ['2026-10-06', '2026-10-07'],
  'press-qld-106207': ['2026-10-08', '2026-10-09'],
  'press-qld-106215': ['2026-10-10', '2026-10-11'],
  'press-qld-106216': ['2026-10-11', '2026-10-12'],
  'press-qld-106217': ['2026-10-11', '2026-10-12'],
  'press-qld-106221': ['2026-10-12', '2026-10-13'],
  'press-qld-106223': ['2026-10-13', '2026-10-14'],
  'press-qld-106250': ['2026-10-18', '2026-10-19'],
  'press-qld-106289': ['2026-10-22', '2026-10-23'],
  'press-qld-106300': ['2026-10-25', '2026-10-26'],
  'press-qld-106323': ['2026-10-29', '2026-10-30'],
  'press-qld-106339': ['2026-11-02', '2026-11-03'],
  'press-qld-106346': ['2026-11-03', '2026-11-04'],
  'press-qld-106348': ['2026-11-03', '2026-11-04'],
  'press-qld-106353': ['2026-11-04', '2026-11-05'],
  'press-qld-106359': ['2026-11-04', '2026-11-05'],
  'press-qld-106362': ['2026-11-05', '2026-11-06'],
  'press-qld-106368': ['2026-11-08', '2026-11-09'],
  'press-qld-106376': ['2026-11-09', '2026-11-10'],
  'press-qld-106384': ['2026-11-09', '2026-11-10'],
  'press-qld-106388': ['2026-11-09', '2026-11-10'],
  'press-qld-106390': ['2026-11-09', '2026-11-10'],
  'press-qld-106395': ['2026-11-10', '2026-11-11'],
  'press-qld-106402': ['2026-11-11', '2026-11-12'],
  'press-qld-106403': ['2026-11-11', '2026-11-12'],
  'press-qld-106423': ['2026-11-12', '2026-11-13'],
  'press-qld-106426': ['2026-11-12', '2026-11-13'],
  'press-qld-106428': ['2026-11-12', '2026-11-13'],
  'press-qld-106431': ['2026-11-14', '2026-11-15'],
  'press-qld-106433': ['2026-11-15', '2026-11-16'],
  'press-qld-106472': ['2026-11-21', '2026-11-22'],
  'press-qld-106513': ['2026-11-25', '2026-11-26'],
  'press-qld-106516': ['2026-11-25', '2026-11-26'],
  'press-qld-106523': ['2026-11-29', '2026-11-30'],
  'press-qld-106532': ['2026-11-29', '2026-11-30'],
  'press-qld-106547': ['2026-12-01', '2026-12-02'],
  'press-qld-106548': ['2026-12-01', '2026-12-02'],
  'press-qld-106553': ['2026-12-03', '2026-12-04'],
  'press-qld-106562': ['2026-12-03', '2026-12-04'],
  'press-qld-106578': ['2026-12-07', '2026-12-08'],
  'press-qld-106581': ['2026-12-07', '2026-12-08'],
  'press-qld-106584': ['2026-12-07', '2026-12-08'],
  'press-qld-106597': ['2026-12-08', '2026-12-09'],
  'press-qld-106607': ['2026-12-09', '2026-12-10'],
  'press-qld-106627': ['2026-12-10', '2026-12-11'],
  'press-qld-106630': ['2026-12-10', '2026-12-11'],
  'press-qld-106641': ['2026-12-13', '2026-12-14'],
  'press-qld-106643': ['2026-12-13', '2026-12-14'],
  'press-qld-106646': ['2026-12-13', '2026-12-14'],
  'press-qld-106654': ['2026-12-14', '2026-12-15'],
  'press-qld-106672': ['2026-12-16', '2026-12-17'],
  'press-qld-106683': ['2026-12-17', '2026-12-18'],
  'press-qld-106688': ['2026-12-20', '2026-12-21'],
  'press-qld-106704': ['2026-12-21', '2026-12-22'],
}

// https://www.governor.vic.gov.au/november-2026 records Jess Wilson taking
// office on 30 November. The ministry followed on 4 December. Confirmed against
// https://www.premier.vic.gov.au/<slug> and its Tide feed on 26 December.
// Each entry records the publication date and, where present, the indexed speaker.
const victoria: Record<string, [string, string?]> = {
  'press-vic-aidans-law-passes-parliament': ['2026-12-24'],
  'press-vic-class-2026-celebrates-vce-results-milestone': ['2026-12-10', 'Brad Rowswell'],
  'press-vic-disaster-assistance-available-bushfire-affected-council-and-communities-victoria': ['2026-12-24', 'Kristy McBain'],
  'press-vic-expanded-royal-commission-get-bottom-labors-corrupted-big-build': ['2026-12-09'],
  'press-vic-experienced-leader-appointed-lead-department-first-nations-victoria': ['2026-12-20'],
  'press-vic-first-step-towards-scrapping-labors-gas-ban': ['2026-12-22'],
  'press-vic-fresh-start-victorian-public-service': ['2026-12-01'],
  'press-vic-new-liberal-and-nationals-team-ready-deliver-government-works': ['2026-12-03'],
  'press-vic-no-more-kid-gloves-youth-offenders': ['2026-12-24'],
  'press-vic-protecting-communities-labors-high-rise-towers': ['2026-12-20'],
  'press-vic-protecting-safety-our-workers': ['2026-12-24'],
  'press-vic-statement-hon-matthew-guy': ['2026-12-08'],
  'press-vic-statement-premier-0': ['2026-12-18', 'Ben Carroll'],
  'press-vic-strengthening-victorias-approach-cyber-security': ['2026-12-22'],
  'press-vic-tax-relief-victorian-families-and-businesses': ['2026-12-22'],
  'press-vic-wilson-government-announces-parliamentary-secretary-appointments': ['2026-12-15'],
  'press-vic-wilson-government-delivers-commitment-get-tough-crime-0': ['2026-12-22'],
  'press-vic-wilson-liberal-and-nationals-government-implement-remis-law': ['2026-12-08'],
  'press-vic-wilson-liberal-and-nationals-government-launches-srl-review': ['2026-12-06'],
}

const premierSlug = 'press-vic-statement-premier-0'
const premierTitle = 'Ben Carroll — Statement from the Premier — 2026-12-18'
// https://www.premier.vic.gov.au/statement-hon-matthew-guy names its issuer
// in the headline. The Tide page and indexed metadata share the same node ID.
const guySlug = 'press-vic-statement-hon-matthew-guy'
const guyHeadline = 'Statement from the Hon. Matthew Guy'
const guyTitle = guyHeadline + ' — 2026-12-08'

/** Recent listings may carry only the slug and full index title. */
export function correctedPressTitle(slug: string, title: string): string
export function correctedPressTitle(slug: string, title: string | null | undefined): string | null | undefined
export function correctedPressTitle(slug: string, title: string | null | undefined): string | null | undefined {
  if (!title || !slug.startsWith('press-')) return title
  if (slug === premierSlug && title === premierTitle) return title.replace('Ben Carroll', 'Jess Wilson')
  if (slug === guySlug && title === guyTitle) return 'Matthew Guy — ' + title
  const days = queensland[slug]
  return days && title.endsWith(' — ' + days[0]) ? title.slice(0, -10) + days[1] : title
}

/** Apply before resolving a speaker or projecting the raw KB record to public fields. */
export function correctPressResource<T extends PressResource>(slug: string, resource: T): T {
  if (!slug.startsWith('press-') || (resource.slug && resource.slug !== slug)) return resource
  const qld = queensland[slug]
  const vic = victoria[slug]
  if (!qld && !vic) return resource
  const { origin, usermetadata, extra, title } = resource
  const metadata = extra?.metadata
  const labels = usermetadata?.classifications
  if (!labels || !metadata || !origin || !title) return resource
  const source = qld ? 'qld' : 'vic'
  const label = (key: string) => {
    const matches = labels.filter(c => c.labelset === key)
    return matches.length > 1 ? null : matches[0]?.label
  }
  if (label('kind') !== 'press_release' || label('source') !== source || label('state') !== source) return resource

  if (qld) {
    const [before, day] = qld
    const nextTitle = correctedPressTitle(slug, title)
    if (metadata.date !== before || nextTitle === title ||
        origin.url !== 'https://statements.qld.gov.au/statements/' + slug.slice('press-qld-'.length)) return resource
    // Sync uses midnight on the publication day as the origin date. Retain
    // its wire format and leave independent timestamps untouched.
    const created = origin.created
    const nextOrigin = created && created.startsWith(before + 'T00:00:00')
      ? { ...origin, created: day + created.slice(10) } : origin
    return { ...resource, title: nextTitle, origin: nextOrigin, extra: { ...extra, metadata: { ...metadata, date: day } } }
  }

  const [day, speaker] = vic
  const collaborators = origin.collaborators ?? []
  if (origin.url !== 'https://www.premier.vic.gov.au/' + slug.slice('press-vic-'.length) ||
      metadata.date !== day || !title.endsWith(' — ' + day) || label('government') !== 'Carroll (Labor)' ||
      collaborators.length !== (speaker ? 1 : 0) || collaborators[0] !== speaker ||
      label('party') !== (speaker ? 'Labor' : undefined)) return resource
  const premier = slug === premierSlug
  if (premier && (title !== premierTitle || metadata.speaker_from !== 'title' || metadata.role !== 'Premier')) return resource
  const guy = slug === guySlug && title === guyTitle && metadata.headline === guyHeadline &&
    metadata.nid === '72e1e1e6-7915-4745-a71e-7f3621829fc0' && metadata.speaker_from == null &&
    metadata.speaker_raw == null && metadata.role == null && Array.isArray(metadata.speakers) && !metadata.speakers.length
  const issuer = premier ? 'Jess Wilson' : guy ? 'Matthew Guy' : null

  // These Labor labels were inferred from the outgoing state government.
  // A coalition does not establish any individual signatory's party.
  const classifications = labels.filter(c => c.labelset !== 'party').map(c =>
    c.labelset === 'government' ? { ...c, label: 'Wilson (Coalition)' } : c)
  return {
    ...resource,
    ...(issuer ? { title: correctedPressTitle(slug, title), origin: { ...origin, collaborators: [issuer] } } : {}),
    ...(guy ? { extra: { ...extra, metadata: { ...metadata, speaker_from: 'title', speaker_raw: issuer } } } : {}),
    usermetadata: { ...usermetadata, classifications },
  }
}

// The create-only index still selects by the old UTC day. At the start of
// a date range admit Queensland statements from that day as candidates.
// Callers must check the corrected publication day before presenting a hit.
const priorDay = new Map(Object.values(queensland).map(([old, day]) => [day, old]))
export function pressCreatedFilter(created: { prop: string; since?: string; until?: string }) {
  const old = created.since && priorDay.get(created.since.slice(0, 10))
  if (!old) return created
  return { or: [created, { and: [
    { prop: 'label', labelset: 'kind', label: 'press_release' },
    { prop: 'label', labelset: 'source', label: 'qld' },
    { prop: 'created', since: old + 'T00:00:00Z', until: old + 'T23:59:59Z' },
  ] }] }
}
