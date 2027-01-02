import {
  array,
  boolean,
  count,
  date,
  invalid,
  matching,
  nonempty,
  nullable,
  number,
  object,
  optional,
  shape,
  text,
  type Decoded,
} from '../../api/validation';
import { decodeElectionState } from './state';
import { ApiError } from '../../api/errors';

const literal =
  <T extends string | number>(...values: T[]) =>
  (v: unknown): T =>
    values.includes(v as T) ? (v as T) : invalid();
const version = literal(1);
export const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const slug = matching(slugPattern);
const path = matching(/^\/(?!\/)[^\s?#]*$/);
const https = (v: unknown) => {
  const s = nonempty(v);
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' || u.username || u.password) invalid();
  } catch {
    invalid();
  }
  return s;
};
const day = (v: unknown) => {
  const s = date(v);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : invalid();
};
const instant = (v: unknown) => {
  const s = nonempty(v);
  return /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(s) && Number.isFinite(Date.parse(s))
    ? s
    : invalid();
};
const percent = (v: unknown) => {
  const n = number(v);
  return n >= 0 && n <= 100 ? n : invalid();
};
const link = shape({ label: nonempty, url: https });
const named = { name: nonempty, party: nullable(nonempty) };
// Council groups are an additive contract field. Older responses omit them;
// ungrouped candidates may carry null or an empty string.
const optionalNullableText = (v: unknown) =>
  v === undefined ? undefined : nullable(text)(v);
const candidate = shape({
  ...named,
  group: optionalNullableText,
  group_name: optionalNullableText,
});
const contestFields = {
  date: day,
  kind: literal('general', 'by-election', 'supplementary'),
  party: nonempty,
  margin: percent,
};
const contestRow = shape(contestFields);
const contest = shape({
  ...contestFields,
  share: percent,
  against: nonempty,
  against_share: percent,
  url: https,
});
// Current declared results are separate from the historical 2022/by-election
// records. Keep the portal's date, source, preference and margin constraints.
// The final VEC directory uses a different path from the earlier results.
// Match the exact index or the named district, as the portal does.
export const vecIndex = 'https://www.vec.vic.gov.au/results/2026-results';
export const decodeDeclarations = shape({
  election_day: literal('2026-11-28'),
  fetched: day,
  source: literal('Victorian Electoral Commission'),
  licence: literal('CC BY 4.0 (https://vec.vic.gov.au/legal)'),
  index: literal(vecIndex),
  seats: object,
});
const declarationRow = shape({
  members: array(shape({ name: nonempty, party: nonempty })),
  url: https,
  chamber: literal('vic_la', 'vic_lc'),
});

// A declaration describes the election, never the current roster. Bind it to
// the guide by chamber and canonical seat, then reconcile the district count.
export function declarationFor(
  data: Decoded<typeof decodeDeclarations>,
  seat: SeatDetail,
  today: string,
  result?: Contest,
) {
  if (data.fetched < data.election_day || data.fetched > today) return null;
  const district = seat.kind === 'district';
  const chamber = district ? 'la' : 'lc';
  const area = seat.name.replaceAll(' ', '-');
  if (
    area.toLowerCase() !== seat.slug ||
    seat.electorate_url !==
      `/subject/electorate/vic-vic-${chamber}-vic-${seat.slug}`
  )
    return null;
  const path = district
    ? `district-election-page/results-by-district/${area}-District-results`
    : `region-election-page/region-summary-page/${area}-Region-results`;
  try {
    const raw = object(data.seats[seat.name]);
    const row = declarationRow(raw);
    const names = new Set(row.members.map((m) => m.name.trim().toLowerCase()));
    if (
      row.chamber !== `vic_${chamber}` ||
      row.url !== `${vecIndex}/${path}` ||
      row.members.length !== (district ? 1 : 5) ||
      names.size !== row.members.length
    )
      return null;
    if (district) {
      const votes = count(raw.votes),
        other = count(raw.against_votes);
      if (
        !result ||
        result.date !== data.election_day ||
        result.kind !== 'general' ||
        result.url !== row.url ||
        result.party !== row.members[0]!.party ||
        result.against !== raw.against ||
        result.share !== raw.share ||
        result.against_share !== raw.against_share ||
        votes <= other ||
        Math.abs((100 * votes) / (votes + other) - result.share) > 0.00501 ||
        Math.abs(result.share + result.against_share - 100) > 0.01
      )
        return null;
    }
    return row;
  } catch (error) {
    if (error instanceof ApiError) return null;
    throw error;
  }
}
const currentContest = (v: unknown, district: string) => {
  const r = contest(v);
  const u = new URL(r.url);
  if (
    r.date < '2026-11-28' ||
    !['general', 'supplementary'].includes(r.kind) ||
    u.origin !== 'https://www.vec.vic.gov.au' ||
    !(
      r.url ===
        `${vecIndex}/district-election-page/results-by-district/${district.replaceAll(' ', '-')}-District-results` ||
      u.pathname.startsWith(
        '/results/state-election-results/2026-state-election-results',
      ) ||
      (r.kind === 'supplementary' &&
        u.pathname.startsWith(
          '/results/state-election-results/state-by-elections-timeline/',
        ))
    ) ||
    r.share <= 50 ||
    Math.abs(r.share + r.against_share - 100) >= 0.05 ||
    Math.abs(r.margin - (r.share - 50)) >= 0.011
  )
    invalid();
  return r;
};
const currentResults = shape({
  election_day: literal('2026-11-28'),
  fetched: day,
  status: literal('partial', 'final'),
  url: https,
  districts: array((value) => {
    const row = object(value);
    const name = nonempty(row.name);
    return { name, result: currentContest(row.result, name) };
  }),
});
export const decodeDistrictRow = shape({
  kind: literal('district'),
  slug,
  name: nonempty,
  region: nonempty,
  electorate_url: path,
  member: shape(named),
  result: nullable(contestRow),
  candidates: count,
});
export const decodeRegionRow = shape({
  kind: literal('region'),
  slug,
  name: nonempty,
  electorate_url: path,
  members: array(shape(named)),
  districts: count,
  candidates: count,
});
const keyDate = shape({
  id: literal(
    'enrolment',
    'caretaker',
    'nominations',
    'postal',
    'early',
    'election_day',
  ),
  label: nonempty,
  when: nonempty,
  passes_at: nullable(instant),
  passed_label: nullable(nonempty),
  passed_when: nullable(nonempty),
  link: nullable(link),
});
const notice = (v: unknown) =>
  v == null
    ? null
    : shape({
        text: (s) => {
          const t = nonempty(s);
          return t.length <= 200 ? t : invalid();
        },
        link: nullable(link),
      })(v);
const overview = shape({
  schema_version: version,
  state: decodeElectionState,
  title: nonempty,
  web_url: https,
  updated: day,
  election_day: day,
  polls_open: instant,
  polls_close: instant,
  term_start: day,
  term_end: day,
  key_dates: array(keyDate),
  notice,
  candidates_published: nullable(day),
  results_fetched: day,
  roster_date: day,
  districts: array(decodeDistrictRow),
  regions: array(decodeRegionRow),
  sources: shape({
    election: https,
    voting: https,
    enrolment: https,
    address: https,
    results: https,
    licence: https,
  }),
  about: nonempty,
  methods_url: https,
  authorisation: nonempty,
  corrections: shape({
    email: matching(/^[^\s@]+@[^\s@]+\.[^\s@]+$/),
    response: nonempty,
  }),
});
export const decodeOverview = (v: unknown) => {
  const o = overview(v);
  // Current results are optional enrichment. Reject the whole results batch
  // on any invalid row, without losing the overview's dates and records.
  try {
    const r = optional(currentResults)(object(v).current_results);
    if (r) {
      const u = new URL(r.url);
      if (
        r.election_day !== o.election_day ||
        r.fetched < r.election_day ||
        u.origin !== 'https://www.vec.vic.gov.au' ||
        (r.url !== vecIndex &&
          !u.pathname.startsWith(
            '/results/state-election-results/2026-state-election-results',
          )) ||
        r.districts.length > o.districts.length ||
        (r.status === 'final' && r.districts.length !== o.districts.length) ||
        new Set(r.districts.map((d) => d.name)).size !== r.districts.length ||
        r.districts.some(
          (d) =>
            !o.districts.some((s) => s.name === d.name) ||
            d.result.date > r.fetched,
        )
      )
        invalid();
    }
    return { ...o, current_results: r };
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== 'invalid-data')
      throw error;
    return { ...o, current_results: undefined };
  }
};
const memberRef = { ...named, slug, href: path };
const member = shape({
  ...memberRef,
  source_url: https,
  speeches: nullable(
    shape({ count, first: count, last: count, within_term: boolean }),
  ),
  speech_gap: nullable(nonempty),
  votes: nullable(shape({ count, ayes: count, noes: count })),
  recent_votes: (v) => {
    const votes = array(
      shape({
        date: day,
        title: nonempty,
        href: path,
        vote: nonempty,
        source_url: https,
      }),
    )(v);
    return votes.length <= 3 ? votes : invalid();
  },
});
/** Invalid data reads as missing; any other error still throws. */
const invalidAsMissing =
  <T>(decode: (v: unknown) => T) =>
  (v: unknown): T | undefined => {
    try {
      return decode(v);
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== 'invalid-data')
        throw error;
      return undefined;
    }
  };
const seat = shape({
  schema_version: version,
  state: decodeElectionState,
  updated: day,
  kind: literal('district', 'region'),
  slug,
  name: nonempty,
  web_url: https,
  source_url: https,
  electorate_url: path,
  roster_date: day,
  formerly: nullable(nonempty),
  created: boolean,
  boundary_note: nullable(nonempty),
  region: nullable(
    shape({ slug, name: nonempty, members: array(shape(memberRef)) }),
  ),
  districts: array(decodeDistrictRow),
  result: nullable(shape({ general: contest, since: nullable(contest) })),
  candidates: nullable(
    shape({ published: day, url: https, list: array(candidate) }),
  ),
  members: array(member),
  results_fetched: day,
  speech_updated: day,
  division_start: nullable(day),
  division_end: day,
});
export const decodeSeat = (v: unknown) => {
  const s = seat(v);
  if (!s.members.length || (s.kind === 'region' && s.result !== null))
    invalid();
  // Current results are optional enrichment, as on the overview. A bad
  // result must not hide the seat's members and historical records. They are
  // district contests: a region has none, so anything sent with one is dropped.
  const current_result =
    s.kind === 'district'
      ? invalidAsMissing(optional((value) => currentContest(value, s.name)))(
          object(v).current_result,
        )
      : undefined;
  return { ...s, current_result };
};
const findSeat = (v: unknown) => {
  const o = object(v);
  return {
    ...(o.kind === 'district' ? decodeDistrictRow(v) : decodeRegionRow(v)),
    share: nullable(percent)(o.share),
  };
};
export const decodeFind = shape({
  schema_version: version,
  q: nonempty,
  places_searched: boolean,
  hits: (v) => {
    const hits = array(
      shape({
        name: nonempty,
        kind: literal(
          'District',
          'Region',
          'Member',
          'Suburb',
          'Postcode',
          'Council area',
        ),
        seats: array(findSeat),
      }),
    )(v);
    return hits.length <= 8 ? hits : invalid();
  },
  split: boolean,
  empty: nullable(literal('postcode', 'place')),
  address_url: https,
  attribution: text,
  note: text,
});
export type Overview = Decoded<typeof decodeOverview>;
export type SeatDetail = Decoded<typeof decodeSeat>;
export type District = Decoded<typeof decodeDistrictRow>;
export type Region = Decoded<typeof decodeRegionRow>;
export type FindResponse = Decoded<typeof decodeFind>;
export type KeyDate = Overview['key_dates'][number];
export type Contest = NonNullable<SeatDetail['result']>['general'];
export type Member = SeatDetail['members'][number];
