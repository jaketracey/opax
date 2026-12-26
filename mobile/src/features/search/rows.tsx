import { useMemo, useState } from 'react';
import { View } from 'react-native';
import type {
  Electorate,
  ElectorateIndex,
  PeopleCatalog,
} from '../../api/catalog-decoders';
import {
  federalServiceStatus,
  type PartyStatus,
} from '../../api/party-transforms';
import type { SuggestionRoster } from '../../api/selectors';
import {
  BillRow,
  InlineError,
  LinkRow,
  PersonRow,
  SuggestionRow,
  rowMenus,
  useRowFollow,
  type RowMenuAction,
} from '../../design/primitives';
import { billEnding, billStatusLabel } from '../../api/bill-status';
import { jurisdictionName } from '../../design/parliament';
import { formatDate } from '../../design/format';
import { personRoute, partyRoute } from '../../navigation/routes/people';
import { billRoute } from '../../navigation/routes/bills';
import { electorateRoute } from '../../navigation/routes/your-mp';
import { topicRoute } from '../../navigation/routes/search';
import { openOnWeb } from '../../navigation/external';
import { useSetAsMyElectorate } from '../your-mp/useSetAsMyElectorate';
import {
  endedParliaments,
  lastMemberFor,
  termEndedFor,
  type EndedTerms,
} from '../your-mp/term-ended';
import { CachedPortrait } from '../CachedPortrait';
import { nameKey } from '../../api/ids';
import { fold, type Match } from './ranking';
import { openSuggestedPerson } from './navigation';
import { useSplitRow } from './split';

/** What the rows read from the cached static files (never a request). */
export interface RowSources {
  roster?: SuggestionRoster | null;
  electorates?: ElectorateIndex | null;
  people?: PeopleCatalog | null;
}
type Person = SuggestionRoster['people'][number];

const stateNames: Record<string, string> = {
  NSW: 'New South Wales',
  VIC: 'Victoria',
  QLD: 'Queensland',
  WA: 'Western Australia',
  SA: 'South Australia',
  TAS: 'Tasmania',
  ACT: 'Australian Capital Territory',
  NT: 'Northern Territory',
};
const stateName = (code?: string | null) =>
  code
    ? (stateNames[code.toUpperCase()] ?? jurisdictionName(code) ?? code)
    : null;

/**
 * Whether the record says a person sits in the federal parliament now, sat
 * before, or does not say: the roster's flag, then the people catalogue's
 * dated seats joined by the roster's ID. The rule is `federalServiceStatus`
 * (api/party-transforms), which Ask's people rows share.
 */
export function serviceStatus(
  person: Person,
  sources: Pick<RowSources, 'people'> = {},
): PartyStatus {
  const dated = person.pid
    ? sources.people?.people.find((p) => p.legacy_person_id === person.pid)
    : undefined;
  return federalServiceStatus(person, dated, sources.people);
}

/**
 * A person's place line (specs/search.md 2.15): "Member for Grayndler, New
 * South Wales", "Senator for Tasmania", "Former member for Grayndler, New
 * South Wales". Never "Recorded representation", never an ISO date, never
 * "Formerly" (reserved for a change of party).
 *
 * "Member for" and "Senator for" are said only of someone the record says
 * sits now. A former member is said to be one. Where the record does not
 * say, the line names the seat alone ("Watson, New South Wales", "Senate,
 * Tasmania") and claims nothing about service.
 *
 * `status` is the federal claim (`serviceStatus`) and speaks for a federal
 * seat only. A row can carry a senator's ID and status beside a state seat
 * that was never theirs: a surname-only state stub the roster merges with a
 * federal namesake ("Watt", Burwood). A state seat takes its claim from the
 * dated seats alone (`stateSeatStatus`), read from `sources`: with none, it
 * is named alone; held in a house whose Parliament's term has ended for an
 * election, it is "Last member for Essendon, Victoria".
 */
export function placeLine(
  person: Person,
  status: PartyStatus = serviceStatus(person),
  sources: Pick<RowSources, 'people' | 'electorates'> = {},
): string | null {
  const seat =
    (person.representation ?? []).find(
      (r) => r.jurisdiction === 'federal' && r.chamber !== 'senate_committee',
    ) ?? person.representation?.[0];
  if (!seat) return null;
  const state = stateName(seat.state);
  const claim =
    seat.jurisdiction === 'federal'
      ? status
      : stateSeatStatus(person, seat, sources);
  const said = (sits: string, former: string, plain: string | null) =>
    claim === 'current' ? sits : claim === 'former' ? former : plain;
  if (seat.chamber === 'senate')
    return state
      ? said(
          `Senator for ${state}`,
          `Former senator for ${state}`,
          `Senate, ${state}`,
        )
      : said('Senator', 'Former senator', 'Senate');
  const where = [seat.electorate, state].filter(Boolean).join(', ');
  if (!where) return null;
  if (claim === 'last') return lastMemberFor(where);
  return said(`Member for ${where}`, `Former member for ${where}`, where);
}

type RosterSeat = NonNullable<Person['representation']>[number];
/**
 * What the dated seats say of a state or territory seat on a roster row:
 * `current` where the person the row's ID names holds that very seat now,
 * `last` where they held it when its house's term ended for an election
 * (`termEndedFor`), and `unknown` otherwise. A row with no ID to join is
 * also `last` where the electorates index lists the person, by name, for a
 * seat whose house's term has ended. The roster's `current` flag and the
 * federal status say nothing here, and no dated state seat is undated into
 * "former".
 */
function stateSeatStatus(
  person: Person,
  seat: RosterSeat,
  sources: Pick<RowSources, 'people' | 'electorates'>,
): PartyStatus | 'last' {
  const dated = person.pid
    ? sources.people?.people.find((p) => p.legacy_person_id === person.pid)
    : undefined;
  const held = dated?.electorates.find(
    (s) =>
      s.current &&
      s.jurisdiction === seat.jurisdiction &&
      s.chamber === seat.chamber &&
      fold(s.name) === fold(seat.electorate),
  );
  if (held)
    return termEndedFor(held, endedIn(sources.electorates))
      ? 'last'
      : 'current';
  // A row with no ID to join: the person the electorates index lists for
  // the seat held it when its house's term ended. While the house sits the
  // index alone claims nothing, and the seat is named alone.
  if (dated) return 'unknown';
  const listed = sources.electorates?.electorates.find(
    (e) =>
      e.jurisdiction === seat.jurisdiction &&
      e.chamber === seat.chamber &&
      nameKey(e.name) === nameKey(seat.electorate) &&
      e.representatives.some(
        (r) => nameKey(r.person.name) === nameKey(person.name),
      ),
  );
  return listed && termEndedFor(listed, endedIn(sources.electorates))
    ? 'last'
    : 'unknown';
}

const NONE_ENDED: EndedTerms = new Map();
const endedByIndex = new WeakMap<ElectorateIndex, EndedTerms>();
/**
 * The parliaments whose term has ended for an election, built once for an
 * index object and kept while it lives: every row of a list asks.
 */
function endedIn(index: ElectorateIndex | null | undefined): EndedTerms {
  if (!index) return NONE_ENDED;
  let ended = endedByIndex.get(index);
  if (!ended)
    endedByIndex.set(index, (ended = endedParliaments(index.electorates)));
  return ended;
}

/**
 * Who a seat's row names: "Anthony Albanese", or five names for a Council
 * region. While the seat's house has no members because its Parliament's
 * term has ended for an election, nobody is named as the member: "Last
 * member: Name", "Last members: Name, Name". The answer is the Electorates
 * list's (`electorateLines`): a district's own `dissolved_for`, and the
 * Assembly's answer from the index for a region. Empty with nobody recorded.
 */
export function seatMembersLine(
  seat: Electorate,
  sources: Pick<RowSources, 'electorates'> = {},
): string {
  const names = seat.representatives.map((r) => r.person.name);
  if (!names.length) return '';
  const line = names.join(', ');
  if (!termEndedFor(seat, endedIn(sources.electorates))) return line;
  return `${names.length > 1 ? 'Last members' : 'Last member'}: ${line}`;
}

/** The canonical person ID the people catalogue holds for a roster row. */
function canonicalId(person: Person, sources: RowSources) {
  if (!person.pid || !sources.people) return null;
  return (
    sources.people.people.find((p) => p.legacy_person_id === person.pid)
      ?.person_id ?? null
  );
}
/** A sitting House member's seat, for "Set {Seat} as my electorate". */
function memberSeat(person: Person, sources: RowSources): Electorate | null {
  if (!person.current || !sources.electorates) return null;
  const house = person.representation?.find(
    (r) => r.jurisdiction === 'federal' && r.chamber === 'representatives',
  );
  if (!house) return null;
  return (
    sources.electorates.electorates.find(
      (s) =>
        s.jurisdiction === 'federal' &&
        s.chamber === 'representatives' &&
        s.status !== 'historical' &&
        (s.representatives.some(
          (r) => !!person.pid && r.person.legacy_person_id === person.pid,
        ) ||
          fold(s.name) === fold(house.electorate)),
    ) ?? null
  );
}

/** Seat rows and current House members' rows carry the seat action. */
function WithSeat({
  seat,
  children,
}: {
  seat: Electorate | null;
  children: (setSeat?: {
    label: string;
    onSelect: () => void;
  }) => React.ReactNode;
}) {
  if (!seat) return <>{children(undefined)}</>;
  return <SeatAction seat={seat}>{children}</SeatAction>;
}
function SeatAction({
  seat,
  children,
}: {
  seat: Electorate;
  children: (setSeat?: {
    label: string;
    onSelect: () => void;
  }) => React.ReactNode;
}) {
  const action = useSetAsMyElectorate(seat);
  return (
    <>
      {children(
        action.visible
          ? { label: action.label, onSelect: () => void action.run() }
          : undefined,
      )}
    </>
  );
}

export type RowVariant = 'suggestion' | 'result';
export interface MatchRowProps {
  match: Match;
  compactTopic?: boolean;
  q: string;
  sources: RowSources;
  variant: RowVariant;
  testID?: string;
}

/** One match, drawn as a suggestion (typing) or a result row (All, scopes). */
export function MatchRow(props: MatchRowProps) {
  switch (props.match.kind) {
    case 'people':
      return <PersonMatch {...props} person={props.match.item} />;
    case 'electorates':
      return <SeatMatch {...props} seat={props.match.item} />;
    case 'bills':
      return <BillMatch {...props} bill={props.match.item} />;
    case 'parties':
      return <PartyMatch {...props} name={props.match.item.name} />;
    case 'topics':
      return <TopicMatchRow {...props} topic={props.match.item} />;
  }
}

const matched = (q: string) => (q.trim() ? [q.trim()] : []);

function PersonMatch({
  person,
  sources,
  variant,
  testID,
}: MatchRowProps & { person: Person }) {
  const id = useMemo(() => canonicalId(person, sources), [person, sources]);
  const seat = useMemo(() => memberSeat(person, sources), [person, sources]);
  const follow = useRowFollow('person', id ?? undefined, person.name);
  const [failed, setFailed] = useState<{ retry: () => void } | null>(null);
  const href = id ? personRoute(id, person.name) : undefined;
  const split = useSplitRow(variant === 'result' ? href : null, person.name);
  const open = () => {
    setFailed(null);
    void openSuggestedPerson(person.name).catch(() =>
      setFailed({ retry: open }),
    );
  };
  // Identity guard: a person not yet joined to the people catalogue shows
  // no party or place (it may be a surname stub or a twin spelling).
  const status = useMemo(
    () => serviceStatus(person, sources),
    [person, sources],
  );
  const place = id ? placeLine(person, status, sources) : null;
  const party = id ? person.party_now || person.party : null;
  const rowID =
    testID ?? `search-suggestion-person-${person.pid ?? person.name}`;
  return (
    <WithSeat seat={seat}>
      {(setSeat) => {
        const menu: RowMenuAction[] | undefined = id
          ? rowMenus.person({ name: person.name, slug: id, ...follow, setSeat })
          : setSeat
            ? [
                {
                  title: setSeat.label,
                  symbol: 'map',
                  onPress: setSeat.onSelect,
                },
              ]
            : undefined;
        return (
          <View>
            <PersonRow
              name={person.name}
              party={party}
              partyStatus={status}
              // The place line says "Former member for ..." itself.
              statusShown
              place={place}
              portrait={
                <CachedPortrait
                  name={person.name}
                  testID={`${rowID}-portrait`}
                />
              }
              href={href}
              {...split}
              onPress={href ? undefined : open}
              menu={menu}
              testID={rowID}
            />
            {failed ? (
              <InlineError
                subject="This page"
                message="This page couldn’t be opened."
                onRetry={failed.retry}
                testID={`${rowID}-error`}
              />
            ) : null}
          </View>
        );
      }}
    </WithSeat>
  );
}

function SeatMatch({
  seat,
  q,
  variant,
  testID,
  sources,
}: MatchRowProps & { seat: Electorate }) {
  const follow = useRowFollow('electorate', seat.electorate_id, seat.name);
  const member = seatMembersLine(seat, sources);
  const secondary = [stateName(seat.state_code), member || 'No member recorded']
    .filter(Boolean)
    .join(' · ');
  const href = electorateRoute(seat.electorate_id, undefined, seat.name);
  const split = useSplitRow(variant === 'result' ? href : null, seat.name);
  const rowID = testID ?? `search-suggestion-electorate-${seat.electorate_id}`;
  return (
    <WithSeat seat={seat}>
      {(setSeat) => {
        const menu = rowMenus.place({
          title: seat.name,
          path: `/subject/electorate/${seat.slug}`,
          ...follow,
          setSeat,
        });
        return variant === 'suggestion' ? (
          <SuggestionRow
            kind="electorate"
            name={seat.name}
            secondary={secondary}
            matches={matched(q)}
            href={href}
            menu={menu}
            testID={rowID}
          />
        ) : (
          <LinkRow
            title={seat.name}
            detail={secondary}
            symbol="map"
            href={href}
            {...split}
            menu={menu}
            testID={rowID}
          />
        );
      }}
    </WithSeat>
  );
}

function BillMatch({
  bill,
  q,
  variant,
  testID,
}: MatchRowProps & {
  bill: Extract<Match, { kind: 'bills' }>['item'];
}) {
  const title = bill.short_title || bill.title;
  const rowID = testID ?? `search-suggestion-bill-${bill.key}`;
  const href = billRoute(bill.key, title);
  const split = useSplitRow(variant === 'result' ? href : null, title);
  const introduced = bill.introduced
    ? `Introduced ${formatDate(bill.introduced, 'short')}`
    : null;
  if (variant === 'suggestion')
    return (
      <SuggestionRow
        kind="bill"
        name={title}
        secondary={[billStatusLabel(bill.status, billEnding(bill)), introduced]
          .filter(Boolean)
          .join(' · ')}
        matches={matched(q)}
        href={href}
        testID={rowID}
      />
    );
  return (
    <BillRow
      billKey={bill.key}
      title={title}
      status={billStatusLabel(bill.status, billEnding(bill))}
      rawStatus={bill.status}
      date={bill.introduced}
      meta={bill.portfolio ? { portfolio: bill.portfolio } : undefined}
      href={href}
      {...split}
      testID={rowID}
    />
  );
}

function PartyMatch({
  name,
  q,
  variant,
  testID,
}: MatchRowProps & { name: string }) {
  const follow = useRowFollow('party', name, name);
  const href = partyRoute(name);
  const split = useSplitRow(variant === 'result' ? href : null, name);
  const menu = rowMenus.place({
    title: name,
    path: `/subject/party/${encodeURIComponent(name)}`,
    ...follow,
  });
  const rowID = testID ?? `search-suggestion-party-${name}`;
  return variant === 'suggestion' ? (
    <SuggestionRow
      kind="party"
      name={name}
      matches={matched(q)}
      href={href}
      menu={menu}
      testID={rowID}
    />
  ) : (
    <LinkRow
      title={name}
      symbol="person.3"
      href={href}
      {...split}
      menu={menu}
      testID={rowID}
    />
  );
}

function TopicMatchRow({
  topic,
  compactTopic,
  q,
  variant,
  testID,
}: MatchRowProps & {
  topic: Extract<Match, { kind: 'topics' }>['item'];
}) {
  const rowID = testID ?? `search-suggestion-topic-${topic.slug}`;
  const href = topicRoute(topic.slug, {}, topic.title);
  const menu = rowMenus.record({
    title: topic.title,
    path: `/subject/topic/${topic.slug}`,
  });
  return variant === 'suggestion' ? (
    <SuggestionRow
      kind="topic"
      name={topic.title}
      secondary={compactTopic ? undefined : topic.description || undefined}
      matches={matched(q)}
      href={href}
      menu={menu}
      testID={rowID}
    />
  ) : (
    <LinkRow
      title={topic.title}
      detail={topic.description || undefined}
      symbol="number"
      href={href}
      menu={menu}
      testID={rowID}
    />
  );
}

/**
 * Where a result row opens, for the iPad pane's first selection: null for
 * a person whose identity is not yet resolved and for topics (they push).
 */
export function matchRoute(match: Match, sources: RowSources) {
  switch (match.kind) {
    case 'people': {
      const id = canonicalId(match.item, sources);
      return id ? personRoute(id, match.item.name) : null;
    }
    case 'electorates':
      return electorateRoute(
        match.item.electorate_id,
        undefined,
        match.item.name,
      );
    case 'bills':
      return billRoute(
        match.item.key,
        match.item.short_title || match.item.title,
      );
    case 'parties':
      return partyRoute(match.item.name);
    case 'topics':
      return null;
  }
}

/** Opens a page on opax.com.au when its native route can't be resolved. */
export const openWeb = (path: string, title: string) =>
  void openOnWeb(path, title);
