import { PullRefresh } from './people/PullRefresh';
import { PARTY_NOT_RECORDED, isPartyLabel } from '../design/party';
import { isVictorian } from '../design/authorisation';
import { RecordNameLink } from '../design/record';
import { RouteOptions } from '../navigation/preview';
import { router, useLocalSearchParams } from 'expo-router';
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type ScrollView,
} from 'react-native';
import type { Electorate as Seat } from '../api/catalogs';
import { ApiError } from '../api/errors';
import { catalogs } from '../api/runtime';
import { useAccessibilitySize } from '../design/accessibility';
import { formatDate, titleWith, unbroken } from '../design/format';
import { useHeaderBottom } from '../design/useHeaderBottom';
import { Icon } from '../design/icon';
import { confirmAction } from '../design/menu';
import {
  CHAMBER_NOT_RECORDED,
  chamberName,
  jurisdictionName,
} from '../design/parliament';
import {
  ContentUnavailable,
  FollowButton,
  Group,
  Heading,
  IconButton,
  InsetGroup,
  LinkRow,
  PageFoot,
  PartyLabel,
  Screen,
  SectionHeader,
  Skeleton,
  SkeletonCrossfade,
  StatStrip,
  Text,
  TitleAnchor,
  ValueRow,
  copy,
} from '../design/primitives';
import { RowLink, rowMenus, type RowMenuAction } from '../design/row-link';
import {
  ownsRowPadding,
  useRowCellStyle,
  useRowHighlight,
  useRowInset,
} from '../design/row-padding';
import { symbols } from '../design/symbols';
import { minimumTarget, rhythm } from '../design/tokens';
import { glassBar, headerItems, pageItems } from '../navigation/chrome';
import { openOnWeb, openSource } from '../navigation/external';
import { webFallback } from '../navigation/web-fallback';
import {
  directoryRoute,
  electionRoute,
  electorateDateRoute,
  electorateRoute,
  membersRoute,
  partyRoute,
  personRoute,
} from '../navigation/routes';
import { copyRecordLink, shareRecord } from '../navigation/share';
import { presentSource } from '../navigation/sheets';
import { useOpenAsk } from './ask/open';
import { onElectorateDate } from './directories/ElectorateDateSheet';
import {
  DatedMembers,
  ElectorateHistory,
} from './directories/ElectorateHistory';
import { vicSeatRoute } from '../navigation/routes/vic-election';
import { stateElectionGuide, validDate } from './directories/model';
import {
  OutlineMap,
  OutlineSource,
  hasOutline,
  outlineSourceDetails,
} from './electorate-map/OutlineMap';
import { StateLocator } from './electorate-map/StateLocator';
import { AddedSinceGroup } from './follows/AddedSinceGroup';
import { followKey } from './follows/store';
import { useFollowStates } from './follows/useFollowStates';
import { SeatGrants } from './money-public/SeatGrants';
import {
  BlockSource,
  combinedBlock,
  representationBlock,
} from './your-mp/Evidence';
import { FaceStackRow, byFamilyName } from './your-mp/FaceStackRow';
import { RepresentativeRows, sinceLine } from './your-mp/RepresentativeRows';
import {
  endedParliaments,
  endedTermDay,
  endedTermLine,
  termEndedFor,
} from './your-mp/term-ended';
import {
  censusHeadline,
  censusOtherRows,
  electionSummary,
  electionsNewestFirst,
  winnerResult,
  newestCensus,
  type ElectionRecord,
} from './your-mp/election-summary';
import {
  representativeProfile,
  type Directory,
  memberCoverage,
  memberCoverageNote,
  type ElectorateView,
} from './your-mp/model';
import { useSetAsMyElectorate } from './your-mp/useSetAsMyElectorate';

export interface LoadedElectorate {
  directory: Directory;
  view: ElectorateView;
  seat: Seat;
  stale: boolean;
  savedAt: number | null;
}

/** The directory row and the seat's file, checked to be the same seat. */
export async function loadElectorate(id: string): Promise<LoadedElectorate> {
  const directory = await catalogs.directory();
  const seat = directory.electorates.data.electorates.find(
    (s) => s.electorate_id === id || s.slug === id,
  );
  if (!seat)
    throw new ApiError('not-found', 'We couldn’t find this electorate.');
  const result = await catalogs.electorateFor(seat.detail_url);
  if (result.data.identity.data?.id !== seat.electorate_id)
    throw new ApiError('invalid-data', 'This electorate couldn’t be loaded.');
  return {
    directory,
    view: result.data,
    seat,
    stale: !!result.stale,
    savedAt: result.savedAt ?? null,
  };
}

/** The identity line, said once: where the seat sits. */
export function identityLine(identity: {
  chamber: string;
  jurisdiction: string;
  state: string;
}): string {
  const state =
    jurisdictionName(identity.state) ??
    jurisdictionName(identity.jurisdiction) ??
    '';
  if (identity.jurisdiction === 'federal')
    return identity.chamber === 'senate'
      ? `Senate, ${state}`
      : `House of Representatives, ${state}`;
  if (identity.jurisdiction.toLowerCase() === 'vic')
    return /_(lc|uh)$|council/i.test(identity.chamber)
      ? 'Legislative Council region, Victoria'
      : 'Legislative Assembly district, Victoria';
  // State chamber names already include the jurisdiction. SA and Tasmania
  // elect a House of Assembly, and some electorates have several members.
  return (
    chamberName(identity.chamber, identity.jurisdiction) ??
    (state || CHAMBER_NOT_RECORDED)
  );
}

export default function Electorate() {
  const { id, asof, section } = useLocalSearchParams<{
    id: string;
    asof?: string;
    section?: string;
  }>();
  return (
    <ElectorateScreen
      key={id}
      id={id}
      initialDate={asof}
      section={section === 'changes' ? 'changes' : undefined}
    />
  );
}

interface ElectorateScreenProps {
  id: string;
  embedded?: boolean;
  initialDate?: string;
  section?: 'changes';
}

/** Embedded panes can reuse this component for a different electorate. */
export function ElectorateScreen(props: ElectorateScreenProps) {
  return <ElectorateContent key={props.id} {...props} />;
}

function ElectorateContent({
  id,
  embedded = false,
  initialDate = '',
  section,
}: ElectorateScreenProps) {
  const [chosen, setChosen] = useState<string | null>(null);
  const asof =
    chosen ?? (initialDate && validDate(initialDate) ? initialDate : '');
  const [loaded, setLoaded] = useState<LoadedElectorate | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => {
    let active = true;
    loadElectorate(id)
      .then((value) => {
        if (active) {
          setLoaded(value);
          setFailure(null);
        }
      })
      .catch((error: unknown) => {
        if (active)
          setFailure(
            error instanceof ApiError
              ? error
              : new ApiError('http', 'This electorate couldn’t be loaded.'),
          );
      })
      .finally(() => {
        if (active) setRefreshing(false);
      });
    return () => {
      active = false;
    };
  }, [id, attempt]);
  useEffect(
    () =>
      onElectorateDate((seatId, date) => {
        if (
          seatId === id ||
          seatId === loaded?.seat.electorate_id ||
          seatId === loaded?.seat.slug
        )
          setChosen(date);
      }),
    [id, loaded],
  );
  const refresh = () => {
    setRefreshing(true);
    setAttempt((n) => n + 1);
  };
  const scroll = useRef<ScrollView>(null);
  const headerBottom = useHeaderBottom();
  const identity = loaded?.view.identity.data;
  const offline = failure?.code === 'offline' || failure?.code === 'timeout';
  // A missing seat takes the shared not-found pattern (sweep 2, item 2) on a
  // page of its own, like the members and topic pages: centred on paper,
  // nothing to refresh. Of those pages only this route has a glass bar
  // (iOS 26 and later), so its page runs under the bar: the centred column grows to the
  // whole window while UIKit insets it by the bar, and the block sat half
  // the bar's height (58 pt) below the other six on the device. Padding the
  // block by the bar lifts it that half.
  if (!loaded && failure?.code === 'not-found')
    return (
      <>
        {embedded ? null : <ElectorateBar loaded={null} asof={asof} />}
        <Screen centred testID="electorate-screen">
          <View
            testID="electorate-not-found"
            style={{
              paddingBottom: !embedded && glassBar() ? headerBottom : 0,
            }}
          >
            <ContentUnavailable
              symbol="map"
              title="This electorate isn’t in OPAX"
              body="It may have been renamed or abolished."
              action={{
                label: 'Search electorates',
                onPress: () => router.navigate(directoryRoute('electorate')),
                testID: 'electorate-not-found-search',
              }}
              secondary={webFallback(
                `/subject/electorate/${encodeURIComponent(id)}`,
                'Electorate',
                'electorate-not-found-web',
              )}
              testID="electorate-error"
            />
          </View>
        </Screen>
      </>
    );
  return (
    <>
      {embedded ? null : <ElectorateBar loaded={loaded} asof={asof} />}
      <Screen
        grouped
        column="readable"
        testID="electorate-screen"
        // The seat's name joins the bar once its heading has scrolled away.
        titleInContent
        barTitle={loaded?.seat.name}
        scrollRef={scroll}
        offline={loaded?.stale ? { savedAt: loaded.savedAt } : null}
        refreshControl={
          <PullRefresh refreshing={refreshing} onRefresh={refresh} />
        }
      >
        <SkeletonCrossfade
          loading={!loaded && !failure}
          ready={!!loaded}
          cached={!!loaded?.stale}
          cachedAt={loaded?.savedAt}
          sectioned
          skeleton={<ElectorateSkeleton />}
        >
          {failure && !loaded ? (
            <ContentUnavailable
              symbol={offline ? 'wifi.slash' : 'exclamationmark.triangle'}
              title={
                offline ? copy.notSaved : 'This electorate couldn’t be loaded.'
              }
              body={offline ? copy.notSavedBody : undefined}
              action={
                offline
                  ? undefined
                  : {
                      label: copy.tryAgain,
                      onPress: refresh,
                      testID: 'electorate-retry',
                    }
              }
              testID="electorate-error"
            />
          ) : null}
          {loaded && identity ? (
            <ElectoratePage
              loaded={loaded}
              asof={asof}
              embedded={embedded}
              section={section}
              scroll={scroll}
              onDate={setChosen}
            />
          ) : null}
        </SkeletonCrossfade>
      </Screen>
    </>
  );
}

function ElectorateSkeleton() {
  return (
    <Skeleton
      shape="electorate-profile"
      label="Loading the electorate"
      testID="electorate-loading"
      onSunken
    />
  );
}

/** The centre stays blank; the content heading names this screen. */
function ElectorateBar({
  loaded,
  asof,
}: {
  loaded: LoadedElectorate | null;
  asof: string;
}) {
  const { share, menu } = useElectorateMenu(loaded?.seat ?? pendingSeat, asof);
  return (
    <RouteOptions
      stableItems
      options={{
        // Route metadata names subsequent Back buttons without drawing a title.
        title: loaded?.seat.name ?? '',
        ...headerItems(
          loaded
            ? pageItems({ name: loaded.seat.name, share, menu })
            : undefined,
        ),
      }}
    />
  );
}

const NO_MEMBER_NOTE =
  'A date with no recorded member does not establish a vacancy.';

/** The menu hook cannot offer to save a seat until its identity is known. */
const pendingSeat = {
  electorate_id: '',
  name: '',
  jurisdiction: '',
  chamber: '',
  status: 'historical',
} as Seat;

/** The ⋯ items in order; a hidden item is left out, never disabled. */
export function useElectorateMenu(
  seat: Seat,
  asof: string,
  onViewDate?: () => void,
): { share: () => void; menu: RowMenuAction[] } {
  const setMine = useSetAsMyElectorate(seat);
  const openAsk = useOpenAsk();
  const path = `${seat.url}${asof ? `?asof=${asof}` : ''}`;
  const target = { path, title: seat.name };
  const menu: RowMenuAction[] = [
    ...(setMine.visible
      ? [
          {
            title: setMine.label,
            symbol: 'building.columns' as const,
            onPress: () => {
              void setMine.run();
            },
          },
        ]
      : []),
    {
      title: 'View on a date',
      symbol: 'calendar',
      onPress:
        onViewDate ??
        (() =>
          router.push(
            electorateDateRoute(seat.electorate_id, asof || undefined),
          )),
    },
    {
      title: `Ask about ${seat.name}`,
      symbol: 'text.bubble',
      onPress: () =>
        openAsk(
          { question: `What has parliament said about ${seat.name}?` },
          seat.name,
        ),
    },
    {
      title: copy.copyLink,
      symbol: 'link',
      onPress: () => {
        void copyRecordLink(path);
      },
    },
    {
      title: copy.openOnWeb,
      symbol: 'arrow.up.right.square',
      onPress: () => {
        void openOnWeb(path, seat.name, { preferNative: false });
      },
    },
  ];
  return {
    share: () => {
      void shareRecord(target);
    },
    menu,
  };
}

/** Embedded panes (iPad, Talk) have no bar: the ⋯ items as one button. */
function EmbeddedMenu({ seat, asof }: { seat: Seat; asof: string }) {
  const { share, menu } = useElectorateMenu(seat, asof);
  // The button's own frame, so an iOS popover points at it.
  const trigger = useRef<View>(null);
  return (
    <View style={{ alignItems: 'flex-end' }}>
      <View ref={trigger} collapsable={false}>
        <IconButton
          symbol="ellipsis.circle"
          accessibilityLabel={`More for ${seat.name}`}
          testID="electorate-more"
          onPress={() =>
            confirmAction(
              seat.name,
              [
                { title: copy.share, onPress: share },
                ...menu.flatMap((item) =>
                  'items' in item
                    ? []
                    : [{ title: item.title, onPress: item.onPress }],
                ),
              ],
              trigger.current ?? undefined,
            )
          }
        />
      </View>
    </View>
  );
}

/** The follow's "Added since" group, when the reader follows this seat. */
function useElectorateChanges(seatId: string) {
  const { follows, states } = useFollowStates();
  const follow = follows?.find(
    (f) => f.kind === 'electorate' && f.id === seatId,
  );
  const state = follow ? states.get(followKey(follow)) : undefined;
  return follow && state?.status === 'ready' ? { follow, state } : null;
}

function ElectoratePage({
  loaded,
  asof,
  embedded,
  section,
  scroll,
  onDate,
}: {
  loaded: LoadedElectorate;
  asof: string;
  embedded: boolean;
  section?: 'changes';
  scroll: RefObject<ScrollView | null>;
  onDate: (date: string) => void;
}) {
  const { view, seat } = loaded;
  const identity = view.identity.data!;
  const changes = useElectorateChanges(identity.id);
  const { height: windowHeight } = useWindowDimensions();
  const scrolled = useRef(false);
  const outline = hasOutline(view.boundaries);
  const abolished = identity.status === 'historical';
  const victorian = identity.jurisdiction.toLowerCase() === 'vic';
  const upper = /_(lc|uh)$/i.test(identity.chamber);
  const region =
    victorian && !upper
      ? view.related.find((r) => r.kind === 'within_upper_house')
      : undefined;
  const districts =
    victorian && upper
      ? view.related
          .filter(
            (r) =>
              r.related.jurisdiction === identity.jurisdiction &&
              r.related.chamber !== identity.chamber,
          )
          .sort((a, b) => a.related.name.localeCompare(b.related.name))
      : [];
  const sourceDetails = outlineSourceDetails(
    view.boundaries,
    identity.jurisdiction,
  );
  const page: ReactNode[] = [];
  // 1, 2. The outline with its source as its caption.
  if (outline)
    page.push(
      <Group key="outline" gap={rhythm.heading} testID="electorate-map">
        {/* The state locator takes the block's top trailing corner, beside
            the outline, never over it (sweep 1 item 8). */}
        <View style={styles.mapRow}>
          <View style={styles.mapMain}>
            <OutlineMap
              boundaries={view.boundaries}
              name={identity.name}
              state={identity.state}
              variant="header"
              ground="sunken"
              onSources={
                sourceDetails ? () => presentSource(sourceDetails) : undefined
              }
            />
          </View>
          <StateLocator boundaries={view.boundaries} state={identity.state} />
        </View>
        <OutlineSource
          boundaries={view.boundaries}
          jurisdiction={identity.jurisdiction}
        />
      </Group>,
    );
  // 3. Title block.
  page.push(
    <Group key="title" gap={rhythm.tight}>
      <Group gap={rhythm.line}>
        <TitleAnchor>
          <Heading level={1} kind="page" testID="electorate-name">
            {identity.name}
          </Heading>
        </TitleAnchor>
        <Text wordSafe variant="secondary" testID="electorate-identity">
          {identityLine(identity)}
        </Text>
        {abolished ? (
          <Text wordSafe variant="secondary" testID="electorate-abolished">
            Abolished.
          </Text>
        ) : null}
      </Group>
      <View style={{ alignItems: 'flex-start' }}>
        <FollowButton
          kind="electorate"
          id={identity.id}
          title={identity.name}
          testID="electorate-follow"
        />
      </View>
      {embedded ? <EmbeddedMenu seat={seat} asof={asof} /> : null}
    </Group>,
  );
  // Added since, after the title block (follow.md 13.2).
  if (
    changes &&
    changes.state.status === 'ready' &&
    changes.state.changes.length
  )
    page.push(
      <View
        key="changes"
        collapsable={false}
        onLayout={(e) => {
          const { y } = e.nativeEvent.layout;
          if (section === 'changes' && !scrolled.current) {
            scrolled.current = true;
            // Only when the group would start below the first screen.
            if (y > windowHeight * 0.6)
              scroll.current?.scrollTo({
                y: Math.max(0, y - rhythm.block),
                animated: false,
              });
          }
        }}
      >
        <AddedSinceGroup
          follow={changes.follow}
          changes={changes.state.changes}
          current={changes.state.current}
          stale={changes.state.stale}
          savedAt={changes.state.savedAt}
          testID="electorate-added-since"
          onRowPress={(change) => {
            if (change.record?.kind === 'member' && change.record.slug) return;
            const key = change.record?.key;
            const record = view.elections.find(
              (b) => b.data?.election_id === key,
            );
            if (record?.data)
              router.push(electionRoute(identity.id, record.data.election_id));
          }}
        />
      </View>,
    );
  // 4. Region row or a region's districts.
  if (region)
    page.push(
      <InsetGroup key="region" testID="electorate-region">
        <LinkRow
          title={`In ${region.related.name}`}
          href={electorateRoute(region.related.electorate_id)}
          testID="electorate-region-row"
        />
      </InsetGroup>,
    );
  if (districts.length)
    page.push(
      <View key="districts" style={{ gap: rhythm.heading }}>
        <SectionHeader title="Districts" />
        <InsetGroup testID="electorate-districts">
          {districts.map((d) => (
            <LinkRow
              key={d.related.electorate_id}
              title={d.related.name}
              href={electorateRoute(d.related.electorate_id)}
              testID={`electorate-district-${d.related.slug}`}
            />
          ))}
        </InsetGroup>
      </View>,
    );
  // 5. Members, past members and the dated view, under one source line.
  page.push(
    <MembersSection
      key="members"
      loaded={loaded}
      asof={asof}
      onBackToToday={() => onDate('')}
    />,
  );
  // 6. Elections.
  const elections = electionsNewestFirst(
    view.elections.map((b) => b.data).filter((e): e is ElectionRecord => !!e),
  );
  if (elections.length)
    page.push(
      <View
        key="elections"
        testID="electorate-elections"
        style={{ gap: rhythm.heading }}
      >
        <SectionHeader title="Elections" />
        <InsetGroup>
          {elections.map((e, i) => (
            <ElectionRow
              key={e.election_id}
              record={e}
              directory={loaded.directory}
              seatId={identity.id}
              jurisdiction={identity.jurisdiction}
              testID={`election-row-${i}`}
            />
          ))}
        </InsetGroup>
        <BlockSource
          block={combinedBlock(view.elections)}
          title="About these elections"
          testID="electorate-elections-source"
        />
      </View>,
    );
  const guide =
    !asof &&
    identity.status === 'current' &&
    identity.jurisdiction === seat.jurisdiction &&
    identity.chamber === seat.chamber &&
    identity.name === seat.name
      ? stateElectionGuide(seat)
      : null;
  if (guide?.state === 'vic') {
    page.push(
      <View key="vic-election" style={{ gap: rhythm.heading }}>
        <SectionHeader title="Victorian state election" />
        <InsetGroup>
          <LinkRow
            title={`${guide.label} for ${identity.name}`}
            detail={
              guide.council
                ? 'Five elected members and the official result'
                : 'Votes after preferences and the official result'
            }
            href={vicSeatRoute(guide.district)}
            testID="electorate-vic-result"
          />
        </InsetGroup>
      </View>,
    );
  }
  if (guide?.state === 'nsw') {
    const title = `2023 results for ${identity.name} and 2027 voting dates`;
    page.push(
      <View key="nsw-election" style={{ gap: rhythm.heading }}>
        <SectionHeader title="NSW state election" />
        <InsetGroup>
          <LinkRow
            title={title}
            detail="OPAX district guide"
            external
            onPress={() =>
              void openOnWeb(`/nsw-election-2027/${guide.district}`, title, {
                preferNative: false,
              })
            }
            testID="electorate-nsw-guide"
          />
          <LinkRow
            title="Check your district by address"
            detail="NSW Electoral Commission"
            external
            onPress={() =>
              void openSource(
                'https://elections.nsw.gov.au/elections/find-my-electorate',
                'NSW Electoral Commission',
              )
            }
            testID="electorate-nsw-finder"
          />
        </InsetGroup>
      </View>,
    );
  }

  // 7. Census.
  const census = newestCensus(view);
  const headline = censusHeadline(census);
  const censusBlock = view.census.find((b) => b.data === census);
  if (census && headline && censusBlock) {
    const others = censusOtherRows(census);
    page.push(
      <View
        key="census"
        testID="electorate-census"
        style={{ gap: rhythm.heading }}
      >
        <SectionHeader title={headline.label} />
        <StatStrip
          tiles={headline.rows.map((r) => ({
            value: r.value,
            label:
              r.key === 'population'
                ? 'people'
                : r.label.toLocaleLowerCase('en-AU'),
          }))}
          testID="electorate-census-strip"
        />
        <Text wordSafe variant="footnote" tone="inkSoft">
          Not adjusted for boundary changes since the Census.
        </Text>
        {others.length ? (
          <InsetGroup>
            {others.map((r) => (
              <ValueRow key={r.key} label={r.label} value={r.value} />
            ))}
          </InsetGroup>
        ) : null}
        <BlockSource
          block={censusBlock}
          title="About the Census figures"
          notes={[
            `Census figures are for the electorate’s boundaries at the ${census.year} Census. Not adjusted for boundary changes since the Census.`,
          ]}
          testID="electorate-census-source"
        />
      </View>,
    );
  }
  // 8. Grants: federal House seats that still exist.
  if (
    identity.jurisdiction === 'federal' &&
    identity.chamber === 'representatives' &&
    !abolished
  )
    page.push(
      <SeatGrants
        variant="seat-home"
        key="grants"
        name={identity.name}
        state={identity.state}
        eligible
      />,
    );
  // 9. Authorisation on Victorian electorates only.
  if (isVictorian(identity.jurisdiction))
    page.push(
      <View key="authorisation" testID="electorate-authorisation">
        <PageFoot variant="authorised" jurisdiction={identity.jurisdiction} />
      </View>,
    );
  // 10. The page's end, for journeys that scroll to it.
  page.push(
    <View
      key="end"
      testID="electorate-end"
      collapsable={false}
      style={styles.end}
    />,
  );
  return <>{page}</>;
}

function MembersSection({
  loaded,
  asof,
  onBackToToday,
}: {
  loaded: LoadedElectorate;
  asof: string;
  onBackToToday: () => void;
}) {
  const { view, directory } = loaded;
  const identity = view.identity.data!;
  const abolished = identity.status === 'historical';
  const rows = [...(view.representatives.data ?? [])].sort(
    byFamilyName((r) => r.person.name),
  );
  const many = view.capacity > 1 || rows.length > 1;
  const senate = identity.chamber === 'senate';
  const shown = rows.length > 6 ? rows.slice(0, 6) : rows;
  // The seat's house has no members while its Parliament's term has ended
  // for an election: the rows are its last members, and the section says so.
  const term = abolished
    ? null
    : termEndedFor(
        identity,
        endedParliaments(directory.electorates.data.electorates),
      );
  // A chosen date on or after the day the term ended has no member either:
  // whoever the record holds for that day is the seat's last member. Dates
  // before it stay dated history.
  const ended = term && (!asof || asof >= endedTermDay(term)) ? term : null;
  const coverage =
    !ended &&
    !asof &&
    !abolished &&
    memberCoverage(rows.length, view.capacity, view.representatives.asAt);
  const header =
    asof && !ended
      ? `${many ? 'Members' : 'Member'} on ${formatDate(asof)}`
      : abolished
        ? 'Past members'
        : ended
          ? many
            ? 'Last members'
            : 'Last member'
          : many
            ? 'Members'
            : 'Member';
  const observed =
    view.terms
      .map((t) => t.observed_through)
      .sort()
      .at(-1) ?? null;
  // The members' own sources (rosters, terms, identities), never the seat's
  // boundary or relation files: see `memberSources`.
  const block = representationBlock({
    ...combinedBlock([view.identity, view.representatives]),
    sources: view.representatives.sources,
    asAt: observed ?? view.representatives.asAt ?? view.identity.asAt,
  });
  return (
    <View testID="electorate-members" style={{ gap: rhythm.heading }}>
      <SectionHeader title={header} testID="electorate-members-heading" />
      {coverage ? (
        <Text wordSafe variant="secondary" testID="electorate-members-coverage">
          {coverage}. {memberCoverageNote}
        </Text>
      ) : null}
      {ended ? (
        <Text wordSafe variant="secondary" testID="electorate-term-ended">
          {endedTermLine(ended)}
        </Text>
      ) : null}
      {asof ? (
        <DatedMembers
          view={view}
          directory={directory}
          asof={asof}
          onBackToToday={onBackToToday}
        />
      ) : abolished ? null : rows.length ? (
        <InsetGroup>
          <RepresentativeRows
            rows={shown}
            directory={directory}
            id="electorate-member"
            wrap={false}
            detailFor={(personId) =>
              ended ? null : sinceLine(view.terms, personId)
            }
          />
          {rows.length > shown.length ? (
            <FaceStackRow
              title={
                coverage
                  ? 'View the listed members'
                  : `All ${rows.length} ${senate ? 'senators' : 'members'}`
              }
              people={rows.map((r) => ({
                name: r.person.name,
                slug: representativeProfile(r.person_id, directory)?.slug,
              }))}
              href={membersRoute(identity.id)}
              testID="electorate-members-all"
            />
          ) : null}
        </InsetGroup>
      ) : (
        <Text wordSafe testID="electorate-no-member">
          No member is recorded for this seat yet.
        </Text>
      )}
      <ElectorateHistory
        view={view}
        directory={directory}
        header={!abolished || !!asof}
      />
      {/* With no member source there is nothing to cite, and no line; the
          caveat that matters most on such a seat is said in place. */}
      {block.sources.length ? (
        <BlockSource
          block={block}
          title="About the members"
          notes={[
            'Election winners and present-day representation can differ.',
            NO_MEMBER_NOTE,
            'Gaps in the history mean the records do not cover that time.',
          ]}
          testID="electorate-representatives-source"
        />
      ) : (
        <Text
          wordSafe
          variant="footnote"
          tone="inkSoft"
          testID="electorate-no-member-note"
        >
          {NO_MEMBER_NOTE}
        </Text>
      )}
    </View>
  );
}

/**
 * One election, closed: its title and date on one line, then the winner and
 * party, then the two-candidate result when the record carries it.
 */
function ElectionRow({
  record,
  directory,
  seatId,
  jurisdiction,
  testID,
}: {
  record: ElectionRecord;
  directory: Directory;
  seatId: string;
  jurisdiction: string;
  testID: string;
}) {
  const cellStyle = useRowCellStyle();
  const highlight = useRowHighlight();
  useRowInset(0);
  const summary = electionSummary(record, jurisdiction);
  const winner = summary.winner;
  const profile = winner?.personId
    ? representativeProfile(winner.personId, directory)
    : null;
  const winnerHref = profile
    ? personRoute(profile.slug, winner!.name)
    : undefined;
  const href = electionRoute(seatId, summary.key);
  // The date joins the title's line and never breaks inside itself. Its
  // dot goes with it, so a wrap never leaves the dot at a line's end. At
  // accessibility sizes the title always wraps: the date has its own line
  // there, with no dot.
  const stacked = useAccessibilitySize();
  const date = formatDate(summary.date, 'short');
  const result = winnerResult(record);
  const label = [
    summary.title,
    formatDate(summary.date),
    summary.winner
      ? `${summary.winner.name}, ${summary.winner.party ?? PARTY_NOT_RECORDED}`
      : null,
    result,
  ]
    .filter(Boolean)
    .join('. ');
  return (
    <RowLink
      href={href}
      menu={rowMenus.record({
        title: summary.title,
        path: `/subject/electorate/${seatId}`,
      })}
      preview={false}
    >
      <Pressable
        testID={testID}
        accessible
        accessibilityRole="link"
        accessibilityLabel={label}
        accessibilityHint="Opens the election"
        accessibilityActions={[
          ...(winnerHref
            ? [{ name: 'winner', label: `Open ${winner!.name}` }]
            : []),
          ...(isPartyLabel(winner?.party)
            ? [{ name: 'party', label: `Open ${winner!.party} party page` }]
            : []),
        ]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === 'winner' && winnerHref)
            router.push(winnerHref);
          if (event.nativeEvent.actionName === 'party' && winner?.party)
            router.push(partyRoute(winner.party));
        }}
        onPress={() => router.push(href)}
        style={({ pressed }) => [
          styles.electionRow,
          cellStyle,
          pressed && { backgroundColor: highlight },
        ]}
      >
        <View style={styles.electionWords}>
          <Text
            wordSafe
            variant="subsectionTitle"
            accessibilityRole="text"
            testID={`${testID}-title`}
          >
            {date && !stacked ? titleWith(summary.title, date) : summary.title}
          </Text>
          {date && stacked ? (
            <Text
              // Word-safe, as the title is: at the largest sizes a date is
              // wider than a phone's column and would break inside a number.
              wordSafe
              variant="subsectionTitle"
              accessibilityRole="text"
              testID={`${testID}-date`}
            >
              {unbroken(date)}
            </Text>
          ) : null}
          {summary.winner ? (
            <>
              <RecordNameLink
                name={summary.winner.name}
                href={winnerHref}
                testID={`${testID}-winner`}
              />
              {/* The compact party link's touch area reaches 24 pt below
                  its text, to 44 pt in all. A row with no result reserves
                  that room. A row with a result has the result line there
                  instead of an empty band, and the line takes no touches
                  (below), so the band under the link is still the link's. */}
              <View style={result ? undefined : styles.party}>
                <PartyLabel
                  party={summary.winner.party}
                  status="unknown"
                  nested
                  linked
                  compact
                />
              </View>
            </>
          ) : null}
          {result ? (
            // A later sibling wins a touch over the party link's reach, so
            // the result line stands aside: a touch on it lands on the
            // link where the link reaches, and on the row everywhere else.
            <View pointerEvents="none" testID={`${testID}-result-frame`}>
              <Text wordSafe variant="secondary" testID={`${testID}-result`}>
                {result}
              </Text>
            </View>
          ) : null}
        </View>
        <Icon name={symbols.chevron} size={13} maxScale={1.5} tone="inkSoft" />
      </Pressable>
    </RowLink>
  );
}
ownsRowPadding(ElectionRow);

const styles = StyleSheet.create({
  electionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: rhythm.tight,
    paddingVertical: rhythm.row,
    minHeight: minimumTarget,
  },
  electionWords: { flex: 1, gap: rhythm.line },
  mapRow: { flexDirection: 'row', alignItems: 'flex-start' },
  mapMain: { flex: 1, minWidth: 0 },
  party: { minHeight: minimumTarget },
  end: { height: 1 },
});
