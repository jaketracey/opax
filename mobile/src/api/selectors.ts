import {
  billDedupeDivisions,
  billDisplay,
  billFoldText,
  billName,
  billNoteLinks,
  billNoteText,
  billQuestionParts,
  billSourceLabel,
  billSplits,
  billStage,
} from './bill-transforms';
import { billEnding, billStatusLabel } from './bill-status';
import { outcomeWord } from '../features/bills/divisions';
import type {
  AppEdition,
  BillDetail,
  BillIndex,
  Corpus,
  EditionKind,
  ElectorateDetail,
  ElectorateIndex,
  ExpenseCategories,
  Expenses,
  InterestDetail,
  InterestIndex,
  Manifest,
  Pay,
  PeopleCatalog,
  PhotoCredits,
  PhotoPeople,
  RecentInterests,
  Roster,
  Slugs,
  Votes,
} from './catalog-decoders';
import { ApiError } from './errors';
import { isPartialCatalog } from './validation';
import {
  interestKey,
  nameKey,
  nameValues,
  personId,
  personSlug,
  rosterId,
  type PersonId,
} from './ids';
import {
  partyReceiptsFor,
  personPartyFor,
  receiptParties,
} from './party-transforms';
import {
  joinPerson,
  namedRosterRow,
  numericPersonId,
  personSlugForResult,
  rosterChambersFor,
  rosterRowFor,
  type PersonProfile,
} from './person-identity';
import {
  billTitleIndex,
  expenseBenchmarks,
  payNameKey,
  payPersonRecord,
  titleKey,
  voteBillKey,
  voteTotals,
} from './transforms';

export interface Provenance {
  label: string;
  url: string;
  licence?: string;
}
export interface Block<T> {
  /** 'unlinked': records may exist, but none joins this identity safely. */
  status: 'ready' | 'missing' | 'error' | 'loading' | 'unlinked';
  data: T | null;
  asAt: string | null;
  sources: Provenance[];
  stale: boolean;
  partial?: boolean;
  staleReason?: 'unreadable' | 'unavailable';
  savedAt: number | null;
  error?: ApiError;
}
const block = <T>(
  data: T | null,
  asAt: string | null,
  sources: Provenance[] = [],
): Block<T> => ({
  status: data === null ? 'missing' : 'ready',
  data,
  asAt,
  sources,
  stale: false,
  savedAt: null,
});
/** Shared catalog citations for selectors and loader provenance. */
export const catalogSources = {
  people: { label: 'OPAX parliamentary roster', url: '/subject/person' },
  electorates: { label: 'OPAX electorate release', url: '/subject/electorate' },
  bills: {
    label: 'ParlInfo bill records',
    url: 'https://parlinfo.aph.gov.au/',
  },
} satisfies Record<string, Provenance>;
export function suggestionProvenanceFor(
  dates: Record<keyof typeof catalogSources, string | null>,
) {
  const ready = (asAt: string | null, source: Provenance): Block<null> => ({
    ...block(null, asAt, [source]),
    status: 'ready',
  });
  return {
    people: ready(dates.people, catalogSources.people),
    electorates: ready(dates.electorates, catalogSources.electorates),
    bills: ready(dates.bills, catalogSources.bills),
  };
}
export type SearchIdentityCatalogs = Pick<
  ProfileCatalogs,
  'roster' | 'manifest'
> &
  Partial<Pick<ProfileCatalogs, 'slugs' | 'people'>>;
/** Search and the profile header resolve the exact same dated identity. */
export function searchPersonFor(
  slug: string,
  catalogs: SearchIdentityCatalogs,
) {
  if (!catalogs.slugs || !catalogs.people) return null;
  try {
    const identity = joinPerson(
      slug,
      catalogs.slugs,
      catalogs.roster,
      catalogs.people,
      catalogs.manifest,
    );
    const row = identity.rosterRow;
    return {
      name: identity.name,
      party: identity.party ?? undefined,
      partyStatus: identity.partyStatus,
      formerly: identity.formerly,
      representation: identity.seats.length
        ? identity.seats.map((seat) => ({
            electorate: seat.name,
            chamber: seat.chamber,
            jurisdiction: seat.jurisdiction,
            state: row?.representation?.find(
              (r) =>
                nameKey(r.electorate) === nameKey(seat.name) &&
                r.chamber === seat.chamber,
            )?.state,
            current: seat.current,
          }))
        : (row?.representation ?? [])
            .filter((r) => r.chamber !== 'senate_committee')
            // Roster representation does not establish whether a seat ended.
            .map((r) => ({ ...r, current: undefined })),
      chambers: rosterChambersFor(
        row ? { ...row, name: identity.name } : undefined,
      ),
      states: row?.states ?? [],
    };
  } catch {
    // Conflicting or missing identities show a name without affiliation/place.
    return null;
  }
}
export function rosterIdentityFor(
  row: Roster['people'][number],
  catalogs: SearchIdentityCatalogs,
) {
  if (!catalogs.slugs || !catalogs.people) return null;
  const candidates = Object.entries(catalogs.slugs.slugs).filter(
    ([, name]) => nameKey(name) === nameKey(row.name),
  );
  return candidates.length === 1
    ? searchPersonFor(candidates[0]![0], catalogs)
    : null;
}
export interface ProfileCatalogs {
  manifest: Manifest;
  roster: Roster;
  slugs: Slugs;
  people: PeopleCatalog;
  votes?: Votes;
  bills?: BillIndex;
  interestIndex?: InterestIndex;
  interest?: InterestDetail;
  pay?: Pay;
  expenses?: Expenses;
  expenseCategories?: ExpenseCategories;
  photoPeople?: PhotoPeople;
  photoCredits?: PhotoCredits;
}
export function fullPortraitName(name: string): boolean {
  const words = name.trim().split(/\s+/);
  // Roster entries such as "SM Fentiman" use unpunctuated initials.
  return (
    words.length >= 2 &&
    !/^[\p{Lu}]{2,3}$/u.test(words[0]!) &&
    /^[\p{L}][\p{L}'’ʼ-]+$/u.test(words[0]!) &&
    words[0]!.replace(/[^\p{L}]/gu, '').length >= 2
  );
}
const photoPolicy = 'https://www.aph.gov.au/Help/Disclaimer_Privacy_Copyright';
/**
 * Store decision (6 Oct): Commons files under CC BY or CC BY-SA (any version,
 * ported or not), CC0 or public domain only. GFDL and "copyrighted free use"
 * files are left out by their recorded licence, whatever their name key.
 */
export function commonsLicenceShown(licence: string): boolean {
  return /^(?:CC BY(?:-SA)? [1-4]\.\d(?: [a-z]{2})?|CC0|Public domain)$/i.test(
    licence.trim(),
  );
}
// The directory index asks once per slug; one key set per decoded photo map
// keeps that linear rather than scanning every value for each person.
const portraitKeySets = new WeakMap<PhotoPeople, Set<string>>();
function portraitKeys(people: PhotoPeople): Set<string> {
  let keys = portraitKeySets.get(people);
  if (!keys)
    portraitKeySets.set(people, (keys = new Set(Object.values(people))));
  return keys;
}
export function portraitFor(
  names: string[],
  people: PhotoPeople,
  credits: PhotoCredits,
  id?: string,
) {
  names = names.filter(fullPortraitName);
  if (!names.length) return null;
  const exact = names.flatMap((name) => {
    const key = name.trim().toLowerCase();
    return Object.hasOwn(people, key) ? [people[key]!] : [];
  });
  // Distinct exact spellings can refer to distinct photos. A folded spelling
  // is only evidence when none of the supplied full names has an exact key.
  const keys = [...new Set(exact.length ? exact : nameValues(people, names))];
  const official = id && /^\d+$/.test(id) && portraitKeys(people).has(id);
  if (keys.length > 1 && !official)
    throw new ApiError('invalid-data', 'The portrait identity needs review.');
  const key = official ? (id as import('./ids').PortraitKey) : keys[0];
  if (id && key && /^\d+$/.test(key) && key !== id) return null;
  if (!key) return null;
  if (/^\d+$/.test(key))
    return {
      key,
      path: `/photos/${key}.webp`,
      credit: 'Official portrait',
      licence: 'CC BY-NC-ND 4.0',
      licenceURL: 'https://creativecommons.org/licenses/by-nc-nd/4.0/',
      sourceURL: photoPolicy,
      attribution: '',
      display: 'website-file' as const,
      notice:
        'Official portrait: display, offline copies and further crops need review against the non-commercial, no-derivatives terms.',
    };
  const c = credits[key];
  if (!c || !commonsLicenceShown(c.licence)) return null;
  // Preserve the web's per-file terms; app-distribution rights remain decision 13.
  return {
    key,
    path: `/photos/${key}.webp`,
    credit: c.artist || c.credit || 'author not recorded',
    licence: c.licence,
    licenceURL: c.licence_url || c.page,
    sourceURL: c.page,
    attribution: c.attribution,
    display: 'website-file' as const,
    notice: /BY-SA/.test(c.licence)
      ? 'The existing crop is offered under the same share-alike licence. Preserve attribution and licence links.'
      : 'Preserve attribution and licence links; use the existing portrait without a new crop.',
  };
}
function unique<T>(rows: T[], label: string): T | undefined {
  if (rows.length > 1)
    throw new ApiError('invalid-data', `${label} identity needs review.`);
  return rows[0];
}
// The directory's spellings by exact and folded name, in directory order.
// profileFor runs once per person when Search and the directories build their
// member lists; scanning every slug for each person was quadratic.
const slugNameIndexes = new WeakMap<
  Slugs,
  { exact: Map<string, string[]>; folded: Map<string, string[]> }
>();
const foldedProfileName = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’‘ʼ`']/g, '');
// Release rows by person_id, in file order, for the same per-person loop.
const releaseRowIndexes = new WeakMap<
  PeopleCatalog,
  Map<string, PeopleCatalog['people']>
>();
function releaseRowsById(people: PeopleCatalog) {
  let index = releaseRowIndexes.get(people);
  if (!index) {
    index = new Map();
    for (const row of people.people)
      index.set(row.person_id, [...(index.get(row.person_id) ?? []), row]);
    releaseRowIndexes.set(people, index);
  }
  return index;
}
function slugNameIndex(slugs: Slugs) {
  let index = slugNameIndexes.get(slugs);
  if (!index) {
    index = { exact: new Map(), folded: new Map() };
    for (const [slug, name] of Object.entries(slugs.slugs)) {
      index.exact.set(name, [...(index.exact.get(name) ?? []), slug]);
      const key = foldedProfileName(name);
      index.folded.set(key, [...(index.folded.get(key) ?? []), slug]);
    }
    slugNameIndexes.set(slugs, index);
  }
  return index;
}
export function profileFor(id: PersonId, catalogs: ProfileCatalogs) {
  const { people, roster, slugs, manifest } = catalogs;
  const errors: Record<string, ApiError> = {};
  if (people.meta.release_id !== manifest.release_id)
    throw new ApiError(
      'invalid-data',
      'The people records are out of step. Try again shortly.',
    );
  const canonicalId = personId(id);
  const p = unique(releaseRowsById(people).get(canonicalId) ?? [], 'Person');
  if (!p)
    throw new ApiError(
      'not-found',
      'This person is not in the electorate release.',
    );
  const names = [p.name, ...p.aliases];
  const folded = foldedProfileName;
  let slug: string | undefined;
  const slugNames = slugNameIndex(slugs);
  for (const name of names) {
    const exact = slugNames.exact.get(name) ?? [];
    const matches = exact.length
      ? exact
      : (slugNames.folded.get(folded(name)) ?? []);
    if (matches.length) {
      slug = unique(matches, 'Slug');
      break;
    }
  }
  if (!slug)
    throw new ApiError(
      'not-found',
      'This person is not in the public directory.',
    );
  const row = rosterRowFor(
    [p.name, slugs.slugs[slug]!, ...p.aliases],
    roster,
    p.legacy_person_id,
  );
  const namedRow = namedRosterRow(
    [slugs.slugs[slug]!, p.name, ...p.aliases],
    roster,
  );
  names.push(slugs.slugs[slug]!, ...(row ? [row.name] : []));
  // Surname stubs can index another person or a different historical photo.
  // Keep them for ID resolution, never for a profile's catalog name lookups.
  names.splice(
    0,
    names.length,
    ...names.filter((name) => name.trim().includes(' ')),
  );
  const seats = p.electorates.filter((s) => s.current);
  const identity: PersonProfile = {
    slug: personSlug(slug),
    name: p.name,
    canonicalPersonId: p.person_id,
    rosterPersonId: p.legacy_person_id ?? row?.pid,
    legacyPersonId: numericPersonId(p.legacy_person_id, row),
    rosterRow: row,
    ...personPartyFor(p.electorates, row, namedRow, people, manifest.coverage),
    seats,
    sources: manifest.sources.filter((s) => p.sources.includes(s.source_id)),
    asOf: seats[0]?.as_of ?? roster.meta.generated,
  };
  const sources = identity.sources.map((s) => ({
    label: s.label,
    url: s.url,
    licence: s.licence,
  }));
  return profileBlocks(
    {
      personId: id,
      slug: personSlug(slug),
      identity,
      names,
      sources,
      voteKey: p.legacy_person_id,
      federal: p.jurisdiction === 'federal',
    },
    catalogs,
    errors,
  );
}
/**
 * A former member outside the dated electorate release (Bill Shorten, Joe
 * Hockey): no canonical ID, so no release-scoped block, but the records
 * OPAX holds by their roster ID and full names still join, under the same
 * identity guards as a release member's (TestFlight build 32: Shorten's page
 * linked neither his voting record nor Labor's receipts).
 */
export function rosterProfileFor(
  identity: PersonProfile,
  catalogs: ProfileCatalogs,
) {
  const row = identity.rosterRow;
  // Surname stubs can index another person; full names only, as above.
  const names = [
    ...new Set(
      [identity.name, row?.name, row?.full].filter(
        (name): name is string => !!name && name.trim().includes(' '),
      ),
    ),
  ];
  // Every parliament the roster records them in, seats or not (Mark Latham
  // sat federally and in NSW, so an ID-less pay row cannot be his).
  const jurisdictions = new Set([
    ...(row?.states ?? []),
    ...(row?.representation ?? []).map((r) => r.jurisdiction),
  ]);
  const refused: Record<string, ApiError> = {};
  const profile = profileBlocks(
    {
      personId: null,
      slug: identity.slug,
      identity,
      names,
      sources: identity.sources.map((s) => ({
        label: s.label,
        url: s.url,
        licence: s.licence,
      })),
      voteKey: identity.legacyPersonId,
      federal: jurisdictions.size === 1 && jurisdictions.has('federal'),
    },
    catalogs,
    refused,
  );
  // Without the release's aliases a roster join cannot prove an absence, and
  // a refused join is not a failure to retry (a roster ID can belong to a
  // namesake: Patrick Conaghan's is Rex Patrick's). Either way, say plainly
  // that the record is not linked.
  for (const [key, value] of Object.entries(profile.blocks)) {
    if (key === 'identity' || (value.data !== null && !refused[key])) continue;
    value.status = 'unlinked';
    value.data = null;
    value.error = undefined;
  }
  return profile;
}
function profileBlocks<Id extends PersonId | null>(
  subject: {
    personId: Id;
    slug: PersonProfile['slug'];
    identity: PersonProfile;
    /** Full names only: the catalog name joins. */
    names: string[];
    sources: { label: string; url: string; licence?: string }[];
    /** The legacy (TVFY/OpenAustralia) ID the voting record is keyed by. */
    voteKey: string | undefined;
    /** Pay rows without a person ID are federal; others must carry one. */
    federal: boolean;
  },
  catalogs: ProfileCatalogs,
  errors: Record<string, ApiError>,
) {
  const { identity, names, sources } = subject;
  const folded = foldedProfileName;
  const fail = (key: string, message: string) => {
    errors[key] = new ApiError('invalid-data', message);
  };
  const optionalIdentity = <T>(rows: T[], key: string) => {
    if (rows.length > 1) {
      fail(key, `The ${key} identity needs review.`);
      return undefined;
    }
    return rows[0];
  };
  const keys = [
    ...new Set(
      [
        subject.voteKey,
        ...nameValues(catalogs.votes?.names ?? {}, names).flat(),
      ].filter((k): k is string => k !== undefined),
    ),
  ];
  const recs = keys
    .map((k) => catalogs.votes?.records[k])
    .filter((r): r is NonNullable<typeof r> => r !== undefined);
  // Name indexes can contain several jurisdictions, but cannot point at another
  // person's name. The catalog alias list is the only accepted alternate spelling.
  if (recs.some((r) => !names.some((n) => folded(n) === folded(r.name))))
    fail('votes', 'The voting identity needs review.');
  const totals = recs.length && !errors.votes ? voteTotals(recs) : null;
  const titleMap = catalogs.bills ? billTitleIndex(catalogs.bills) : undefined;
  const votes = totals && {
    ...totals,
    for: totals.for.map((v) => ({
      ...v,
      billKey: voteBillKey(titleMap, v),
    })),
    against: totals.against.map((v) => ({
      ...v,
      billKey: voteBillKey(titleMap, v),
    })),
    method:
      'Only formal divisions are counted; most questions are decided on the voices and leave no per-member record.',
    latestDivisionDate: catalogs.votes?.meta?.latest_division_date ?? null,
    latestDivisionDateByJurisdiction:
      catalogs.votes?.meta?.latest_division_date_by_jurisdiction ?? {},
  };
  const legacyRegisterKey =
    identity.legacyPersonId &&
    catalogs.interestIndex?.people[identity.legacyPersonId]
      ? interestKey(identity.legacyPersonId)
      : undefined;
  const interestKeys = legacyRegisterKey
    ? [legacyRegisterKey]
    : [...new Set(nameValues(catalogs.interestIndex?._by_name ?? {}, names))];
  const registerKey = optionalIdentity(interestKeys, 'interests');
  const interest = catalogs.interest ?? null;
  // ID joins tolerate formal register names; a detail must still agree with
  // the selected index row, so crossed person files cannot be shown.
  const registerName =
    registerKey && catalogs.interestIndex?.people[registerKey]?.name;
  if (
    interest &&
    (registerName
      ? folded(registerName) !== folded(interest.name)
      : !legacyRegisterKey &&
        !names.some((n) => folded(n) === folded(interest.name)))
  )
    fail('interests', 'The register identity needs review.');
  const payNames = names.flatMap((n) => [
    payNameKey(n),
    payNameKey(nameKey(n)),
  ]);
  const payKeys = [...new Set(nameValues(catalogs.pay?.names ?? {}, payNames))];
  const payKey = optionalIdentity(payKeys, 'pay');
  const pay = payKey && catalogs.pay?.people[payKey];
  if (
    pay &&
    ((pay.pid && String(pay.pid) !== identity.legacyPersonId) ||
      (!subject.federal && !pay.pid))
  )
    fail('pay', 'The pay identity needs review.');
  const payData =
    pay?.spells.length && catalogs.pay && !errors.pay
      ? {
          person: pay,
          base: catalogs.pay.base[catalogs.pay.base.length - 1]!,
          sources: catalogs.pay.meta.sources,
          method: catalogs.pay.meta.method,
          notCovered: catalogs.pay.meta.not_covered,
          record: payPersonRecord(catalogs.pay, payKey!),
        }
      : null;
  const expenseKeys = [
    ...new Set(
      [
        identity.legacyPersonId &&
        catalogs.expenses?.people[identity.legacyPersonId]
          ? identity.legacyPersonId
          : undefined,
        ...nameValues(catalogs.expenses?.names ?? {}, names),
      ].filter((k): k is NonNullable<typeof k> => k !== undefined),
    ),
  ];
  const expenseKey = optionalIdentity(expenseKeys, 'expenses');
  const expense = expenseKey
    ? catalogs.expenses?.people[expenseKey]
    : undefined;
  if (expense && !names.some((n) => folded(n) === folded(expense.name)))
    fail('expenses', 'The expenses identity needs review.');
  const expenseData =
    expense && catalogs.expenses && !errors.expenses
      ? {
          person: expense,
          annual: expense.total / Math.max(expense.to - expense.from + 1, 1),
          benchmarks: expenseBenchmarks(catalogs.expenses),
          categories: catalogs.expenseCategories ?? null,
          coverage: {
            from: catalogs.expenses.meta.from,
            to: catalogs.expenses.meta.to,
            periods: catalogs.expenses.meta.reporting_periods,
          },
          note: 'First and last calendar years can be partial. IPEA corrects prior quarters; treat totals as indicative.',
        }
      : null;
  let portrait: ReturnType<typeof portraitFor> = null;
  try {
    portrait =
      catalogs.photoPeople && catalogs.photoCredits
        ? portraitFor(
            names,
            catalogs.photoPeople,
            catalogs.photoCredits,
            identity.legacyPersonId,
          )
        : null;
  } catch {
    fail('portrait', 'The portrait identity needs review.');
  }
  const partyReceipts = partyReceiptsFor(identity.party);
  const tiesByOrg = new Map<string, NonNullable<InterestDetail['ties']>>();
  if (!errors.interests)
    for (const tie of interest?.ties ?? []) {
      const org = tie.organisation.trim();
      const group = tiesByOrg.get(org) ?? [];
      group.push(tie);
      tiesByOrg.set(org, group);
    }
  const ties = [...tiesByOrg].map(([organisation, rows]) => {
    const lead = rows.find((r) => r.kind === 'donor') ?? rows[0]!;
    return {
      ...lead,
      organisation,
      kinds: [...new Set(rows.flatMap((r) => r.kinds))],
      declarations: rows.map((r) => r.register),
      ties: rows,
    };
  });
  if (errors.interests) errors.ties = errors.interests;
  const profile = {
    personId: subject.personId,
    slug: subject.slug,
    interestKey: registerKey ?? null,
    blocks: {
      identity: block(identity, identity.asOf, sources),
      votes: block(
        votes,
        catalogs.votes?.meta?.content_changed_at ?? null,
        recs.map((r) =>
          r.jurisdiction === 'federal'
            ? {
                label: 'They Vote For You',
                url: `https://theyvoteforyou.org.au/search?query=${encodeURIComponent(identity.name)}`,
                licence: 'ODbL',
              }
            : {
                label: `OPAX published ${r.jurisdiction.toUpperCase()} Hansard division sample`,
                url: '/votes.json',
              },
        ),
      ),
      interests: block(
        interest,
        interest?.as_at ?? null,
        interest
          ? [{ label: 'Register of interests', url: interest.source_url }]
          : [],
      ),
      ties: block(
        ties?.length ? ties : null,
        interest?.as_at ?? null,
        [...new Set(ties.flatMap((r) => r.declarations.map((d) => d.url)))].map(
          (url) => ({ label: 'Register of interests', url }),
        ),
      ),
      pay: block(
        payData || null,
        catalogs.pay?.meta.as_of ?? null,
        catalogs.pay?.meta.sources.map((s) => ({
          label: `${s.publisher}: ${s.title}`,
          url: s.url,
        })) ?? [],
      ),
      expenses: block(
        expenseData,
        catalogs.expenses?.meta.generated ?? null,
        catalogs.expenses
          ? [
              {
                label: catalogs.expenses.meta.source,
                url: catalogs.expenses.meta.source_url,
                licence: catalogs.expenses.meta.licence,
              },
            ]
          : [],
      ),
      portrait: block(
        portrait,
        null,
        portrait
          ? [
              {
                label: portrait.credit,
                url: portrait.sourceURL,
                licence: portrait.licence,
              },
            ]
          : [],
      ),
      partyReceipts: block(partyReceipts, receiptParties.generated, [
        {
          label: 'AEC disclosure returns',
          url: 'https://transparency.aec.gov.au/',
        },
      ]),
    },
  };
  for (const [key, value] of Object.entries(profile.blocks))
    if (errors[key]) {
      value.data = null;
      value.status = 'error';
      value.error = errors[key];
    }
  return profile;
}
/** Today's Bills segments: newest introduced, or newest passed. */
export type RecentBillsKind = 'new' | 'passed';
/**
 * The newest bills for one of Today's segments. `new`: every bill with an
 * introduced date, newest introduced first (the order of `/bill-list
 * ?scope=all&sort=newest`). `passed`: passed bills (assented included), by
 * the date their status last changed, newest first (`?scope=passed`). Ties
 * keep the index's own order, so the rows never shuffle between reads.
 */
export function recentBillsFor(
  bills: BillIndex,
  limit = 6,
  kind: RecentBillsKind = 'new',
) {
  const dated =
    kind === 'passed'
      ? bills.bills
          .filter(
            (b) => b.status === 'passed' && (b.status_as_of ?? b.introduced),
          )
          .map((b) => ({ b, on: (b.status_as_of ?? b.introduced)! }))
      : bills.bills
          .filter((b) => b.introduced)
          .map((b) => ({ b, on: b.introduced! }));
  return block(
    dated
      .sort((a, b) => b.on.localeCompare(a.on))
      .slice(0, Math.max(0, Math.floor(limit)))
      .map(({ b }) => billDisplay(b)),
    bills.generated_at,
    [catalogSources.bills],
  );
}
// The web register's DECLARED_BUCKET_LABELS (portal/public/app.js).
export function declarationCategoryFor(bucket: string) {
  return (
    (
      {
        shareholdings: 'Shareholding',
        real_estate: 'Real estate',
        trusts: 'Trust',
        directorships: 'Directorship',
        gifts: 'Gift',
        travel: 'Sponsored travel or hospitality',
        memberships: 'Membership or office',
        liabilities: 'Liability',
        other: 'Other interest',
      } as Record<string, string>
    )[bucket] ?? 'Register category not recorded'
  );
}
export interface DeclarationCatalogs {
  roster?: Roster;
}
/** The register named by this row, rather than the multi-register dataset. */
export function registerSourceLabelFor(item: RecentInterests['items'][number]) {
  if (item.jurisdiction === 'qld')
    return 'Queensland Register of Members’ Interests';
  if (item.jurisdiction === 'federal' && item.chamber === 'senate')
    return 'Register of Senators’ Interests';
  if (item.jurisdiction === 'federal' && item.chamber === 'house')
    return 'Register of Members’ Interests';
  return 'Register of interests';
}
export function recentDeclarationsFor(
  interests: RecentInterests,
  limit = 6,
  catalogs: DeclarationCatalogs = {},
) {
  const items = [...interests.items]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, Math.max(0, Math.floor(limit)));
  return block(
    items.map((item) => {
      let row: Roster['people'][number] | undefined;
      try {
        row = catalogs.roster
          ? rosterRowFor(
              [item.name],
              catalogs.roster,
              /^\d+$/.test(item.person_id)
                ? rosterId(item.person_id)
                : undefined,
            )
          : undefined;
      } catch {
        /* Conflicting roster observations must not invent an affiliation. */
      }
      return {
        ...item,
        ...personPartyFor([], row, row),
        party: row
          ? (personPartyFor([], row, row).party ?? undefined)
          : undefined,
        sourceLabel: registerSourceLabelFor(item),
        category: declarationCategoryFor(item.bucket),
      };
    }),
    interests.meta.generated,
    [...new Set(items.map((item) => item.url))].map((url) => ({
      label: interests.meta.source,
      url,
    })),
  );
}
/**
 * The directory slug of each declaring member whose native profile the
 * register's ID bridge resolves, keyed by the name the register prints.
 * Search's interest rows use the same bridge (personSlugForResult); a name
 * that resolves to no one, to several people, or to someone without a
 * canonical person ID gets no profile link.
 */
export function declarationProfilesFor(
  names: readonly string[],
  catalogs: {
    slugs: Slugs;
    interestIndex: InterestIndex;
    people: PeopleCatalog;
    roster: Roster;
    manifest: Manifest;
  },
): Record<string, string> {
  const found: Record<string, string> = {};
  for (const name of new Set(names)) {
    const slug = personSlugForResult(
      {
        kind: 'interest',
        title: name,
        href: `/declared?${new URLSearchParams({ person: name })}`,
        snippet: '',
        slug: 'catalog-0',
        resource: '',
      },
      catalogs.slugs,
      catalogs.interestIndex,
      catalogs.people,
    );
    if (!slug) continue;
    try {
      const person = joinPerson(
        slug,
        catalogs.slugs,
        catalogs.roster,
        catalogs.people,
        catalogs.manifest,
      );
      if (person.canonicalPersonId) found[name] = slug;
    } catch {
      /* An identity the directory cannot settle stays plain text. */
    }
  }
  return found;
}
export function todayFor(
  bills: BillIndex,
  interests: RecentInterests,
  limit = 6,
) {
  return {
    bills: recentBillsFor(bills, limit),
    declarations: recentDeclarationsFor(interests, limit),
  };
}
// The composer's own words for each kind (portal/src/daily-post.ts covers).
const editionKindLabels: Record<EditionKind, string> = {
  politician: 'Parliamentarian',
  bill: 'Bill',
  grant: 'Grant award',
  topic: 'Topic',
  program: 'Grant program',
  largest: 'Largest grants',
};
// Where the edition labels its own text as a model's.
const machineNote = /machine-written|written by a model/i;
// The web's bill-summary attribution when a record carries none
// (portal/public/app.js): a bill edition's text is its stored model summary.
export const billSummaryAttribution =
  'Written by a model from the explanatory memorandum; not the record.';
/**
 * A model's text and its attribution, in the edition's own words. A bill's
 * summary slide carries the record's stored attribution (the web's bill-page
 * wording); then the caption's own "Machine-written …" line; a bill with
 * neither takes the web's default. Other kinds are labelled only when the
 * edition says so.
 */
function editionAttribution(edition: AppEdition['edition']): string | null {
  const summary = edition.slides
    ?.flatMap((slide) =>
      slide.type === 'list' && slide.note?.trim() ? [slide.note.trim()] : [],
    )
    .find((note) => edition.kind === 'bill' || machineNote.test(note));
  const caption = (edition.caption ?? '')
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .find((paragraph) => /^machine-written\b/i.test(paragraph));
  return (
    summary ??
    caption ??
    (edition.kind === 'bill' ? billSummaryAttribution : null)
  );
}
export interface EditionView {
  /** The journal date: the newest posted edition on or before today. */
  date: string;
  kind: EditionKind;
  kindLabel: string;
  /** Short, reader-facing kind used on the plate. */
  kindShort: string;
  title: string;
  /** The bill index's short title, when this edition resolves to a bill. */
  shortTitle: string | null;
  /** A card-sized title; the reading page always keeps title in full. */
  cardTitle: string;
  /** The post's own paragraphs, verbatim, without its link line. */
  paragraphs: string[];
  /** The page on the public site (path and query; any fragment dropped). */
  path: string;
  /** Set when the edition's text is a model's, with its own attribution. */
  machineWritten: { attribution: string } | null;
  /** The closing slide's source rows and qualifications, verbatim. */
  sourceRows: string[];
  /** What the slides say, verbatim, for Today's front page. */
  facts: EditionFacts;
}
export interface EditionFacts {
  /** Facts in the published slide order. Older cached projections may omit it. */
  order?: { type: 'figure' | 'bars' | 'events' | 'division'; index: number }[];
  /** The cover's kicker and line: "Parliamentarian · Mitchell, NSW". */
  kicker: string | null;
  line: string | null;
  /** Each number slide's figure and label, in the run's order. */
  figures: { value: string; label: string }[];
  /** All bars slides in published order. Older cached projections omit it. */
  barGroups?: NonNullable<EditionFacts['bars']>[];
  /** The first bars slide, also retained for older cached projections. */
  bars: {
    title: string;
    items: { label: string; pct: number }[];
    note: string | null;
    /**
     * The composer's word that the rows are parts of one whole. Absent when
     * they are not, on editions from before the flag and on older cached
     * projections.
     */
    whole?: boolean;
  } | null;
  /** The first timeline slide's dated events. */
  events: { date: string; text: string }[];
  /** The division slide's counts. */
  division: { ayes: number; noes: number } | null;
  /**
   * The first list slide's sentences, verbatim ("In three sentences"). The
   * story reads them as prose. Older cached projections omit it.
   */
  list?: string[];
  /**
   * A "Who it touches" picture slide's line, verbatim. Older cached
   * projections omit it.
   */
  affects?: string | null;
}
/** The slides' own facts; an edition without slides has none. */
function editionFacts(slides: AppEdition['edition']['slides']): EditionFacts {
  const all = slides ?? [];
  const cover = all.find((s) => s.type === 'cover');
  const bars = all.filter((s) => s.type === 'bars' && s.items?.length);
  const barGroups = bars.flatMap<NonNullable<EditionFacts['bars']>>((s) =>
    s.type === 'bars' && s.items
      ? [
          {
            title: s.title.trim(),
            items: s.items.map((i) => ({ label: i.label.trim(), pct: i.pct })),
            note: s.note?.trim() || null,
            ...(typeof s.whole === 'boolean' ? { whole: s.whole } : {}),
          },
        ]
      : [],
  );
  const timeline = all.find((s) => s.type === 'timeline' && s.events?.length);
  const division = all.find(
    (s) =>
      s.type === 'division' && s.ayes !== undefined && s.noes !== undefined,
  );
  const list = all.find((s) => s.type === 'list' && s.items?.length);
  const affects = all.find(
    (s) =>
      s.type === 'picture' &&
      /^who it (?:touches|affects)\b/i.test(s.kicker.trim()) &&
      s.title.trim(),
  );
  let figureIndex = 0;
  const order = all.flatMap<NonNullable<EditionFacts['order']>[number]>((s) => {
    if (s.type === 'number' && s.value?.trim() && s.label?.trim())
      return [{ type: 'figure' as const, index: figureIndex++ }];
    const barIndex = bars.indexOf(s);
    if (barIndex >= 0) return [{ type: 'bars' as const, index: barIndex }];
    if (s === timeline) return [{ type: 'events' as const, index: 0 }];
    if (s === division) return [{ type: 'division' as const, index: 0 }];
    return [];
  });
  return {
    order,
    kicker: cover?.kicker.trim() || null,
    line: (cover?.type === 'cover' && cover.line?.trim()) || null,
    figures: all.flatMap((s) =>
      s.type === 'number' && s.value?.trim() && s.label?.trim()
        ? [{ value: s.value.trim(), label: s.label.trim() }]
        : [],
    ),
    bars: barGroups[0] ?? null,
    ...(barGroups.length > 1 ? { barGroups } : {}),
    events:
      timeline?.type === 'timeline' && timeline.events
        ? timeline.events.map((e) => ({
            date: e.date.trim(),
            text: e.text.trim(),
          }))
        : [],
    division:
      division?.type === 'division' &&
      division.ayes !== undefined &&
      division.noes !== undefined
        ? { ayes: division.ayes, noes: division.noes }
        : null,
    list:
      list?.type === 'list' && list.items
        ? list.items.map((item) => item.trim()).filter(Boolean)
        : [],
    affects: affects?.title.trim() || null,
  };
}
const firstClause = (text: string) =>
  (text.split(/[;.]/)[0] ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('en-AU');
/**
 * The story's caveats, said once and where they apply (sweep 3, item 12).
 * Takes the story's paragraphs and gives back those to print, with the
 * figures to draw:
 * - A paragraph that restates a chart's note ("Shares of labelled speeches;
 *   labels overlap." above a chart noted "Shares of labelled speeches; a
 *   speech can carry several labels.") is dropped; the note under the chart
 *   stays. They match on their opening clause, and only a line with no
 *   figure of its own can be dropped.
 * - "Records: 2008–2026." joins the first figure's label, which it
 *   qualifies: "speeches in the record, 2008 to 2026". With no figure card
 *   to carry it, the line stays as prose.
 * Nothing else is touched, and an edition with neither line is unchanged.
 */
export function editionStoryFold(
  paragraphs: readonly string[],
  facts: Pick<EditionFacts, 'figures' | 'bars' | 'barGroups' | 'order'>,
): { paragraphs: string[]; figures: EditionFacts['figures'] } {
  const notes = new Set(
    (facts.barGroups ?? (facts.bars ? [facts.bars] : []))
      .flatMap((bars) => (bars.note ? [firstClause(bars.note)] : []))
      .filter(Boolean),
  );
  const figureDrawn =
    facts.figures.length > 0 &&
    (facts.order?.some((fact) => fact.type === 'figure' && fact.index === 0) ??
      true);
  let years: string | null = null;
  const kept = paragraphs.filter((paragraph) => {
    if (!/\d/.test(paragraph) && notes.has(firstClause(paragraph)))
      return false;
    const records = /^Records:\s*(\d{4})(?:\s*[–—-]\s*(\d{4}))?\.?$/i.exec(
      paragraph.trim(),
    );
    if (!records || !figureDrawn || years !== null) return true;
    years =
      records[2] && records[2] !== records[1]
        ? `${records[1]} to ${records[2]}`
        : records[1]!;
    return false;
  });
  return {
    paragraphs: kept,
    figures:
      years === null
        ? facts.figures
        : facts.figures.map((figure, index) =>
            index === 0
              ? { ...figure, label: `${figure.label}, ${years}` }
              : figure,
          ),
  };
}
/**
 * The card's view of a frozen edition. Nothing is composed or reworded: the
 * paragraphs are the post's own text, less two repeats of what the card shows
 * in full (the trailing link, and the title clipped with "…" to fit a post).
 */
export function editionTitles(
  edition: Pick<EditionView, 'title' | 'path' | 'kind'>,
  bills?: BillIndex,
) {
  const bill = /^\/bill\/([^/?]+)\/?(?:\?|$)/.exec(edition.path);
  const shortTitle =
    edition.kind === 'bill' && bill
      ? bills?.bills.find((row) => row.key === bill[1])?.short_title?.trim() ||
        null
      : null;
  const title = shortTitle ?? edition.title;
  const clause = title.indexOf(' (');
  const boundary = title.lastIndexOf(' ', 80);
  return {
    shortTitle,
    cardTitle:
      title.length <= 80
        ? title
        : `${title.slice(0, clause > 0 && clause <= 80 ? clause : boundary > 0 ? boundary : 80).trimEnd()}…`,
  };
}

export function editionFor({ edition }: AppEdition, bills?: BillIndex) {
  const link = new URL(edition.url);
  const paragraphs = edition.text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(
      (paragraph) =>
        paragraph &&
        paragraph !== edition.url &&
        !(
          paragraph.endsWith('…') &&
          paragraph.length > 1 &&
          edition.title.startsWith(paragraph.slice(0, -1).trimEnd())
        ),
    );
  const attribution = editionAttribution(edition);
  const closing = edition.slides?.at(-1);
  const view: EditionView = {
    date: edition.date,
    kind: edition.kind,
    kindLabel: editionKindLabels[edition.kind],
    kindShort:
      edition.kind === 'grant' ? 'Grant' : editionKindLabels[edition.kind],
    title: edition.title,
    ...editionTitles(
      { ...edition, path: `${link.pathname}${link.search}` },
      bills,
    ),
    paragraphs,
    path: `${link.pathname}${link.search}`,
    machineWritten: attribution ? { attribution } : null,
    sourceRows:
      closing?.type === 'source'
        ? closing.rows.map((row) => row.trim()).filter(Boolean)
        : [],
    facts: editionFacts(edition.slides),
  };
  return block(view, edition.date, [
    { label: 'OPAX daily edition', url: view.path },
  ]);
}
type BillIndexRow = BillIndex['bills'][number];
// Folded search text and display rows are computed once per decoded index
// row, so filtering as the reader types stays cheap.
const billSearchText = new WeakMap<BillIndexRow, string>();
const billDisplayRows = new WeakMap<
  BillIndexRow,
  ReturnType<typeof billDisplay<BillIndexRow>>
>();
function billDisplayRow(b: BillIndexRow) {
  let row = billDisplayRows.get(b);
  if (!row) billDisplayRows.set(b, (row = billDisplay(b)));
  return row;
}
// The web directory's search text (title, short title, sponsor, portfolio,
// status, year), plus the readable sponsor name, folded as the web folds it.
function searchTextFor(b: BillIndexRow) {
  let text = billSearchText.get(b);
  if (text === undefined) {
    text = billFoldText(
      [
        b.title,
        b.short_title,
        b.sponsor,
        billDisplayRow(b).sponsor,
        b.portfolio,
        b.status,
        b.introduced?.slice(0, 4),
      ]
        .filter(Boolean)
        .join(' '),
    );
    billSearchText.set(b, text);
  }
  return text;
}
/** The date a bill last moved: its status date, else when it was introduced. */
export const billActivityDate = (b: {
  status_as_of: string | null;
  introduced: string | null;
}) => b.status_as_of ?? b.introduced ?? null;
export function billsFor(
  index: BillIndex,
  filter: {
    view?: 'before_parliament' | 'recent' | 'all';
    status?: string;
    year?: number;
    parliament?: number;
    /** The originating house's chamber ID ("representatives", "senate"). */
    chamber?: string;
    hasSummary?: boolean;
    /** Every word must appear, as in the web's bill directory. */
    query?: string;
    /** "activity": most recent status date first, then newest introduced. */
    sort?: 'activity' | 'newest' | 'oldest' | 'title' | 'divisions';
    divided?: boolean;
  } = {},
) {
  const terms = filter.query
    ? billFoldText(filter.query).split(' ').filter(Boolean)
    : [];
  let rows = index.bills.filter(
    (b) =>
      (filter.view !== 'before_parliament' ||
        b.status === 'before_parliament') &&
      (!filter.status || b.status === filter.status) &&
      (filter.year === undefined ||
        Number(b.introduced?.slice(0, 4)) === filter.year) &&
      (filter.parliament === undefined || b.parliament === filter.parliament) &&
      (!filter.chamber || b.originating_house === filter.chamber) &&
      (!filter.divided || b.divisions > 0) &&
      (filter.hasSummary === undefined ||
        b.has_summary === filter.hasSummary) &&
      (!terms.length || terms.every((t) => searchTextFor(b).includes(t))),
  );
  if (filter.view === 'recent')
    rows = [...rows].sort((a, b) =>
      (b.introduced ?? '').localeCompare(a.introduced ?? ''),
    );
  else if (filter.sort === 'activity')
    rows = [...rows].sort(
      (a, b) =>
        (billActivityDate(b) ?? '').localeCompare(billActivityDate(a) ?? '') ||
        (b.introduced ?? '').localeCompare(a.introduced ?? ''),
    );
  else if (filter.sort)
    rows = [...rows].sort((a, b) =>
      filter.sort === 'title'
        ? billFoldText(billName(a)).localeCompare(billFoldText(billName(b)))
        : filter.sort === 'divisions'
          ? b.divisions - a.divisions ||
            billFoldText(billName(a)).localeCompare(billFoldText(billName(b)))
          : filter.sort === 'oldest'
            ? (a.introduced ?? '').localeCompare(b.introduced ?? '')
            : (b.introduced ?? '').localeCompare(a.introduced ?? ''),
    );
  return block(rows.map(billDisplayRow), index.generated_at, [
    catalogSources.bills,
  ]);
}
// Statuses in the order a reader follows a bill; anything new follows.
const billStatusOrder = [
  'before_parliament',
  'exposure_draft',
  'passed',
  'lapsed',
];
const billChamberOrder = ['representatives', 'senate'];
/**
 * The values the bill list can be filtered by, each with how many bills in
 * the whole index carry it (the web's filter counts).
 */
export function billFacetsFor(index: BillIndex) {
  const tally = <K>(get: (b: BillIndexRow) => K | null | undefined) => {
    const counts = new Map<K, number>();
    for (const b of index.bills) {
      const value = get(b);
      if (value !== null && value !== undefined && value !== '')
        counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    return counts;
  };
  const rank = (order: string[], value: string) =>
    order.includes(value) ? order.indexOf(value) : order.length;
  const statuses = [...tally((b) => b.status)]
    .sort(
      ([a], [b]) =>
        rank(billStatusOrder, a) - rank(billStatusOrder, b) ||
        a.localeCompare(b),
    )
    .map(([value, count]) => ({
      value,
      label: billStatusLabel(value),
      count,
    }));
  const chambers = [...tally((b) => b.originating_house)]
    .sort(
      ([a], [b]) =>
        rank(billChamberOrder, a) - rank(billChamberOrder, b) ||
        a.localeCompare(b),
    )
    .map(([value, count]) => ({ value, count }));
  const years = [...tally((b) => Number(b.introduced?.slice(0, 4)) || null)]
    .sort(([a], [b]) => b - a)
    .map(([value, count]) => ({ value, count }));
  const parliaments = [...tally((b) => b.parliament)]
    .sort(([a], [b]) => b - a)
    .map(([value, count]) => ({ value, count }));
  return block(
    { total: index.bills.length, statuses, chambers, years, parliaments },
    index.generated_at,
    [catalogSources.bills],
  );
}
/**
 * What a bill's stages and votes may be read as proving. Its status word
 * (above, in `billFor`), the event behind its status date and its stage
 * tracker all read through this one gate, so they always agree. An
 * incomplete record proves nothing: with a stage or a division dropped
 * (`evidenceWhole` false) it is empty, and all three rest on the bill's own
 * status, ending and status date, as a list row does, never "Voted down"
 * read from what is left.
 */
export function billEvidence(view: {
  identity: { data: { evidenceWhole: boolean } | null };
  keyDates: { data: BillDetail['key_dates'] | null };
  divisions: { data: { rawRows: BillDetail['divisions'] } | null };
}): { stages: BillDetail['key_dates']; divisions: BillDetail['divisions'] } {
  const whole = view.identity.data?.evidenceWhole ?? true;
  return {
    stages: whole ? (view.keyDates.data ?? []) : [],
    divisions: whole ? (view.divisions.data?.rawRows ?? []) : [],
  };
}
export function billFor(bill: BillDetail, index: BillIndex) {
  const deduped = billDedupeDivisions(bill.divisions, bill);
  const display = billDisplay(bill);
  // Which of the bill's own lists lost an item (catalog-decoders billList).
  const partialLists = {
    stages: isPartialCatalog(bill.key_dates),
    divisions: isPartialCatalog(bill.divisions),
    speeches: isPartialCatalog(bill.speeches),
    sources: isPartialCatalog(bill.sources),
    acts: isPartialCatalog(bill.acts),
    related: isPartialCatalog(bill.related),
  };
  // Whether the bill's stages and votes are all there to be read as proof
  // (billEvidence below).
  const evidenceWhole = !partialLists.stages && !partialLists.divisions;
  return {
    identity: block(
      {
        key: bill.key,
        title: bill.title,
        shortTitle: bill.short_title,
        status: bill.status,
        // The pill's word, from the bill's own record: the same one the
        // stage tracker stops on (api/bill-status.ts).
        statusLabel: billStatusLabel(bill.status, {
          stages: evidenceWhole ? bill.key_dates : [],
          divisions: evidenceWhole ? bill.divisions : [],
          ...billEnding(bill),
        }),
        evidenceWhole,
        partialLists,
        ended: bill.ended ?? null,
        endedLabel: bill.ended_label ?? null,
        statusAsOf: bill.status_as_of,
        sponsor: display.sponsor,
        sponsorMembers: display.sponsorMembers,
        sponsorParty: display.sponsor_party,
        portfolio: display.portfolio,
        introduced: bill.introduced,
        introducedLabel: display.introducedLabel,
        house: bill.originating_house,
        sponsorPersonId: bill.sponsor_person_id,
      },
      bill.status_as_of,
      bill.sources.map((s) => ({
        label: billSourceLabel(s.kind),
        url: s.url,
        licence: s.licence ?? undefined,
      })),
    ),
    summary: block(
      bill.summary,
      bill.summary?.as_of ?? null,
      bill.sources
        .filter((s) => s.kind === bill.summary?.basis)
        .map((s) => ({
          label: billSourceLabel(s.kind),
          url: s.url,
          licence: s.licence ?? undefined,
        })),
    ),
    keyDates: block(
      bill.key_dates,
      bill.status_as_of,
      bill.key_dates
        .filter((d) => d.url !== null)
        .map((d) => ({ label: d.stage, url: d.url! })),
    ),
    divisions: block(
      {
        collapsed: deduped.collapsed,
        rawRows: bill.divisions,
        rows: deduped.divisions.map((d) => {
          const { head, note } = billQuestionParts(d, bill);
          return {
            ...d,
            outcomeLabel: outcomeWord(d.outcome, d),
            // The motion put, when the record names one; otherwise the row
            // is named by its stage and date. The note is the record's prose.
            head,
            note: note ? billNoteText(note) : '',
            // The note's own citations, which the web keeps as links.
            noteLinks: note ? billNoteLinks(note) : [],
            stageLabel: billStage(d.stage),
            splits: billSplits(d),
          };
        }),
        partyBasisNote: index.meta.party_basis_note,
      },
      bill.status_as_of,
      bill.divisions.map((d) => ({
        label: 'They Vote For You division',
        url: d.url,
        licence: 'ODbL',
      })),
    ),
    speeches: block(
      bill.speeches.map((s) => ({
        ...s,
        briefLabel: s.brief ? 'Machine brief' : null,
        url: `/doc/${encodeURIComponent(s.slug)}`,
      })),
      bill.status_as_of,
      bill.speeches.map((s) => ({
        label: s.speaker,
        url: `/doc/${encodeURIComponent(s.slug)}`,
      })),
    ),
    acts: block(
      bill.acts,
      bill.status_as_of,
      bill.acts.map((a) => ({ label: a.title, url: a.frl_uri })),
    ),
    consultation: block(
      bill.consultation ?? null,
      bill.status_as_of,
      bill.consultation
        ? [{ label: 'Consultation page', url: bill.consultation.url }]
        : [],
    ),
    related: bill.related ?? [],
    became: bill.became ?? null,
  };
}
/**
 * The sources a seat's members rest on: the ones its rosters, its service
 * terms and its present and past members' identities cite. The seat's whole source list also
 * holds its boundary, election and relation files; an Assembly district with
 * no member recorded (Badgerys Creek, NSW) named the statewide Legislative
 * Council's source under "No member is recorded", cited only by the seat's
 * relation to that chamber. Empty when nothing about members is held.
 */
function memberSources(seat: ElectorateDetail): Provenance[] {
  const cited = new Set([
    ...seat.rosters.flatMap((roster) => roster.sources),
    ...seat.terms.flatMap((term) => term.sources),
    ...seat.representatives.flatMap((member) => member.person.sources),
    // Past members too: `people` holds only the seat's own members, and an
    // abolished seat has no present member to cite their identities.
    ...Object.values(seat.people).flatMap((person) => person.sources),
  ]);
  return Object.entries(seat.sources)
    .filter(([id]) => cited.has(id))
    .map(([, s]) => ({ label: s.label, url: s.url, licence: s.licence }));
}
// Dates or headcounts alone cannot establish which list the reader is seeing.
export function sameMembers(
  left: readonly { person_id: string }[],
  right: readonly { person_id: string }[],
) {
  const ids = new Set(left.map((m) => m.person_id));
  return (
    left.length === right.length &&
    ids.size === left.length &&
    right.every((m) => ids.delete(m.person_id))
  );
}

function rosterSources(seat: ElectorateDetail): Provenance[] {
  if (seat.representation_status !== 'verified' || !seat.representatives.length)
    return [];
  const cited = new Set(
    seat.rosters
      .filter(
        (r) =>
          r.complete &&
          r.as_of === seat.representation_as_of &&
          r.capacity === seat.capacity &&
          sameMembers(r.members, seat.representatives),
      )
      .flatMap((r) => r.sources),
  );
  return Object.entries(seat.sources)
    .filter(([id]) => cited.has(id))
    .map(([, s]) => ({ label: s.label, url: s.url, licence: s.licence }));
}

export function electorateFor(seat: ElectorateDetail) {
  return {
    identity: block(
      {
        id: seat.electorate_id,
        name: seat.name,
        chamber: seat.chamber,
        jurisdiction: seat.jurisdiction,
        state: seat.state_code,
        status: seat.status,
      },
      seat.representation_as_of,
      Object.values(seat.sources).map((s) => ({
        label: s.label,
        url: s.url,
        licence: s.licence,
      })),
    ),
    representatives: block(
      seat.representation_status === 'verified' ? seat.representatives : null,
      seat.representation_as_of,
      memberSources(seat),
    ),
    elections: seat.elections.map((e) =>
      block(
        e,
        e.election.poll_date,
        e.sources
          .map((id) => seat.sources[id])
          .filter((s) => s !== undefined)
          .map((s) => ({ label: s.label, url: s.url, licence: s.licence })),
      ),
    ),
    census: seat.demographics.map((d) =>
      block(
        d,
        String(d.year),
        d.sources
          .map((id) => seat.sources[id])
          .filter((s) => s !== undefined)
          .map((s) => ({ label: s.label, url: s.url, licence: s.licence })),
      ),
    ),
    boundaries: seat.boundaries.map((b) => ({
      ...b,
      source_geometry_url:
        b.source_geometry_url ??
        b.sources.map((id) => seat.sources[id]?.url).find(Boolean),
    })),
    related: seat.relations,
    rosters: seat.rosters,
    rosterSources: rosterSources(seat),
    terms: seat.terms,
    people: seat.people,
    capacity: seat.capacity,
    coverageNote: 'Gaps indicate missing coverage.',
  };
}
export function yourMPFor(
  id: string,
  index: ElectorateIndex,
  manifest: Manifest,
  chosenStateSeats: string[] = [],
) {
  if (index.meta.release_id !== manifest.release_id)
    throw new ApiError(
      'invalid-data',
      'The electorate records are out of step. Try again shortly.',
    );
  const seat = index.electorates.find((s) => s.electorate_id === id);
  if (!seat)
    throw new ApiError('not-found', 'This electorate is not in the release.');
  const verified = (s: ElectorateIndex['electorates'][number]) =>
    s.representation_status === 'verified' &&
    s.representation_as_of !== null &&
    !!manifest.coverage.jurisdictions[s.jurisdiction]?.roster_dates.includes(
      s.representation_as_of,
    );
  const senators = index.electorates.filter(
    (s) =>
      s.jurisdiction === 'federal' &&
      s.chamber === 'senate' &&
      s.state_code === seat.state_code &&
      verified(s),
  );
  const stateSeats = index.electorates.filter(
    (s) => s.jurisdiction === seat.state_code && verified(s),
  );
  const sourcesFor = (ids: string[]) =>
    manifest.sources
      .filter((source) => ids.includes(source.source_id))
      .map((source) => ({
        label: source.label,
        url: source.url,
        licence: source.licence,
      }));
  const memberSources = (s: ElectorateIndex['electorates'][number]) =>
    sourcesFor(s.representatives.flatMap((r) => r.person.sources));
  return {
    seat: block(seat, seat.representation_as_of, sourcesFor(seat.sources)),
    members: block(
      verified(seat) ? seat.representatives : null,
      seat.representation_as_of,
      memberSources(seat),
    ),
    senators: senators.map((s) =>
      block(s.representatives, s.representation_as_of, memberSources(s)),
    ),
    verifiedStateSeats: stateSeats,
    stateMembers: stateSeats
      .filter((s) => chosenStateSeats.includes(s.electorate_id))
      .map((s) =>
        block(s.representatives, s.representation_as_of, memberSources(s)),
      ),
    stateRosterVerified: stateSeats.length > 0,
  };
}
export type SuggestionRoster = Omit<Roster, 'people'> & {
  people: (Roster['people'][number] & { aliases?: string[] })[];
};
export function suggestionsFor(
  query: string,
  roster: SuggestionRoster,
  seats: ElectorateIndex,
  bills: BillIndex,
) {
  const q = titleKey(nameKey(query));
  if (q.length < 2) return { people: [], electorates: [], bills: [] };
  // Keep the fuller spelling, as the web's slug index does. A folded name
  // identifies a row; a roster pid is not a canonical profile ID.
  const people = new Map<string, SuggestionRoster['people'][number]>();
  for (const person of roster.people) {
    const key = nameKey(person.name);
    const previous = people.get(key);
    if (!previous || (person.speeches ?? 0) > (previous.speeches ?? 0))
      people.set(key, person);
  }
  return {
    people: [...people.values()].filter((p) =>
      [p.name, ...(p.aliases ?? [])].some((name) =>
        titleKey(nameKey(name)).includes(q),
      ),
    ),
    electorates: seats.electorates.filter(
      (s) =>
        titleKey(nameKey(s.name)).includes(q) ||
        s.representatives.some((r) =>
          titleKey(nameKey(r.person.name)).includes(q),
        ),
    ),
    bills: bills.bills.filter((b) => titleKey(nameKey(b.title)).includes(q)),
  };
}
export function coverageFor(corpus: Corpus) {
  return block(
    {
      version: corpus.version,
      expectedResources: corpus.expected_resources,
      collectedSpeeches: corpus.collected_speeches,
      sources: corpus.sources,
      inclusion: corpus.inclusion,
      limitations: [
        ...corpus.known_defects,
        ...corpus.refresh.source_limitations,
      ],
      resources: corpus.refresh.resource_counts,
      structuredSources: corpus.refresh.structured_sources,
    },
    corpus.refresh.checked_at,
    [{ label: 'OPAX collection coverage record', url: '/corpus.json' }],
  );
}
