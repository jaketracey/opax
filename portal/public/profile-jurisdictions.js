const parliaments = {federal:'Federal',nsw:'New South Wales',vic:'Victoria',qld:'Queensland',sa:'South Australia',wa:'Western Australia',tas:'Tasmania',act:'ACT',nt:'Northern Territory'};
const houses = {representatives:'House of Representatives',senate:'Senate',assembly:'Legislative Assembly',council:'Legislative Council',nsw_la:'Legislative Assembly',nsw_lc:'Legislative Council',vic_la:'Legislative Assembly',vic_lc:'Legislative Council',qld_la:'Legislative Assembly',sa_ha:'House of Assembly',sa_lc:'Legislative Council',wa_la:'Legislative Assembly',wa_lc:'Legislative Council',tas_ha:'House of Assembly',tas_lc:'Legislative Council',act_la:'Legislative Assembly',nt_la:'Legislative Assembly'};
export function profileJurisdictions(person) {
  const jurisdictions = [...new Set(person?.states || [])].map(id=>({id,label:parliaments[id]||id}));
  const chambers = [...new Set((person?.chambers || []).filter(c=>!c.includes('committee')))].map(c=>houses[c]||c.replaceAll('_',' '));
  const seats = (person?.representation || []).filter(r=>person.states.includes(r.jurisdiction)&&person.chambers.includes(r.chamber)&&r.electorate);
  // A recorded seat with an end date is one they have left for another (Ryan Batchelor, Southern Metropolitan to
  // North-Eastern Metropolitan): named as earlier, never beside the seat they hold.
  return {jurisdictions,chambers,representations:seats.filter(r=>!r.end),earlier:seats.filter(r=>r.end)};
}

/** The seats left for another in a house they still sit in: a house they have left says "formerly" itself (profileHouses). */
export function earlierSeats(person) {
  const {representations,earlier} = profileJurisdictions({states:[],chambers:[],...person});
  return earlier.filter(r=>representations.some(s=>s.chamber===r.chamber)).map(r=>r.electorate);
}

/** Each house in the record as one fact with its parliament ("Senate, Federal"),
 *  so the person header can wrap a house and its parliament together, and whether
 *  the roster shows a sitting member in it now:
 *  - 'current': a verified current seat (`seatsNow`, the electorate reference) is in
 *    that house; or, with no verified seat, a dated service record there is still open.
 *  - 'former': the member sits in another house now.
 *  - 'unknown': a sitting member with several houses and nothing saying which is
 *    current. The header leaves such a house out, so a former house is never shown unmarked.
 *  - '': not a sitting member, or a sitting member's only house. */
export function profileHouses(person, seatsNow = []) {
  const states = [...new Set(person?.states || [])];
  const stateOnly = states.filter(s => s !== 'federal');
  const parliamentOf = chamber => chamber === 'senate' || chamber === 'representatives' ? 'federal'
    : chamber.includes('_') && parliaments[chamber.split('_')[0]] ? chamber.split('_')[0]
    : stateOnly.length === 1 ? stateOnly[0] : '';
  const sitting = Boolean(person?.current);
  const seats = sitting ? seatsNow.filter(s => s?.chamber) : [];
  const open = sitting && !seats.length ? profileAffiliations(person).filter(r => !r.end) : [];
  const now = new Set([...seats, ...open].map(s => s.chamber));
  // With nothing else dated, a house whose every recorded seat has ended is one they have left.
  const recorded = person?.representation || [];
  const left = chamber => recorded.some(r => r.chamber === chamber) && recorded.every(r => r.chamber !== chamber || r.end) && recorded.some(r => !r.end);
  const ids = [...new Set([...seats.map(s => s.chamber), ...(person?.chambers || [])].filter(c => !c.includes('committee')))];
  const rows = ids.map(chamber => {
    const jurisdiction = seats.find(s => s.chamber === chamber)?.jurisdiction || parliamentOf(chamber);
    const house = houses[chamber] || chamber.replaceAll('_', ' ');
    return {chamber, jurisdiction, house, label: jurisdiction ? `${house}, ${parliaments[jurisdiction] || jurisdiction}` : house,
      status: now.size ? (now.has(chamber) ? 'current' : 'former') : left(chamber) ? 'former' : sitting && ids.length > 1 ? 'unknown' : ''};
  });
  const order = {current: 0, '': 0, unknown: 0, former: 1};
  rows.sort((a, b) => order[a.status] - order[b.status]);
  const paired = new Set(rows.filter(r => r.status !== 'unknown').map(r => r.jurisdiction));
  return {rows, parliamentsOnly: states.filter(s => !paired.has(s)).map(s => parliaments[s] || s)};
}

export function profileAffiliations(person) {
  return (person?.affiliations || []).filter(r => r.electorate && r.start &&
    person.states?.includes(r.jurisdiction) && person.chambers?.includes(r.chamber))
    .map(r => ({...r, jurisdictionLabel: parliaments[r.jurisdiction] || r.jurisdiction,
      chamberLabel: houses[r.chamber] || r.chamber}));
}

// Editorial pilot, identical for readers and crawlers. Only the reviewed full
// roster identities qualify. In particular, “Higginson” is another record.
// The links below are the parliamentary biographies behind the service dates.
export function profileLead(person) {
  if (!person || person.speech_scope || person.roster_only || person.speech_count_basis || !(person.speeches > 0)) return null;
  if (person.name === 'Sue Higginson' && !person.pid &&
      person.states?.length === 1 && person.states[0] === 'nsw' &&
      person.chambers?.length === 1 && person.chambers[0] === 'nsw_lc') {
    return {
      title: 'Sue Higginson · NSW Legislative Council speeches · OPAX',
      description: 'Sue Higginson joined the NSW Legislative Council in May 2022. Read her speeches in Hansard and follow the debates.',
      href: 'https://www.parliament.nsw.gov.au/members-and-electorates/members-and-ministers/members-details?memberId=2268',
      label: 'NSW Parliament profile',
    };
  }
  if (!person.current || !person.states?.includes('federal')) return null;
  const holds = (chamber, seat) => person.chambers?.includes(chamber) && person.representation?.some(r =>
    r.jurisdiction === 'federal' && r.chamber === chamber && r.electorate === seat);
  const profile = (id, title, description) => ({
    title, description, label: 'Australian Parliament profile',
    href: 'https://www.aph.gov.au/Senators_and_Members/Parliamentarian?MPID=' + id,
  });
  if (person.pid === '10887' && person.name === 'Peter Khalil' && holds('representatives', 'Wills'))
    return profile('101351', 'Peter Khalil MP for Wills · Speeches and votes · OPAX',
      'Peter Khalil entered the House of Representatives for Wills in 2016. Read his speeches and see how he voted on federal bills.');
  if (person.pid === '11007' && person.name === 'Fatima Payman' && holds('senate', 'Western Australia'))
    return profile('300707', 'Fatima Payman, Senator for WA · Speeches and votes · OPAX',
      'Western Australia elected Fatima Payman to the Senate in 2022. Read her speeches and check her votes on federal bills.');
  if (person.pid === '10912' && person.name === 'Mehreen Faruqi' && holds('senate', 'New South Wales') &&
      person.states.includes('nsw') && person.chambers.includes('nsw_lc'))
    return profile('250362', 'Mehreen Faruqi, Senator for NSW · Speeches and votes · OPAX',
      'Mehreen Faruqi served in the NSW Legislative Council before joining the Senate in 2018. Compare her speeches with her votes on federal bills.');
  // A related read only. This member keeps his usual search title and summary.
  if (person.pid === '10969' && person.name === 'Henry Pike' && holds('representatives', 'Bowman'))
    return {href: '/explainers/henry-pike-negative-gearing', label: 'What did Henry Pike say about negative gearing in 2024 and 2026?'};
  return null;
}

export function profileLeadHTML(lead, esc) {
  if (!lead) return '';
  const text = lead.description ? esc(lead.description) + ' ' : '';
  return `<p class="profile-lead">${text}<a href="${esc(lead.href)}">${esc(lead.label)}</a></p>`;
}
