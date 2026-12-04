import type { Source } from './model';

/**
 * The kinds of record an answer draws on, as the reader would name them.
 * Decided from what every source already carries (its OPAX path, its record
 * slug, its publisher and, on a research answer, the Worker's own `kind`),
 * so answers saved by older builds group the same way.
 */
export type SourceType =
  | 'hansard'
  | 'committees'
  | 'votes'
  | 'bills'
  | 'legislation'
  | 'annual-reports'
  | 'money'
  | 'contracts'
  | 'grants'
  | 'interests'
  | 'pay'
  | 'integrity'
  | 'royal-commissions'
  | 'press'
  | 'news'
  | 'people'
  | 'electorates'
  | 'other';

export const sourceTypeLabels: Record<SourceType, string> = {
  hansard: 'Hansard',
  committees: 'Committee hearings',
  votes: 'Votes',
  bills: 'Bills',
  legislation: 'Legislation',
  'annual-reports': 'Annual reports',
  money: 'Money',
  contracts: 'Contracts',
  grants: 'Grants',
  interests: 'Declared interests',
  pay: 'Pay and expenses',
  integrity: 'Integrity and audit reports',
  'royal-commissions': 'Royal commissions',
  press: 'Press releases',
  news: 'News',
  people: 'People',
  electorates: 'Electorates',
  other: 'Other records',
};

const kinds: Record<string, SourceType> = {
  contract: 'contracts',
  grant: 'grants',
  division: 'votes',
  receipt: 'money',
  bill: 'bills',
};
// First match wins: the narrower path sits above the broader one.
const paths: [RegExp, SourceType][] = [
  [/^\/money\/contracts|^\/contracts?\b|^\/subject\/supplier\b/, 'contracts'],
  [/^\/money\/grants|^\/grants?\b|^\/grant-/, 'grants'],
  [
    /^\/(?:annual-reports|agency-reports)\b|^\/subject\/agency\b/,
    'annual-reports',
  ],
  [/^\/(?:pay|pay-offices|expenses)\b/, 'pay'],
  [/^\/(?:interests|declared)\b/, 'interests'],
  [/^\/(?:integrity-reports|audit)\b/, 'integrity'],
  [/^\/royal-commissions\b/, 'royal-commissions'],
  [/^\/(?:money|donations)\b|^\/subject\/donor\b/, 'money'],
  [/^\/(?:divisions?|votes)\b/, 'votes'],
  [/^\/(?:bills?|bill-texts?)\b/, 'bills'],
  [/^\/(?:instruments|legislation)\b/, 'legislation'],
  [/^\/(?:estimates|committees?|inquir(?:y|ies)|hearings?)\b/, 'committees'],
  [/^\/subject\/person\b/, 'people'],
  [/^\/(?:subject\/electorate|electorates?)\b/, 'electorates'],
];
const slugs: [RegExp, SourceType][] = [
  [/^speech-/, 'hansard'],
  [/^division-/, 'votes'],
  [/^bill-/, 'bills'],
  [/^legal-/, 'legislation'],
  [/^press-/, 'press'],
  [/^news-/, 'news'],
  [/^(?:grantconnect-|grant-site-|mlci-)/, 'grants'],
  [/^aec-seat-/, 'electorates'],
  [/^roster-profile-/, 'people'],
];
const publishers: [RegExp, SourceType][] = [
  [/committee|estimates|inquiry/i, 'committees'],
  [/hansard/i, 'hansard'],
  [/annual report/i, 'annual-reports'],
  [/austender|contract/i, 'contracts'],
  [/grantconnect|grants?\b/i, 'grants'],
  [/determination|tribunal|expenses/i, 'pay'],
  [/annual return|disclosure|\baec\b|electoral commission/i, 'money'],
  [
    /register of (?:members'|senators'|members’|senators’)? ?interests/i,
    'interests',
  ],
  [/audit|integrity|anti-corruption|\bicac\b|\bibac\b/i, 'integrity'],
  [/royal commission/i, 'royal-commissions'],
  [/press|media release/i, 'press'],
];

function pathOf(href: string): string {
  if (href.startsWith('/')) return href;
  try {
    const url = new URL(href);
    return /(?:^|\.)opax\.com\.au$/.test(url.hostname) ? url.pathname : '';
  } catch {
    return '';
  }
}

export function sourceType(source: Source): SourceType {
  const byKind = source.kind ? kinds[source.kind] : undefined;
  if (byKind) return byKind;
  // A speech's own page is a record path, so the slug speaks first.
  for (const [pattern, type] of slugs)
    if (pattern.test(source.slug)) return type;
  const path = pathOf(source.href || source.url || '');
  for (const [pattern, type] of paths) if (pattern.test(path)) return type;
  const publisher = source.source ?? '';
  for (const [pattern, type] of publishers)
    if (pattern.test(publisher)) return type;
  return source.speaker ? 'hansard' : 'other';
}

export type SourceTypeGroup = {
  type: SourceType;
  label: string;
  /** "Hansard (4)": the group's header, with its count. */
  header: string;
  /** Each source with its place in the list given (its citation numeral). */
  items: { source: Source; n: number }[];
};

/**
 * The sources by type. Groups come in the order their first source does and
 * each keeps the list's order inside, so citation numerals rise down the
 * page and no type is ranked above another. "Other records" goes last.
 */
export function sourceTypeGroups(
  sources: readonly Source[],
): SourceTypeGroup[] {
  const groups = new Map<SourceType, SourceTypeGroup>();
  sources.forEach((source, i) => {
    const type = sourceType(source);
    let group = groups.get(type);
    if (!group) {
      group = { type, label: sourceTypeLabels[type], header: '', items: [] };
      groups.set(type, group);
    }
    group.items.push({ source, n: i + 1 });
  });
  const out = [...groups.values()];
  const other = out.findIndex((group) => group.type === 'other');
  if (other >= 0 && out.length > 1) out.push(...out.splice(other, 1));
  for (const group of out)
    group.header = `${group.label} (${group.items.length})`;
  return out;
}

/** The sources in the order the groups draw them, for keyboard movement. */
export const groupedOrder = (sources: readonly Source[]): Source[] =>
  sourceTypeGroups(sources).flatMap((group) =>
    group.items.map((item) => item.source),
  );
