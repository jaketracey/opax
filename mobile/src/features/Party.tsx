import {
  partyReturnScope,
  mapSourcesScope,
  partyRecordsScope,
} from './money/records';
import { PullRefresh } from './people/PullRefresh';
import { associatedLine, donorAssociatedTo } from '../api/associated';
import { RouteOptions } from '../navigation/preview';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { Platform, StyleSheet, View, type ScrollView } from 'react-native';
import type { PartyPageRecord } from '../api/catalogs';
import { nameKey } from '../api/ids';
import type { PartyEndedMember, PartyMember } from '../api/party-page';
import { apiClient, catalogs, portraits } from '../api/runtime';
import { useAccessibilitySize, useReduceMotion } from '../design/accessibility';
import { useLayout } from '../design/adaptive';
import { Disclosure } from '../design/disclosure';
import {
  counted,
  disclosureYearNote,
  formatCount,
  formatFinancialYear,
  formatDate,
  formatMoney,
  formatMoneyCompact,
  moneyAccessibilityLabel,
} from '../design/format';
import { Group, Screen, Section, TitleAnchor } from '../design/layout';
import { chamberName, stateParliamentName } from '../design/parliament';
import { isPartyLabel, partyRename, partySlug } from '../design/party';
import type { PartyRename } from '../design/party-renames';
import { FaceStack, PersonRow } from '../design/people';
import { StatStrip, type StatTileProps } from '../design/record';
import { DivisionRow, LinkRow, MoneyRow } from '../design/rows';
import { SourceLine } from '../design/source';
import {
  ContentUnavailable,
  InlineError,
  LoadingState,
  Skeleton,
} from '../design/states';
import { Text } from '../design/text';
import { rhythm } from '../design/tokens';
import { useHeaderBottom } from '../design/useHeaderBottom';
import { headerItems, pageItems } from '../navigation/chrome';
import { openOnWeb } from '../navigation/external';
import {
  billRoute,
  moneyRecordRoute,
  partySourcesRoute,
  personRoute,
} from '../navigation/routes';
import type { PartySection } from '../navigation/routes/people';
import { shareRecord } from '../navigation/share';
import {
  divisionMeta,
  divisionMotion,
  divisionTitle,
  isProcedural,
  outcomeWord,
} from './bills/divisions';
import { chamberLabel } from './bills/filters';
import { useCatalogRecord } from './bills/useCatalogRecord';
import { CachedPortrait } from './CachedPortrait';
import { AddedSinceGroup } from './follows/AddedSinceGroup';
import type { Change } from './follows/changes';
import { NewDot } from './follows/NewDot';
import { followKey, useFollows } from './follows/store';
import { useFollowStates } from './follows/useFollowStates';
import { ProfileBlock } from './people/Block';
import {
  endedTermLine,
  lastMemberFor,
  type EndedTerm,
} from './your-mp/term-ended';
import { decodeMoneyGraph, moneyCatalogs, type MoneyGraph } from './money/data';
import { associatedEntityRoute } from './money/record-routes';
import { donorNodeFor } from './money/lookup';
import { usePageActions } from './people/PageActions';
import { partyTimingID } from './people/party-timing';
import { createPartyPresentation } from './people/party-presentation';
import {
  FundingError,
  FundingLoading,
  PartyAccess,
  PartyDebts,
  PartyReturns,
  fundingNotes,
  hasFunding,
  usePartyFunding,
} from './people/PartyDepth';
import { ProfileHeader } from './people/ProfileHeader';
import { MoreFromRecord } from './people/Sections';
import { SurfaceGrid } from './today/SurfaceGrid';
import { profileGrid } from './split/grid';

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const partyArrival = (v: unknown): PartySection | undefined =>
  v === 'members' || v === 'receipts' || v === 'changes' ? v : undefined;

async function openAssociatedEntity(name: string) {
  let graph: MoneyGraph | null = null;
  try {
    graph = (await apiClient.get(moneyCatalogs.federal.path, decodeMoneyGraph))
      .data;
  } catch {
    // A name search is still available when the donor index cannot be read.
  }
  router.push(associatedEntityRoute(name, graph));
}

/** Sitting party members across federal, state and territory parliaments. */
export const partyMembersRoute = (label: string, sitting = true): Href => ({
  pathname: '/directory',
  params: {
    kind: 'person',
    party: label,
    ...(sitting ? { sitting: '1' } : {}),
  },
});

export default function Party() {
  const params = useLocalSearchParams<{
    slug: string;
    name?: string;
    section?: string;
  }>();
  const slug = one(params.slug) ?? '';
  return (
    <PartyPage
      key={slug}
      input={one(params.name) ?? slug}
      arrival={partyArrival(one(params.section))}
    />
  );
}

type View_ = NonNullable<PartyPageRecord['data']>;

function AssociatedEntityRows({
  rows,
  party,
}: {
  rows: NonNullable<View_['associated']['data']>['rows'];
  party: string;
}) {
  const [graph, setGraph] = useState<MoneyGraph | null>();
  useEffect(() => {
    let active = true;
    void Promise.resolve()
      .then(() => apiClient.get(moneyCatalogs.federal.path, decodeMoneyGraph))
      .then(
        (record) => {
          if (active) setGraph(record?.data ?? null);
        },
        () => {
          if (active) setGraph(null);
        },
      );
    return () => {
      active = false;
    };
  }, [rows]);
  return (
    <View>
      {rows.slice(0, 8).map((entity, index) => (
        <LinkRow
          key={entity.name}
          title={entity.name}
          detail={[
            associatedLine(
              donorAssociatedTo(
                donorNodeFor({ name: entity.name }, graph ?? null),
                party,
              ),
            ),
            entity.year,
            entity.receipts !== null
              ? `receipts ${formatMoney(entity.receipts)}`
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
          onPress={() => openAssociatedEntity(entity.name)}
          testID={`party-associated-${index}`}
        />
      ))}
    </View>
  );
}

export function PartyPage({
  input,
  arrival,
  embedded = false,
}: {
  input: string;
  arrival?: PartySection;
  /** In an iPad split pane: no navigation bar items. */
  embedded?: boolean;
}) {
  // "Independent" is a label, not a party: no page, no read.
  const notAParty = !isPartyLabel(input) && /^independent/i.test(input);
  const presentation = useMemo(
    () =>
      Platform.OS === 'android' && input ? createPartyPresentation() : null,
    [input],
  );
  const load = useCallback(
    (
      refresh: boolean,
      publish: (record: PartyPageRecord) => void,
      signal?: AbortSignal,
    ) => {
      if (notAParty) return new Promise<PartyPageRecord>(() => {});
      // Refresh replaces the record atomically, so it cannot wait for a
      // title that an interrupted first load has not published yet.
      return presentation && !refresh
        ? catalogs.partyPage(input, refresh, publish, signal, () =>
            presentation.afterFrame(signal),
          )
        : catalogs.partyPage(input, refresh, publish, signal);
    },
    [input, notAParty, presentation],
  );
  const { record, error, refresh, retry, refreshing } = useCatalogRecord(load);
  const scroll = useRef<ScrollView>(null);
  const view = notAParty ? null : (record?.data ?? null);
  const label = view?.label ?? input;
  const webPath = `/subject/party/${encodeURIComponent(label)}`;
  const menu = usePageActions({ kind: 'party', name: label, webPath });
  const pending = notAParty ? (
    <ContentUnavailable
      symbol="person.3"
      title="Not a party"
      body="Independent members each have their own profile."
      action={{
        label: 'See independent members',
        onPress: () => router.push(partyMembersRoute('Independent', false)),
        testID: 'party-not-a-party-action',
      }}
      testID="party-not-a-party"
    />
  ) : record && !record.data ? (
    // A resolved absence after a successful catalog read: never Safari.
    <ContentUnavailable
      symbol="person.3"
      title="This party isn’t in OPAX’s records yet"
      body="Its page may be on opax.com.au."
      action={{
        label: 'Open on opax.com.au',
        onPress: () => void openOnWeb(webPath, input),
        testID: 'party-not-found-web',
      }}
      testID="party-not-found"
    />
  ) : error && !record ? (
    <ContentUnavailable
      symbol="exclamationmark.triangle"
      title="Couldn’t load this party"
      body="Check your connection and try again."
      action={{ label: 'Try again', onPress: retry, testID: 'party-retry' }}
      testID="party-error"
    />
  ) : !view ? (
    <>
      <LoadingState
        shape="text"
        count={2}
        label="Loading party"
        testID="party-loading"
      />
      <Skeleton shape="rows" count={3} label="Loading party" />
    </>
  ) : null;
  const loading = !!pending || !view;
  return (
    <>
      {embedded ? null : (
        <RouteOptions
          stableItems
          options={{
            // The back button on the next page names this one.
            title: view?.label ?? '',
            ...headerItems(
              view
                ? pageItems({
                    name: view.label,
                    share: () =>
                      void shareRecord({ path: webPath, title: view.label }),
                    menu,
                  })
                : undefined,
            ),
          }}
        />
      )}
      {/* One Screen for the loading state and the loaded page. Two of them
          meant a second scroll view mounting after the page was on screen;
          beside the Duo's rail UIKit carried such a view 24 pt past rest as
          the push ended, and the page was drawn there and then moved
          (3 of 6 opens from a scrolled page). The same scroll view, placed
          once with its page, has nothing to move. */}
      <Screen
        column="wide"
        testID="party-screen"
        titleInContent
        barTitle={loading ? undefined : label}
        scrollRef={scroll}
        // A missing party sits at the same centre as every other missing
        // record; the copy is its own.
        centred={loading && (notAParty || (!!record && !record.data))}
        // "Not a party" makes no read, so a pull would spin forever.
        refreshControl={
          notAParty ? undefined : (
            <PullRefresh refreshing={refreshing} onRefresh={refresh} />
          )
        }
      >
        {loading ? (
          pending
        ) : (
          <PartyContent
            view={view}
            scroll={scroll}
            afterFrame={presentation?.afterFrame}
            onTitleLayout={presentation?.didLayout}
            arrival={arrival}
            retry={retry}
          />
        )}
      </Screen>
    </>
  );
}

/**
 * The members to try for the Members row's faces, in order. The list can
 * open on members with no portrait (a new member, a state member), so the
 * people with one in the portrait index come first, federal members ahead
 * of state ones, each in the list's own order. Each person once.
 */
export function faceCandidates(
  members: readonly PartyMember[],
  hasPortrait: (member: PartyMember) => boolean,
): PartyMember[] {
  const seen = new Set<string>();
  const people = members.filter((m) => {
    if (seen.has(m.slug)) return false;
    seen.add(m.slug);
    return true;
  });
  const rank = (m: PartyMember) =>
    (hasPortrait(m) ? 0 : 2) + (m.jurisdiction === 'federal' ? 0 : 1);
  // Array.prototype.sort is stable: ties keep the list's order.
  return people.sort((a, b) => rank(a) - rank(b));
}

const FACES = 6;
/** At most this many portraits are read to find the six faces. */
const FACE_READS = 18;

/**
 * Up to six sitting members' portraits for the Members row, as other face
 * stacks show them: only faces that load. A portrait that fails is skipped
 * for the next member, never drawn as a blank circle. Six blank circles
 * hold the row's shape while the portraits load.
 */
export async function loadFaces(
  candidates: readonly PartyMember[],
  read: (member: PartyMember) => Promise<string | null>,
): Promise<string[]> {
  const found: string[] = [];
  const tries = candidates.slice(0, FACE_READS);
  for (let at = 0; at < tries.length && found.length < FACES; ) {
    const batch = tries.slice(at, at + FACES - found.length);
    at += batch.length;
    const uris = await Promise.all(batch.map((m) => read(m).catch(() => null)));
    for (const uri of uris) if (uri) found.push(uri);
  }
  return found;
}

function useFaces(
  members: readonly PartyMember[],
  afterFrame?: (signal?: AbortSignal) => Promise<void>,
) {
  const key = members.map((m) => `${m.jurisdiction}|${m.slug}`).join(',');
  const [faces, setFaces] = useState<{ key: string; uris: string[] }>();
  useEffect(() => {
    let active = true;
    const controller = afterFrame ? new AbortController() : undefined;
    const frame = afterFrame?.(controller?.signal) ?? Promise.resolve();
    frame
      .then(() => (active ? portraits?.list() : undefined))
      .catch(() => undefined)
      .then((listed) => {
        if (!active) return [];
        const slugs = new Set(listed?.map((p) => p.slug));
        const names = new Set(listed?.map((p) => nameKey(p.name)));
        return loadFaces(
          faceCandidates(
            members,
            (m) => slugs.has(m.slug) || names.has(nameKey(m.name)),
          ),
          async (m) =>
            (await portraits?.get({ name: m.name, slug: m.slug }))?.localURI ??
            null,
        );
      })
      .catch(() => [])
      .then((uris) => {
        if (active) setFaces({ key, uris });
      });
    return () => {
      active = false;
      controller?.abort();
    };
    // `key` names the members; `members` is the same list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, afterFrame]);
  return faces?.key === key
    ? faces.uris
    : Array.from({ length: Math.min(FACES, members.length) }, () => null);
}

function PartyContent({
  view,
  scroll,
  afterFrame,
  onTitleLayout,
  arrival,
  retry,
}: {
  view: View_;
  /** The page's one scroll view, owned by Party's Screen. */
  scroll: RefObject<ScrollView | null>;
  afterFrame?: (signal?: AbortSignal) => Promise<void>;
  onTitleLayout?: () => void;
  arrival?: PartySection;
  retry: () => void;
}) {
  const label = view.label;
  const rename = partyRename(label);
  const [titleTiming, setTitleTiming] = useState<string | undefined>();
  const y = useRef<Partial<Record<PartySection, number>>>({});
  const headerBottom = useHeaderBottom();
  const reduceMotion = useReduceMotion();
  const funding = usePartyFunding(afterFrame);
  const layout = useLayout();
  const members = view.members.data;
  const faces = useFaces(members?.current ?? [], afterFrame);

  // A tile, a change row or `?section=` asks for a section.
  const [goTo, setGoTo] = useState<{
    to: PartySection;
    animated: boolean;
    at: number;
  } | null>(null);
  const jump = (to: PartySection) =>
    setGoTo({ to, animated: !reduceMotion, at: Date.now() });
  useEffect(() => {
    if (!goTo) return;
    const top = y.current[goTo.to];
    if (top === undefined) return;
    const offset = Platform.OS === 'ios' ? headerBottom : 0;
    scroll.current?.scrollTo({
      y: Math.max(0, top - offset - rhythm.heading),
      animated: goTo.animated,
    });
  }, [goTo, headerBottom, scroll]);
  const arrived = useRef(false);
  const placed = (to: PartySection) => (top: number) => {
    y.current[to] = top;
    if (arrival === to && !arrived.current) {
      arrived.current = true;
      setGoTo({ to, animated: false, at: Date.now() });
    }
  };

  // What changed since the reader last looked, for a followed party.
  const follows = useFollows();
  const { states } = useFollowStates();
  const id = partySlug(label);
  const follow = (follows ?? []).find(
    (f) => followKey(f) === followKey({ kind: 'party', id }),
  );
  const state = follow ? states.get(followKey(follow)) : undefined;
  const changes = useMemo<readonly Change[]>(
    () => (state?.status === 'ready' ? state.changes : []),
    [state],
  );
  const newMembers = changes.some((c) => c.marker === 'members');
  const newReturns = changes.some((c) => c.marker === 'returns');

  // The strip: two tiles, each reading its section's figure.
  const receipts = view.receipts.data;
  const tiles: StatTileProps[] = [];
  // A small party's members are listed by name in Members, so the count is
  // not said again as a tile.
  const named = !!members && namesMembers(members);
  // In one column Receipts follows Members within a screen, so its total is
  // said there once, not also as a tile above it.
  const receiptsTile = layout.regular;
  // A party with nobody sitting and last members of a parliament whose term
  // has ended: the tile counts those, never "0 sitting members".
  const last = members ? lastCount(members.ended) : 0;
  const noneSitting = !!members && members.currentCount === 0 && last > 0;
  // A small party's last members are named under their row in Members, so
  // their count is not said again as a tile either.
  const lastNamed =
    !!members && last > 0 && members.currentCount + last <= NAMED_MEMBERS;
  if (members && view.members.status !== 'error' && !named && !lastNamed)
    tiles.push({
      value: formatCount(noneSitting ? last : members.currentCount),
      label: noneSitting
        ? last === 1
          ? 'last member'
          : 'last members'
        : members.currentCount === 1
          ? 'sitting member'
          : 'sitting members',
      onPress: () => jump('members'),
      testID: 'party-figure-members',
    });
  if (receipts && view.receipts.status !== 'error' && receiptsTile)
    tiles.push({
      value: formatMoneyCompact(receipts.node.total),
      label: 'disclosed receipts',
      term: 'receipts',
      onPress: () => jump('receipts'),
      testID: 'party-figure-receipts',
    });
  const stripCitations = [
    tiles.some((t) => t.testID === 'party-figure-members')
      ? {
          label: 'Parliamentary roster',
          title: 'Parliamentary roster (members)',
          asOf: view.members.asAt ?? view.rosterAsAt,
        }
      : null,
    tiles.some((t) => t.testID === 'party-figure-receipts')
      ? {
          label: 'AEC disclosure returns',
          title: 'AEC disclosure returns (receipts)',
          asOf: view.receipts.asAt,
        }
      : null,
  ]
    .filter((c): c is NonNullable<typeof c> => !!c)
    .sort((a, b) => String(a.asOf ?? '~').localeCompare(String(b.asOf ?? '~')));
  // With no strip on a phone, its "Party sources" line goes; the partial note
  // it carried moves to the Members and Receipts blocks' own source lines.
  const partyPartial =
    !tiles.length && !!(view.members.partial || view.receipts.partial);
  const partyPartialNote = (own: boolean | undefined) =>
    partyPartial && !own ? PARTY_PARTIAL_NOTE : null;
  const partyPartialLine = () => (partyPartial ? { partial: true } : undefined);

  const divisions = view.divisions.data;
  const associated = view.associated.data;
  const fundingRecord =
    funding.read.status === 'ready' ? funding.read.value : null;
  const showDebts =
    funding.read.status !== 'ready' ||
    !!fundingRecord?.data.parties[label]?.debts ||
    !!associated?.rows.length ||
    view.associated.status === 'error' ||
    view.associated.status === 'loading';

  // At regular width, related sections pair (people.md 2.2):
  // Members with Recent votes, Receipts with Debts and associated entities.
  // Compact windows keep one column in their own order.
  const pairs = layout.regular;
  const membersSection = (
    <ProfileBlock
      title="Members"
      id="party-members"
      block={view.members}
      retry={retry}
      action={
        view.members.data
          ? {
              label: 'See all',
              // Nobody sitting: the list is opened without the sitting
              // filter, which would be empty.
              accessibilityLabel: noneSitting
                ? `See all ${label} members`
                : `See all ${counted(view.members.data.currentCount, `${label} member`)}`,
              href: partyMembersRoute(label, !noneSitting),
              testID: 'party-members-all',
            }
          : undefined
      }
      about={() => ({
        title: 'Members',
        notes: [
          'Sitting members include federal, state and territory parliamentarians with a confirmed current party affiliation. The directory is updated periodically. Undated affiliations appear separately as recorded. Past members come from recorded votes and roster party service. Roster affiliations are past only when service ended or the person is no longer current.',
          view.rosterAsAt
            ? `Roster as at ${formatDate(view.rosterAsAt)}.`
            : null,
          view.members.data?.ended.length ? ENDED_NOTE : null,
          partyPartialNote(view.members.partial),
        ],
      })}
      citation="Parliamentary roster"
      line={partyPartialLine}
    >
      {(data) => (
        <View>
          {namesMembers(data) ? (
            <NamedMembers members={data.current} newMembers={newMembers} />
          ) : data.currentCount === 0 && data.ended.length ? null : (
            <LinkRow
              title={counted(data.currentCount, 'sitting member')}
              leading={
                <View style={styles.faces}>
                  {newMembers ? <NewDot testID="party-members-new" /> : null}
                  <FaceStack portraits={faces} />
                </View>
              }
              href={partyMembersRoute(label)}
              accessibilityLabel={`${counted(data.currentCount, `sitting ${label} member`)}${newMembers ? '. New' : ''}`}
              accessibilityHint={`Opens Parliamentarians filtered to ${label}`}
              testID="party-current-count"
            />
          )}

          {lastMemberGroups(data.ended).map((group) => (
            <LastMembers
              key={group.jurisdiction}
              group={group}
              label={label}
              // A party small enough to be named: sitting and last together.
              named={data.currentCount + lastCount(data.ended) <= NAMED_MEMBERS}
            />
          ))}

          {data.recorded.length ? (
            <Disclosure
              label="Recorded affiliation"
              value={formatCount(data.recorded.length)}
              testID="party-recorded-toggle"
            >
              {() => (
                <View>
                  {data.recorded.map((member) => (
                    <PersonRow
                      key={member.slug}
                      name={member.name}
                      portrait={
                        <CachedPortrait name={member.name} slug={member.slug} />
                      }
                      place={member.place || undefined}
                      detail={recordedAs(member.recordedAs)}
                      href={personRoute(member.slug, member.name)}
                      testID={`party-member-${member.slug}`}
                      testDrawnName
                    />
                  ))}
                  <Text wordSafe variant="footnote">
                    Their current membership is not confirmed.
                  </Text>
                </View>
              )}
            </Disclosure>
          ) : null}
          {view.past ? <PastMembers block={view.past} retry={retry} /> : null}
        </View>
      )}
    </ProfileBlock>
  );
  const receiptsSection = (
    <ProfileBlock
      title="Receipts"
      id="party-receipts"
      block={view.receipts}
      retry={retry}
      skeleton="figure"
      citation="AEC disclosure returns"
      licenceDataset="aec"
      about={() => ({
        title: 'Receipts',
        notes: [
          ...(receipts?.node.typed
            ? [partyReturnScope, mapSourcesScope]
            : [
                partyRecordsScope,
                'Some gifts below the disclosure threshold may be missing.',
                'Sources are the largest donor-to-party flows in the disclosure returns, largest first; they are not all of the party’s receipts. No sequence or causal link is inferred.',
                disclosureYearNote,
              ]),
          ...(fundingRecord ? fundingNotes(fundingRecord, label) : []),
          partyPartialNote(view.receipts.partial),
        ],
      })}
      line={partyPartialLine}
    >
      {(data) => (
        <Group>
          <ReceiptsTotal node={data.node} />
          {data.node.lodgedAs ? (
            // Both names' returns, summed: which name each part was lodged as.
            <Text wordSafe variant="footnote" testID="party-receipts-lodged">
              {data.node.lodgedAs}
            </Text>
          ) : data.recordedAs ? (
            <Text wordSafe variant="footnote" testID="party-receipts-recorded">
              {recordedAs(data.recordedAs)}
            </Text>
          ) : null}
          <Text wordSafe variant="footnote" testID="party-money-caveat">
            {data.node.typed ? partyReturnScope : partyRecordsScope}
          </Text>
          <View>
            {data.node.typed && data.donors.length > 0 ? (
              <Text wordSafe variant="footnote">
                {mapSourcesScope}
              </Text>
            ) : null}
            {data.donors.slice(0, 8).map((donor, i) => (
              <MoneyRow
                key={donor.id}
                name={donor.name}
                detail={donor.associated ?? undefined}
                amount={donor.amount}
                compact
                href={moneyRecordRoute({ node: donor.id }, donor.name)}
                testID={`party-donor-${i}`}
              />
            ))}
            <LinkRow
              title="Largest sources by year"
              href={partySourcesRoute(id, label)}
              testID="party-donor-years-toggle"
            />
            <LinkRow
              title="Money map"
              href={moneyRecordRoute({ node: `party:${label}` }, label)}
              testID="party-money-map"
            />
          </View>
          {funding.read.status === 'loading' ? (
            <FundingLoading />
          ) : funding.read.status === 'error' ? (
            <FundingError retry={funding.retry} />
          ) : fundingRecord ? (
            <View>
              {newReturns ? <NewDot testID="party-returns-new" /> : null}
              <PartyReturns record={fundingRecord} name={label} />
            </View>
          ) : null}
        </Group>
      )}
    </ProfileBlock>
  );
  const debtsSection = showDebts ? (
    <Section
      title="Debts and associated entities"
      testID="party-debts-section"
      headingTestID="party-debts-section-heading"
    >
      <Group>
        {funding.read.status === 'loading' ? (
          <FundingLoading />
        ) : funding.read.status === 'error' &&
          (view.receipts.status === 'error' || view.receipts.data === null) ? (
          // Receipts draws no funding error when it is in error itself or
          // has nothing to show: say it once here.
          <FundingError retry={funding.retry} />
        ) : fundingRecord ? (
          <PartyDebts record={fundingRecord} name={label} />
        ) : null}
        {view.associated.status === 'loading' ? (
          <Skeleton
            shape="rows"
            count={3}
            label="Loading associated entities"
            testID="party-associated-loading"
          />
        ) : view.associated.status === 'error' ? (
          <InlineError
            subject="Associated entities"
            onRetry={retry}
            testID="party-associated-error"
          />
        ) : associated?.rows.length ? (
          <View style={styles.block} testID="party-associated">
            <Text wordSafe variant="subsectionTitle" accessibilityRole="header">
              Associated entities
            </Text>
            <AssociatedEntityRows rows={associated.rows} party={label} />
            {associated.total > Math.min(8, associated.rows.length) ? (
              <Text wordSafe variant="footnote">
                {`${formatCount(Math.min(8, associated.rows.length))} of ${formatCount(associated.total)} shown, largest receipts first.`}
              </Text>
            ) : null}
          </View>
        ) : null}
        {fundingRecord || associated ? (
          <SourceLine
            title="Debts and associated entities"
            asOf={
              [fundingRecord?.asOf, view.associated.asAt]
                .filter(Boolean)
                .sort()[0] ?? null
            }
            citation={[
              fundingRecord
                ? {
                    label: 'AEC annual returns',
                    asOf: fundingRecord.asOf,
                  }
                : null,
              associated
                ? {
                    label: 'AEC associated entity returns',
                    asOf: view.associated.asAt,
                  }
                : null,
            ]}
            state={view.associated.partial ? 'partial' : null}
            originals={
              fundingRecord
                ? [
                    {
                      label: 'AEC Transparency Register',
                      url: fundingRecord.data.meta.register_url,
                    },
                  ]
                : []
            }
            notes={[
              'Debts are the balances owed at 30 June, not new borrowing. Creditors under the disclosure threshold are not itemised.',
              'Associated entities are the entities’ own annual returns. They are not added to the party’s receipts. Names are matched on case, punctuation and company suffixes only; the same body under two spellings appears twice.',
              fundingRecord && !hasFunding(fundingRecord, label)
                ? 'No annual return or debt is itemised for this party.'
                : null,
            ]}
            licenceDataset="aec"
            testID="party-debts-source"
          />
        ) : null}
      </Group>
    </Section>
  ) : null;
  const votesSection =
    view.divisions.status === 'error' ||
    view.divisions.status === 'loading' ||
    divisions?.rows.length ||
    (divisions?.failed && !divisions.scanned) ? (
      <ProfileBlock
        title="Recent votes"
        id="party-divisions"
        block={view.divisions}
        retry={retry}
        errorSubject="Votes"
        citation="They Vote For You"
        licenceDataset="tvfy"
        about={(data) => ({
          title: 'Recent votes',
          notes: [
            data
              ? `From the ${formatCount(data.scanned)} most recent bills with recorded votes. This party’s own members’ votes, newest first; not its whole voting history.`
              : null,
            'A division is a recorded vote: each member’s choice is counted and published.',
            'Party is each member’s recorded affiliation, not a reconstruction of who they sat with on the day. A division on an amendment is not a vote on the bill itself.',
            data?.basisNote,
            data?.failed
              ? `${counted(data.failed, 'bill', 'bills')} could not be read. This block is partial.`
              : null,
          ],
        })}
        line={(data) => ({
          partial: !!data?.failed,
          coverage: data?.rows.length
            ? `Divisions to ${formatDate(data.rows[0]!.division.date, 'short')}`
            : null,
        })}
      >
        {(data) =>
          data.failed && !data.scanned ? (
            <InlineError
              subject="Votes"
              onRetry={retry}
              testID="party-divisions-error"
            />
          ) : (
            <View>
              <PartyVotes rows={data.rows} label={label} />
              <Text wordSafe variant="footnote">
                {`From the ${formatCount(data.scanned)} most recent bills with recorded votes.`}
              </Text>
            </View>
          )
        }
      </ProfileBlock>
    ) : null;

  // ProfileHeader owns the H1, so Screen cannot find it among its children.
  // Match the person's measured title handover on iOS only.
  const ProfileTitle = Platform.OS === 'ios' ? TitleAnchor : Fragment;
  return (
    <>
      <View style={styles.top} testID={titleTiming ?? 'party'}>
        <ProfileTitle>
          <ProfileHeader
            variant="party"
            name={label}
            follow={{ kind: 'party', id }}
            testID="party"
            titleTestID="party-title"
            onTitleLayout={() => {
              onTitleLayout?.();
              if (!titleTiming) setTitleTiming(partyTimingID());
            }}
          />
        </ProfileTitle>
        {rename ? <PartyHistory rename={rename} /> : null}
        {tiles.length ? (
          <StatStrip tiles={tiles} testID="party-figures" />
        ) : null}
      </View>
      {follow && changes.length ? (
        <View onLayout={(e) => placed('changes')(e.nativeEvent.layout.y)}>
          <AddedSinceGroup
            follow={follow}
            changes={changes}
            current={state?.status === 'ready' ? state.current : undefined}
            stale={state?.status === 'ready' ? state.stale : undefined}
            savedAt={state?.status === 'ready' ? state.savedAt : undefined}
            testID="party-added-since"
            onRowPress={(change) =>
              jump(change.marker === 'members' ? 'members' : 'receipts')
            }
          />
        </View>
      ) : null}
      {pairs ? (
        <>
          <View onLayout={(e) => placed('members')(e.nativeEvent.layout.y)}>
            <SurfaceGrid {...profileGrid} testID="party-members-grid">
              {membersSection}
              {votesSection}
            </SurfaceGrid>
          </View>
          <View onLayout={(e) => placed('receipts')(e.nativeEvent.layout.y)}>
            <SurfaceGrid {...profileGrid} testID="party-receipts-grid">
              {receiptsSection}
              {debtsSection}
            </SurfaceGrid>
          </View>
        </>
      ) : (
        <>
          <View onLayout={(e) => placed('members')(e.nativeEvent.layout.y)}>
            {membersSection}
          </View>
          <View onLayout={(e) => placed('receipts')(e.nativeEvent.layout.y)}>
            {receiptsSection}
          </View>
          {debtsSection}
          {votesSection}
        </>
      )}
      <PartyAccess name={label} afterFrame={afterFrame} />
      <MoreFromRecord
        subject={{ party: id, name: label }}
        kinds={['mentions']}
        testID="party-more"
      />
      {tiles.length ? (
        <SourceLine
          title="Party sources"
          asOf={stripCitations[0]?.asOf ?? null}
          citation={stripCitations}
          state={
            view.members.partial || view.receipts.partial ? 'partial' : null
          }
          notes={[
            view.members.partial || view.receipts.partial
              ? PARTY_PARTIAL_NOTE
              : null,
          ]}
          testID="party-figures-source"
        />
      ) : null}
      {/* The page's end, for journeys that scroll to it; nothing drawn. */}
      <View testID="party-end" collapsable={false} style={styles.end} />
    </>
  );
}

type DivisionData = NonNullable<View_['divisions']['data']>['rows'][number];
const rowKey = (row: DivisionData) => `${row.billKey}:${row.division.key}`;

/** Parties with this many sitting members or fewer are named in Members. */
export const NAMED_MEMBERS = 5;

const uniqueMembers = <T extends PartyMember>(members: readonly T[]) => {
  const seen = new Set<string>();
  return members.filter((m) => {
    if (seen.has(m.slug)) return false;
    seen.add(m.slug);
    return true;
  });
};

/** Whether Members lists the sitting members by name rather than a count. */
const namesMembers = (data: {
  currentCount: number;
  current: readonly PartyMember[];
}) =>
  data.currentCount > 0 &&
  data.currentCount <= NAMED_MEMBERS &&
  uniqueMembers(data.current).length === data.currentCount;

/** A small party's sitting members, each by name, as Past members are. */
function NamedMembers({
  members,
  newMembers,
}: {
  members: readonly PartyMember[];
  newMembers: boolean;
}) {
  const people = uniqueMembers(members);
  return (
    <View testID="party-members-named">
      {newMembers ? <NewDot testID="party-members-new" /> : null}
      {people.map((member) => (
        <PersonRow
          key={member.slug}
          name={member.name}
          portrait={<CachedPortrait name={member.name} slug={member.slug} />}
          place={
            [member.place, chamberName(member.chamber, member.jurisdiction)]
              .filter(Boolean)
              .join(', ') || undefined
          }
          detail={recordedAs(member.recordedAs)}
          href={personRoute(member.slug, member.name)}
          testID={`party-sitting-${member.slug}`}
          testDrawnName
        />
      ))}
    </View>
  );
}

const ENDED_NOTE =
  'A parliament’s term ends before its election. Until the result is recorded, nobody is a member of its houses: the people who held its seats are not counted as sitting, and are shown as its last members.';

/** One parliament's last members of the party, each person once. */
type LastGroup = {
  jurisdiction: string;
  term: EndedTerm;
  people: PartyEndedMember[];
};
/** The party's last members by the parliament whose term has ended. */
export function lastMemberGroups(
  ended: readonly PartyEndedMember[],
): LastGroup[] {
  const groups = new Map<string, LastGroup>();
  for (const member of uniqueMembers(ended)) {
    const group = groups.get(member.jurisdiction) ?? {
      jurisdiction: member.jurisdiction,
      term: member.term,
      people: [],
    };
    group.people.push(member);
    groups.set(member.jurisdiction, group);
  }
  return [...groups.values()];
}
const lastCount = (ended: readonly PartyEndedMember[]) =>
  uniqueMembers(ended).length;
/** "2 last members of the Victorian Parliament", "1 last member of the …". */
export const lastMembersTitle = (count: number, jurisdiction: string) =>
  `${counted(count, 'last member')} of the ${stateParliamentName(jurisdiction) ?? 'Parliament'}`;

/**
 * The party's last members for seats in a house whose Parliament's term has
 * ended for an election: one row under the sitting row, with the term line
 * Your MP uses, opening the People list without the sitting filter (they
 * are its "Term ended for an election" section). A small party's people are
 * named under this row, never under the sitting one. Gone once the index
 * records a result.
 */
function LastMembers({
  group,
  label,
  named,
}: {
  group: LastGroup;
  label: string;
  named: boolean;
}) {
  const title = lastMembersTitle(group.people.length, group.jurisdiction);
  const detail = endedTermLine(group.term);
  return (
    <View testID={`party-members-last-${group.jurisdiction}`}>
      <LinkRow
        title={title}
        detail={detail}
        href={partyMembersRoute(label, false)}
        accessibilityLabel={`${title}. ${detail}`}
        accessibilityHint={`Opens Parliamentarians filtered to ${label}`}
        testID={`party-last-count-${group.jurisdiction}`}
      />
      {named
        ? group.people.map((member) => (
            <PersonRow
              key={member.slug}
              name={member.name}
              portrait={
                <CachedPortrait name={member.name} slug={member.slug} />
              }
              place={lastMemberFor(
                [member.place, chamberName(member.chamber, member.jurisdiction)]
                  .filter(Boolean)
                  .join(', '),
              )}
              detail={recordedAs(member.recordedAs)}
              href={personRoute(member.slug, member.name)}
              testID={`party-last-${member.slug}`}
              testDrawnName
            />
          ))
        : null}
    </View>
  );
}

const VOTES_SHOWN = 10;
const PARTY_PARTIAL_NOTE = 'Some records for this party could not be read.';
/** The bill page's rule, with its stage-or-title fallback and the question. */
const isProceduralRow = (row: DivisionData) =>
  isProcedural(
    row.division.stage ?? row.division.title ?? null,
    row.division.question,
  );

/**
 * Recent votes: substantive divisions first, newest first; procedural
 * motions folded under the same "Procedural votes (N)" the bill page uses.
 */
function PartyVotes({
  rows,
  label,
}: {
  rows: readonly DivisionData[];
  label: string;
}) {
  const main = rows.filter((row) => !isProceduralRow(row));
  const procedural = rows.filter(isProceduralRow);
  const draw = (list: readonly DivisionData[]) =>
    list.map((row, i) => (
      <PartyDivision
        key={rowKey(row)}
        row={row}
        label={label}
        which={which(row, [list[i - 1], list[i + 1]])}
      />
    ));
  return (
    <View>
      {draw(main.slice(0, VOTES_SHOWN))}
      {main.length > VOTES_SHOWN ? (
        <Disclosure
          label={`Show all ${formatCount(main.length)}`}
          testID="party-divisions-all"
        >
          {() => draw(main.slice(VOTES_SHOWN))}
        </Disclosure>
      ) : null}
      {procedural.length ? (
        <Disclosure
          label={`Procedural votes (${formatCount(procedural.length)})`}
          testID="party-divisions-procedural"
        >
          {() => <View>{draw(procedural)}</View>}
        </Disclosure>
      ) : null}
    </View>
  );
}

/** Whether two rows would read the same: one bill, stage, chamber and day. */
const sameMotion = (row: DivisionData, other: DivisionData | undefined) =>
  !!other &&
  other.billKey === row.billKey &&
  divisionTitle(other.division) === divisionTitle(row.division) &&
  other.division.date === row.division.date &&
  other.division.house === row.division.house;

/**
 * What tells a row from a neighbour on the same bill, stage and day: its
 * question when the neighbour's differs, otherwise the chamber's count (the
 * export keeps two such divisions apart only when their counts differ).
 */
function which(
  row: DivisionData,
  neighbours: readonly (DivisionData | undefined)[],
): string | null {
  const twins = neighbours.filter((other) => sameMotion(row, other));
  if (!twins.length) return null;
  const motion = divisionMotion(row.question);
  if (
    motion &&
    twins.every((other) => divisionMotion(other!.question) !== motion)
  )
    return motion;
  return `Chamber: ${formatCount(row.division.ayes)} for, ${formatCount(row.division.noes)} against`;
}

/**
 * The party's vote in words. A block vote is "Labor: all 25 against"; a
 * split vote counts both sides, "Labor: 20 for, 5 against". One member
 * voting is "Libertarian Party: 1 for".
 */
export function partyVoteLine(name: string, ayes: number, noes: number) {
  if (ayes && noes)
    return `${name}: ${formatCount(ayes)} for, ${formatCount(noes)} against`;
  const n = ayes || noes;
  const side = ayes ? 'for' : 'against';
  return `${name}: ${n > 1 ? `all ${formatCount(n)}` : formatCount(n)} ${side}`;
}

/** One recent division with this party's members' votes in words. */
function PartyDivision({
  row,
  label,
  which = null,
}: {
  row: DivisionData;
  label: string;
  /** A neighbour has the same bill, stage and day: which motion this is. */
  which?: string | null;
}) {
  const outcome = outcomeWord(row.division.outcome, row.division);
  const stage = divisionTitle(row.division);
  const block = !(row.ayes && row.noes);
  return (
    <DivisionRow
      title={row.title}
      meta={[
        divisionMeta(
          row.division,
          `${stage} · ${chamberLabel(row.division.house)} · ${formatDate(row.division.date, 'short')}`,
        ),
        which,
      ]
        .filter(Boolean)
        .join('\n')}
      outcome={outcome}
      ayes={row.division.ayes}
      noes={row.division.noes}
      countsStyle="ayesNoes"
      split={{ ayes: row.ayes, noes: row.noes }}
      // A division under a former name keeps it: "Liberal Democratic Party:
      // 1 for", never the party's later name.
      votesLine={partyVoteLine(row.recordedAs ?? label, row.ayes, row.noes)}
      bar={!block}
      href={billRoute(row.billKey, undefined, {
        section: 'divisions',
        division: row.division.key,
      })}
      testID={`party-bill-${row.billKey}`}
    />
  );
}

/**
 * The disclosed total and what it is drawn from. VoiceOver hears both lines,
 * the count and the years included, not just the sum.
 */
function ReceiptsTotal({
  node,
}: {
  node: Pick<
    NonNullable<View_['receipts']['data']>['node'],
    'total' | 'count' | 'firstYear' | 'lastYear' | 'typed'
  >;
}) {
  const year = node.typed ? formatFinancialYear : String;
  const line = [
    node.typed
      ? `disclosed, from ${counted(node.count, 'itemised receipt', 'itemised receipts')}`
      : `disclosed, from ${formatCount(node.count)} ${node.count === 1 ? 'donation or receipt' : 'donations and receipts'}`,
    node.firstYear !== undefined && node.lastYear !== undefined
      ? node.firstYear === node.lastYear
        ? year(node.firstYear)
        : `${year(node.firstYear)} to ${year(node.lastYear)}`
      : null,
  ]
    .filter(Boolean)
    .join(', ');
  // At accessibility sizes the exact dollars would break inside the figure
  // ("$1,120,198,70 / 4" at AX3). VoiceOver uses the same rounding as the
  // compact sum drawn at these sizes.
  const compact = useAccessibilitySize() && Math.abs(node.total) >= 1e6;
  return (
    <View
      accessible
      accessibilityLabel={`${moneyAccessibilityLabel(node.total, compact)}, ${line}`}
      testID="party-receipts-total"
    >
      <Text wordSafe variant="figure" tone="moneyInk" tabular>
        {compact ? formatMoneyCompact(node.total) : formatMoney(node.total)}
      </Text>
      <Text wordSafe variant="secondary">
        {line}
      </Text>
    </View>
  );
}

const recordedAs = (name: string | null | undefined) =>
  name ? `Recorded as ${name}` : undefined;

/**
 * A renamed party's history under the heading: its earlier name and the
 * AEC notices behind the change, which open from the source sheet.
 */
export function PartyHistory({ rename }: { rename: PartyRename }) {
  return (
    <View style={styles.history} testID="party-history">
      <Text wordSafe variant="secondary" testID="party-history-text">
        {rename.history}
      </Text>
      <SourceLine
        title="Party name history"
        citation={[
          {
            label: 'AEC party register',
            title: 'AEC party registration notices',
          },
        ]}
        asOf={rename.since}
        dateRole="recorded"
        originals={rename.sources.map((source) => ({
          label: source.label,
          url: source.href,
        }))}
        notes={[
          'One party, under its later name. Votes, bills, speeches and money recorded under the earlier name keep that name.',
        ]}
        licenceDataset="aec"
        testID="party-history-source"
      />
    </View>
  );
}

const yearsText = (years: readonly number[]) => {
  const first = years[0];
  const last = years.at(-1);
  if (first === undefined || last === undefined) return null;
  return first === last ? String(first) : `${first} to ${last}`;
};

/** Shared iOS and Android rows, with party service dates where recorded. */
export function PastMembers({
  block,
  retry,
}: {
  block: NonNullable<View_['past']>;
  retry: () => void;
}) {
  // Loading holds exactly what loads in most often: the one closed "Past
  // members" row, drawn unseen so it takes that row's own height at every
  // text size. Two skeleton rows stood here before, about 100 pt taller, and
  // Receipts and everything below jumped up when the row replaced them.
  if (block.status === 'loading')
    return (
      <View style={styles.pastHold} testID="party-past-loading">
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.pastUnseen}
          testID="party-past-hold"
        >
          <Disclosure label="Past members" value="000">
            {() => null}
          </Disclosure>
        </View>
        <View pointerEvents="none" style={styles.pastCover}>
          <Skeleton shape="text" count={1} label="Loading past members" />
        </View>
      </View>
    );
  if (block.status === 'error')
    return (
      <InlineError
        subject="Past members"
        onRetry={retry}
        testID="party-past-error"
      />
    );
  const rows = block.data ?? [];
  if (!rows.length) return null;
  return (
    <Disclosure
      label="Past members"
      value={formatCount(rows.length)}
      testID="party-past-toggle"
    >
      {() => (
        <View>
          {rows.map((member) => {
            const id = member.slug ?? partySlug(member.name);
            const service = member.periods?.filter((p) => p.start || p.end);
            const dates = (p: NonNullable<typeof service>[number]) =>
              p.start && p.end
                ? `${formatDate(p.start, 'short')} to ${formatDate(p.end, 'short')}`
                : p.end
                  ? `Until ${formatDate(p.end, 'short')}`
                  : p.start
                    ? `From ${formatDate(p.start, 'short')}`
                    : '';
            const oneHouse = service?.every(
              (p) =>
                p.jurisdiction === member.jurisdiction &&
                p.chamber === member.house,
            );
            const place = service?.length
              ? oneHouse
                ? [
                    chamberName(member.house, member.jurisdiction),
                    service.map(dates).join('; '),
                  ]
                    .filter(Boolean)
                    .join(', ')
                : service
                    .map((p) =>
                      [
                        chamberName(p.chamber ?? '', p.jurisdiction ?? ''),
                        dates(p),
                      ]
                        .filter(Boolean)
                        .join(', '),
                    )
                    .join('; ')
              : [
                  chamberName(member.house, member.jurisdiction),
                  yearsText(member.years),
                ]
                  .filter(Boolean)
                  .join(', ');
            return (
              <PersonRow
                key={member.personId}
                name={member.name}
                portrait={
                  member.slug ? (
                    <CachedPortrait name={member.name} slug={member.slug} />
                  ) : null
                }
                place={place || undefined}
                detail={recordedAs(member.recordedAs)}
                href={
                  member.slug
                    ? personRoute(member.slug, member.name)
                    : undefined
                }
                testID={`party-past-${id}`}
                testDrawnName
              />
            );
          })}
          <Text wordSafe variant="footnote">
            Listed from recorded votes and party service, under the name they
            sat under.
          </Text>
          <SourceLine
            title="Past members"
            citation="Parliamentary roster and recorded votes"
            asOf={block.asAt}
            originals={block.sources}
            state={
              block.partial ? 'partial' : block.stale ? 'saved' : undefined
            }
            testID="party-past-source"
          />
        </View>
      )}
    </Disclosure>
  );
}

const styles = StyleSheet.create({
  pastHold: { overflow: 'hidden' },
  pastUnseen: { opacity: 0 },
  pastCover: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'center',
  },
  top: { gap: rhythm.block },
  history: { gap: rhythm.tight },
  faces: { flexDirection: 'row', alignItems: 'center', gap: rhythm.tight },
  block: { gap: rhythm.heading },
  // One point, at the foot of the last section rather than a section below.
  end: { height: 1, marginTop: -rhythm.section },
});
