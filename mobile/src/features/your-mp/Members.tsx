import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { sameMembers, type Electorate } from '../../api/catalogs';
import { catalogs } from '../../api/runtime';
import { formatDate } from '../../design/format';
import { Group, InsetGroup, Screen } from '../../design/layout';
import { PersonRow } from '../../design/people';
import { PageFoot } from '../../design/record';
import { SourceLine } from '../../design/source';
import { ContentUnavailable, Skeleton } from '../../design/states';
import { Heading, Text } from '../../design/text';
import { rhythm } from '../../design/tokens';
import { directoryRoute, personRoute } from '../../navigation/routes';
import { useTitleOnScroll } from '../../navigation/useTitleOnScroll';
import { CachedPortrait } from '../CachedPortrait';
import { byFamilyName } from './FaceStackRow';
import { BlockSource } from './Evidence';
import {
  memberCoverage,
  memberCoverageNote,
  representativeProfile,
  type Directory,
  type ElectorateView,
} from './model';
import { stateInRunningCopy } from './state-names';
import { isRegion } from './StateMembers';
import { endedParliaments, endedTermLine, termEndedFor } from './term-ended';

type Loaded = {
  directory: Directory;
  seat: Electorate;
  source?: ElectorateView['representatives'];
  /** Current term starts by person, from the electorate file when it loads. */
  since: Record<string, string>;
};

/**
 * "Senators for New South Wales" or "Members for Western Victoria Region".
 * `ended`: the seat's house has no members while its Parliament's term has
 * ended for an election, so the list is of its last members.
 */
export function membersTitle(
  seat: Pick<Electorate, 'chamber' | 'name' | 'state_code'>,
  ended = false,
) {
  return seat.chamber === 'senate'
    ? {
        bar: 'Senators',
        page: `Senators for ${stateInRunningCopy(seat.state_code)}`,
      }
    : ended
      ? { bar: 'Last members', page: `Last members for ${seat.name}` }
      : { bar: 'Members', page: `Members for ${seat.name}` };
}

/**
 * The members of a multi-member seat, including senators and state
 * upper houses. Family name, A to Z; no party grouping.
 */
export default function Members() {
  const { seat: id } = useLocalSearchParams<{ seat: string }>();
  return <MembersList key={id} id={id} />;
}

function MembersList({ id }: { id: string }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState<'missing' | 'error' | null>(null);
  const [attempt, setAttempt] = useState(0);
  const titleRef = useRef<View>(null);
  const ended = loaded
    ? termEndedFor(
        loaded.seat,
        endedParliaments(loaded.directory.electorates.data.electorates),
      )
    : null;
  const titles = loaded ? membersTitle(loaded.seat, !!ended) : null;
  const title = useTitleOnScroll(titleRef, titles?.bar);
  useEffect(() => {
    let active = true;
    (async () => {
      const directory = await catalogs.directory();
      const seat = directory.electorates.data.electorates.find(
        (s) => s.electorate_id === id || s.slug === id,
      );
      if (!seat) return null;
      return { directory, seat, since: {} as Record<string, string> };
    })()
      .then((value) => {
        if (!active) return;
        if (!value) setFailed('missing');
        else {
          setLoaded(value);
          setFailed(null);
          // Start dates are optional detail: the list draws without them.
          catalogs
            .electorateFor(value.seat.detail_url)
            .then((file) => {
              if (!active) return;
              // A cached detail can be from a different edition of the directory.
              const { seat } = value;
              const { identity, representatives, capacity, rosterSources } =
                file.data;
              if (
                identity.data?.id !== seat.electorate_id ||
                representatives.asAt !== seat.representation_as_of ||
                capacity !== seat.capacity ||
                !representatives.data ||
                seat.representation_status !== 'verified' ||
                seat.status === 'historical' ||
                !sameMembers(seat.representatives, representatives.data)
              )
                return;
              const source = rosterSources.length
                ? { ...representatives, sources: rosterSources }
                : undefined;
              const since: Record<string, string> = {};
              for (const t of file.data.terms)
                if (
                  t.start &&
                  t.start_precision === 'day' &&
                  (t.end === null || t.end_precision === 'open')
                )
                  since[t.person_id] = t.start;
              setLoaded((v) =>
                v?.seat === seat ? { ...v, since, source } : v,
              );
            })
            .catch(() => undefined);
        }
      })
      .catch(() => {
        if (active) setFailed('error');
      });
    return () => {
      active = false;
    };
  }, [id, attempt]);
  if (failed === 'error')
    return (
      <Screen testID="members-screen">
        <ContentUnavailable
          symbol="exclamationmark.triangle"
          title="These members couldn’t be loaded."
          action={{
            label: 'Try again',
            onPress: () => {
              setFailed(null);
              setAttempt((n) => n + 1);
            },
          }}
        />
      </Screen>
    );
  // An old link or a removed seat: say so, never load for good. The shared
  // not-found pattern (sweep 2, item 2): the directory's symbol, not a
  // warning, and the parliamentarians directory to browse.
  if (failed === 'missing')
    return (
      <Screen testID="members-screen" centred>
        <ContentUnavailable
          symbol="person.crop.circle"
          title="These members aren’t in OPAX"
          body="The list may have changed."
          action={{
            label: 'Browse parliamentarians',
            onPress: () => router.navigate(directoryRoute('person')),
            testID: 'members-missing-browse',
          }}
          testID="members-missing"
        />
      </Screen>
    );
  if (!loaded)
    return (
      <Screen titleInContent testID="members-screen">
        <Skeleton shape="people" count={6} label="Loading members" />
      </Screen>
    );
  const { seat, directory, since } = loaded;
  const confirmed =
    seat.representation_status === 'verified' && seat.status !== 'historical';
  const rows = (confirmed ? [...seat.representatives] : []).sort(
    byFamilyName((r) => r.person.name),
  );
  const region = isRegion(seat);
  const victoria = seat.jurisdiction === 'vic';
  const coverage =
    !ended &&
    memberCoverage(rows.length, seat.capacity, seat.representation_as_of);
  const source = loaded.source ? (
    <BlockSource block={loaded.source} testID="members-source" />
  ) : (
    <SourceLine
      asOf={seat.representation_as_of}
      citation="OPAX electorate record"
      savedAt={
        directory.electorates.stale ? directory.electorates.savedAt : null
      }
      testID="members-source"
    />
  );
  return (
    <Screen
      titleInContent
      testID="members-screen"
      onScroll={title.onScroll}
      offline={
        directory.electorates.stale
          ? { savedAt: directory.electorates.savedAt }
          : null
      }
    >
      <Group gap={rhythm.line}>
        <View ref={titleRef} onLayout={title.onTitleLayout}>
          <Heading level={1} kind="page" testID="members-title">
            {titles!.page}
          </Heading>
        </View>
        {region ? (
          <Text variant="secondary">
            {victoria ? 'Legislative Council, Victoria' : 'Legislative Council'}
          </Text>
        ) : null}
        {coverage ? (
          <>
            <Text wordSafe variant="secondary" testID="members-coverage">
              {coverage}. {memberCoverageNote}
            </Text>
            {source}
          </>
        ) : null}
        {ended ? (
          <Text wordSafe variant="secondary" testID="members-term-ended">
            {endedTermLine(ended)}
          </Text>
        ) : null}
      </Group>
      {rows.length ? (
        <InsetGroup>
          {rows.map((r) => {
            const profile = representativeProfile(r.person_id, directory);
            return (
              <PersonRow
                key={r.person_id}
                name={r.person.name}
                portrait={
                  <CachedPortrait name={r.person.name} slug={profile?.slug} />
                }
                party={profile?.party ?? r.party}
                partyStatus={profile?.partyStatus ?? 'current'}
                detail={
                  // "Since" is said of a member; the last members have none.
                  !ended && since[r.person_id]
                    ? `Since ${formatDate(since[r.person_id]!, 'short')}`
                    : null
                }
                href={profile ? personRoute(profile.slug) : undefined}
                testID={`members-${profile?.slug ?? r.person_id}`}
                testDrawnName
              />
            );
          })}
        </InsetGroup>
      ) : (
        <ContentUnavailable
          symbol="person.3"
          title={`No confirmed members for ${seat.chamber === 'senate' ? stateInRunningCopy(seat.state_code) : seat.name} yet.`}
        />
      )}
      {coverage ? null : source}
      <PageFoot variant="authorised" jurisdiction={seat.jurisdiction} />
    </Screen>
  );
}
