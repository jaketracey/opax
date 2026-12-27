import { RouteOptions } from '../../navigation/preview';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  FlatList,
  Keyboard,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { memberSuggestionRoster } from '../../api/catalog-search';
import type { RecordResult } from '../../api/client';
import { isPersonId, nameKey } from '../../api/ids';
import { partyLabels } from '../../api/party-page';
import { joinPerson } from '../../api/person-identity';
import { serverPassage } from '../../api/passage-text';
import { catalogs, peopleDepth } from '../../api/runtime';
import { isPartialCatalog } from '../../api/validation';
import { Button, Field } from '../../design/controls';
import { counted, formatDate } from '../../design/format';
import { MachinePill } from '../../design/labels';
import { FixedPage, ClearBarRest, useScreenColumn } from '../../design/layout';
import { chamberName } from '../../design/parliament';
import { partySlug, resolveParty } from '../../design/party';
import { phoneCopy } from '../../design/phone-copy';
import { RecordRow } from '../../design/rows';
import { SourceLine } from '../../design/source';
import {
  ContentUnavailable,
  InlineError,
  Skeleton,
  StatePageProvider,
} from '../../design/states';
import { Text } from '../../design/text';
import { rhythm } from '../../design/tokens';
import { makeStyles } from '../../design/use-colors';
import { headerItems, pageItems } from '../../navigation/chrome';
import { canonicalUrl } from '../../navigation/external';
import { useRecordPush } from '../../navigation/record-link';
import {
  fromWebPath,
  partyRoute,
  personRoute,
  resultsRoute,
} from '../../navigation/routes';
import { shareRecord } from '../../navigation/share';
import { presentSource } from '../../navigation/sheets';
import {
  hasParliamentaryMembership,
  representativeProfile,
  type Directory,
} from '../your-mp/model';
import { savedSeatDirectory, useSeat } from '../your-mp/useSeat';
import { useSpeechSpeakers } from '../records/speaker';
import { capQuery } from '../search/scopes';
import { useOpenAsk } from '../ask/open';
import { askDraft, pageActions } from './PageActions';
import { recordListTitle, useRead, type RecordListKind } from './Sections';
import {
  cleanPassage,
  displayedRecordTitle,
  type RecordRow as Row,
} from './model';
import { useFloatingBarFoot } from '../../navigation/floating-bar';

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const PER = 20;

type Page = Awaited<ReturnType<typeof peopleDepth.list>>;
type Load =
  | { status: 'loading' }
  | { status: 'error'; offline: boolean }
  | {
      status: 'ready';
      rows: Row[];
      briefs: Record<string, string>;
      record: RecordResult<unknown>;
      more: boolean;
      paging: boolean;
      pageError: boolean;
    };

const noun = (kind: 'speeches' | 'mentions', n: number) =>
  kind === 'speeches'
    ? `${counted(n, 'speech', 'speeches')}`
    : `${counted(n, 'mention', 'mentions')}`;

type ListParams = {
  slug?: string | string[];
  person?: string | string[];
  party?: string | string[];
  kind?: string | string[];
  name?: string | string[];
};

/** Old links can name a subject, but the directory must confirm it. A display
 * name is never enough to identify a member or a party. */
function newsSubject(params: ListParams, directory: Directory | null) {
  const { person, slug, party, name } = params;
  if (!directory || Array.isArray(params.kind) || Array.isArray(name))
    return null;
  const id = person ?? slug;
  if (party !== undefined) {
    if (
      id !== undefined ||
      typeof party !== 'string' ||
      partySlug(party) !== party
    )
      return null;
    const label = resolveParty(
      party,
      partyLabels(directory.roster.data, directory.people.data),
    );
    return label && (name === undefined || label === name)
      ? { kind: 'party' as const, name: label }
      : null;
  }
  if (typeof id !== 'string' || (slug !== undefined && slug !== id))
    return null;
  try {
    const profile = isPersonId(id)
      ? representativeProfile(id, directory)
      : joinPerson(
          id,
          directory.slugs.data,
          directory.roster.data,
          directory.people.data,
          directory.manifest.data,
        );
    if (
      !profile ||
      !hasParliamentaryMembership(profile, directory) ||
      (name !== undefined && name !== profile.name)
    )
      return null;
    return { kind: 'person' as const, name: profile.name, slug: profile.slug };
  } catch {
    // An unknown or ambiguous roster identity has no verified destination.
    return null;
  }
}

function NewsUnavailable({ params }: { params: ListParams }) {
  const styles = useStyles();
  const push = useRecordPush();
  // Subscribe to the shared directory that backs the tabs. No news, speech
  // or mention request belongs to this unavailable page.
  useSeat();
  const subject = newsSubject(params, savedSeatDirectory());
  const { onLayout, content } = useScreenColumn();
  const foot = useFloatingBarFoot();
  return (
    <>
      <RouteOptions
        options={{ title: recordListTitle.news, ...headerItems(() => []) }}
      />
      <FixedPage style={styles.page} testID="record-list-screen">
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          onLayout={onLayout}
          contentContainerStyle={[styles.unavailable, content, foot]}
        >
          <ContentUnavailable
            symbol="newspaper"
            title="News isn’t available yet"
            body={
              subject
                ? `Explore the parliamentary record for ${subject.name}.`
                : 'Find people and parties in the public record.'
            }
            action={
              subject
                ? {
                    label:
                      subject.kind === 'person' ? 'View profile' : 'View party',
                    testID: 'record-list-news-subject',
                    onPress: () =>
                      push(
                        subject.kind === 'person'
                          ? personRoute(subject.slug, subject.name)
                          : partyRoute(subject.name),
                      ),
                  }
                : {
                    label: 'Search OPAX',
                    testID: 'record-list-news-search',
                    onPress: () => router.navigate('/search'),
                  }
            }
            testID="record-list-unavailable"
          />
        </ScrollView>
      </FixedPage>
    </>
  );
}

/**
 * Speeches and Mentions in parliament (people.md 2.1, route 15): pushed from
 * a profile or party page, newest first, 20 a page, with the list's source
 * line and count at its foot. Topic searches push a separate results list.
 */
export default function RecordList({
  kind: fixed,
}: {
  /** `/person/[slug]/speeches` fixes the kind; `record-list` reads it. */
  kind?: RecordListKind;
} = {}) {
  const params = useLocalSearchParams<ListParams>();
  // A repeated kind that includes News is ambiguous. Never fall through to
  // a paid parliamentary list for that link.
  const news = Array.isArray(params.kind)
    ? params.kind.includes('news')
    : params.kind === 'news';
  const kind =
    fixed ??
    (news ? 'news' : one(params.kind) === 'mentions' ? 'mentions' : 'speeches');
  if (kind === 'news') return <NewsUnavailable params={params} />;
  if (kind === 'speeches') {
    const id = params.slug ?? params.person;
    const valid =
      typeof id === 'string' &&
      params.party === undefined &&
      (params.person === undefined || params.person === id);
    return <MemberSpeeches id={valid ? id : ''} />;
  }
  const person = one(params.person) ?? one(params.slug);
  const name = one(params.name) ?? person ?? one(params.party) ?? '';
  return <ParliamentaryList kind={kind} person={person} name={name} />;
}

// Search needs the recorded speaker name. District links have only a slug,
// and a display name supplied in a link may belong to another member.
async function speechSubject(id: string, signal?: AbortSignal) {
  if (!id) return null;
  const saved = savedSeatDirectory();
  if (isPersonId(id)) {
    const directory = saved ?? (await catalogs.directory(undefined, signal));
    return representativeProfile(id, directory);
  }
  const bySlug = saved?.slugs.data.slugs;
  if (bySlug && Object.hasOwn(bySlug, id))
    return { slug: id, name: bySlug[id]! };
  const { slugs } = (await catalogs.slugs(undefined, signal)).data;
  return Object.hasOwn(slugs, id) ? { slug: id, name: slugs[id]! } : null;
}

function MemberSpeeches({ id }: { id: string }) {
  const styles = useStyles();
  const { read, retry } = useRead((signal) => speechSubject(id, signal), id);
  if (read.status === 'ready' && read.value) {
    return (
      <ParliamentaryList
        kind="speeches"
        person={read.value.slug}
        name={read.value.name}
      />
    );
  }
  return (
    <>
      <RouteOptions
        options={{ title: recordListTitle.speeches, ...headerItems(() => []) }}
      />
      <FixedPage style={styles.page} testID="record-list-screen">
        {read.status === 'loading' ? (
          <Skeleton
            shape="rows"
            count={8}
            label="Loading speeches"
            testID="record-list-loading"
          />
        ) : read.status === 'error' ? (
          <ContentUnavailable
            symbol="exclamationmark.triangle"
            title="Couldn’t load the speaker directory"
            action={{ label: 'Try again', onPress: retry }}
            testID="record-list-error"
          />
        ) : (
          <ContentUnavailable
            symbol="person.crop.circle"
            title="Couldn’t match this speaker"
            action={{
              label: 'Search OPAX',
              onPress: () => router.navigate('/search'),
            }}
            testID="record-list-speaker-missing"
          />
        )}
      </FixedPage>
    </>
  );
}

// Results uses the directory-backed roster even when the speech export
// predates a member's election. Build it once per shared directory snapshot.
const searchRosters = new WeakMap<
  Directory,
  ReturnType<typeof memberSuggestionRoster>
>();
function searchRoster(d: Directory) {
  let roster = searchRosters.get(d);
  if (!roster) {
    roster = memberSuggestionRoster(d.roster.data, {
      roster: d.roster.data,
      slugs: d.slugs.data,
      people: d.people.data,
      manifest: d.manifest.data,
    });
    searchRosters.set(d, roster);
  }
  return roster;
}

// Keep hyphens, spaces and accents significant even when Search folds them.
const memberSpelling = (name: string) =>
  name.replace(/[’‘ʼ]/g, "'").toLowerCase();

// Search filters by a name, not an ID. Require one full member name that
// resolves back to this slug. An alias can flag a collision, never a match.
function canSearchSpeaker(slug: string, name: string, d: Directory | null) {
  if (
    !d ||
    !name.trim().includes(' ') ||
    [d.people, d.roster, d.slugs, d.manifest].some(
      (file) => file.partial || isPartialCatalog(file.data),
    )
  )
    return false;
  const key = nameKey(name);
  const matches = d.people.data.people.filter(
    (p) => nameKey(p.name) === key || p.aliases.some((a) => nameKey(a) === key),
  );
  const member = matches[0];
  if (
    !member ||
    matches.length !== 1 ||
    memberSpelling(member.name) !== memberSpelling(name)
  )
    return false;
  const rows = d.roster.data.people.filter((p) => nameKey(p.name) === key);
  if (rows.length > 1) return false;
  const pid = rows[0]?.pid;
  if (pid && member.legacy_person_id && pid !== member.legacy_person_id)
    return false;
  const profile = representativeProfile(member.person_id, d);
  if (profile?.slug !== slug || profile.name !== name) return false;
  const speakers = searchRoster(d).people.filter(
    (p) => nameKey(p.name) === key,
  );
  return speakers.length === 1 && speakers[0]?.name === name;
}

function SpeechSearch({ slug, name }: { slug: string; name: string }) {
  const styles = useStyles();
  // The shared directory can finish after a direct link has loaded the list.
  useSeat();
  const directory = savedSeatDirectory();
  const verified = useMemo(
    () => canSearchSpeaker(slug, name, directory),
    [slug, name, directory],
  );
  const [topic, setTopic] = useState('');
  if (!verified) return null;
  const label = `Search speeches by ${name}`;
  const q = capQuery(topic);
  const submit = () => {
    if (!q) return;
    Keyboard.dismiss();
    router.push(resultsRoute('speeches', { q, speaker: name }));
  };
  return (
    <View style={styles.intro}>
      <Field
        label={label}
        placeholder="Topic or phrase"
        value={topic}
        onChangeText={setTopic}
        onSubmitEditing={submit}
        returnKeyType="search"
        submitBehavior="blurAndSubmit"
        autoCapitalize="none"
        autoCorrect={false}
        multiline
        maxLength={100}
        testID="record-list-search"
      />
      {q ? (
        <Button
          label="Search"
          accessibilityLabel={label}
          onPress={submit}
          testID="record-list-search-submit"
        />
      ) : null}
    </View>
  );
}

function ParliamentaryList({
  kind,
  person,
  name,
}: {
  kind: 'speeches' | 'mentions';
  person?: string;
  name: string;
}) {
  const styles = useStyles();
  const speakerFor = useSpeechSpeakers();
  const title = recordListTitle[kind];
  const webPath = person
    ? `/subject/person/${person}`
    : `/subject/party/${encodeURIComponent(name)}`;
  const openAsk = useOpenAsk();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const pages = useRef(0);
  const paging = useRef(false);
  const generation = useRef(0);
  const read = useCallback(
    (page: number) =>
      Promise.resolve().then(() => peopleDepth.list(name, kind, page)),
    [kind, name],
  );
  useEffect(() => {
    let active = true;
    generation.current += 1;
    paging.current = false;
    pages.current = 1;
    read(1)
      .then((page: Page) => {
        if (!active) return;
        setLoad({
          status: 'ready',
          rows: page.records.data.results,
          briefs: page.briefs,
          record: page.records,
          more: page.records.data.results.length >= PER,
          paging: false,
          pageError: false,
        });
      })
      .catch((e: { code?: string }) => {
        if (active)
          setLoad({
            status: 'error',
            offline: e?.code === 'offline' || e?.code === 'timeout',
          });
      });
    return () => {
      active = false;
      generation.current += 1;
    };
  }, [read, attempt]);
  const next = (retry = false) => {
    if (
      load.status !== 'ready' ||
      !load.more ||
      paging.current ||
      (load.pageError && !retry)
    )
      return;
    const page = pages.current + 1;
    const visit = generation.current;
    // FlatList can emit another end event before React commits the spinner.
    paging.current = true;
    setLoad({ ...load, paging: true, pageError: false });
    read(page)
      .then((more: Page) => {
        if (generation.current !== visit) return;
        pages.current = page;
        setLoad((was) => {
          if (was.status !== 'ready') return was;
          const seen = new Set(was.rows.map((row) => row.slug));
          const added = more.records.data.results.filter((row) => {
            if (seen.has(row.slug)) return false;
            seen.add(row.slug);
            return true;
          });
          return {
            ...was,
            rows: [...was.rows, ...added],
            briefs: { ...was.briefs, ...more.briefs },
            more: more.records.data.results.length >= PER,
            paging: false,
            pageError: false,
          };
        });
      })
      .catch(() => {
        if (generation.current !== visit) return;
        setLoad((was) =>
          was.status === 'ready'
            ? { ...was, pageError: true, paging: false }
            : was,
        );
      })
      .finally(() => {
        if (generation.current === visit) paging.current = false;
      });
  };
  const ready = load.status === 'ready' ? load : null;
  const source = {
    asOf: ready?.record.asOf ?? null,
    citation: 'OPAX parliamentary record',
    savedAt: ready?.record.stale ? ready.record.savedAt : null,
    notes: [
      'OPAX parliamentary record; each row opens its source record.',
      kind === 'speeches'
        ? 'Newest matching results. Older speeches may not appear here.'
        : 'Newest records that name them. A shared name can match another person.',
      'Machine briefs are automated summaries; passages are extracts from the record.',
    ],
  };
  const menu = pageActions({
    kind: person ? 'person' : 'party',
    name,
    webPath,
    extra: [
      {
        title: 'Sources',
        symbol: 'doc.text.magnifyingglass',
        onPress: () => presentSource(source),
      },
    ],
  }).filter((item) => item.title !== `Ask about ${name}`);
  const fullMenu =
    kind === 'speeches' && person
      ? [
          {
            title: `Ask about ${name}’s speeches`,
            symbol: 'text.bubble' as const,
            onPress: () => openAsk(askDraft('speeches', name), title),
          },
          ...menu,
        ]
      : menu;
  useEffect(() => {
    if (ready && !ready.paging)
      AccessibilityInfo.announceForAccessibility(noun(kind, ready.rows.length));
  }, [ready?.rows.length, ready?.paging, kind, ready]);
  const { onLayout, content } = useScreenColumn('readable');
  const foot = useFloatingBarFoot();
  const briefsShown = ready
    ? ready.rows.some((r) => ready.briefs[r.resource ?? ''])
    : false;
  return (
    <>
      <RouteOptions
        options={{
          title,
          ...headerItems(
            pageItems({
              name: title,
              share: () => void shareRecord({ path: webPath, title: name }),
              menu: fullMenu,
            }),
          ),
        }}
      />
      {load.status === 'error' ? (
        <FixedPage style={styles.page} testID="record-list-screen">
          <ContentUnavailable
            symbol={
              load.status === 'error' && load.offline
                ? 'wifi.slash'
                : 'exclamationmark.triangle'
            }
            title={
              load.status === 'error' && load.offline
                ? phoneCopy('Not saved on this iPhone yet')
                : `Couldn’t load ${title.toLowerCase()}`
            }
            body={
              load.status === 'error' && load.offline
                ? 'It will load when you’re back online.'
                : 'Check your connection and try again.'
            }
            action={{
              label: 'Try again',
              onPress: () => {
                setLoad({ status: 'loading' });
                setAttempt((n) => n + 1);
              },
            }}
            testID="record-list-error"
          />
        </FixedPage>
      ) : (
        <StatePageProvider refreshing={false}>
          <ClearBarRest ground="paper">
            <FlatList
              testID="record-list-screen"
              style={styles.page}
              contentInsetAdjustmentBehavior="automatic"
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              onLayout={onLayout}
              contentContainerStyle={[styles.content, content, foot]}
              data={ready?.rows ?? []}
              keyExtractor={(r, i) => `${r.slug}-${i}`}
              onEndReached={() => next()}
              onEndReachedThreshold={0.5}
              ListHeaderComponent={
                <>
                  {kind === 'speeches' && person ? (
                    <SpeechSearch key={person} slug={person} name={name} />
                  ) : kind === 'mentions' ? (
                    <Text
                      wordSafe
                      variant="secondary"
                      style={styles.intro}
                      testID="record-list-mentions-note"
                    >
                      {name
                        ? `A mention of “${name}” can come from any speaker. Open the record to see who spoke.`
                        : 'Open a record to check who spoke.'}
                    </Text>
                  ) : null}
                  {briefsShown ? (
                    <MachinePill
                      note={{
                        title: 'How this was written',
                        body: [
                          'An automated summary written by a model; not the record.',
                        ],
                      }}
                    />
                  ) : null}
                </>
              }
              ListEmptyComponent={
                load.status === 'loading' ? (
                  <Skeleton
                    shape="rows"
                    count={8}
                    label={`Loading ${title.toLowerCase()}`}
                    testID="record-list-loading"
                  />
                ) : (
                  <ContentUnavailable
                    inline
                    symbol="quote.bubble"
                    title={
                      kind === 'speeches'
                        ? 'No speeches found'
                        : 'No mentions found'
                    }
                    testID="record-list-empty"
                  />
                )
              }
              renderItem={({ item: r, index }) => {
                const brief = ready?.briefs[r.resource ?? ''];
                const path = '/doc/' + encodeURIComponent(r.slug);
                const native = fromWebPath(path);
                const passage =
                  kind === 'speeches'
                    ? cleanPassage(r.snippet)
                    : serverPassage(r.snippet, { max: 220 });
                return (
                  <RecordRow
                    title={displayedRecordTitle(r)}
                    speaker={kind === 'speeches' ? speakerFor(r) : undefined}
                    meta={[
                      kind === 'speeches' ? 'Speech' : r.speaker || 'Mention',
                      chamberName(r.chamber, r.state),
                      r.date ? formatDate(r.date, 'short') : 'Undated',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    excerpt={
                      brief || passage ? { text: (brief || passage)! } : null
                    }
                    href={native ?? undefined}
                    external={
                      native
                        ? undefined
                        : {
                            url: canonicalUrl(path),
                            label: displayedRecordTitle(r),
                          }
                    }
                    testID={`record-list-row-${index}`}
                  />
                );
              }}
              ListFooterComponent={
                ready && ready.rows.length ? (
                  ready.pageError ? (
                    <InlineError
                      subject={`More ${title.toLowerCase()}`}
                      onRetry={() => next(true)}
                      testID="record-list-page-error"
                    />
                  ) : ready.paging ? (
                    <Skeleton
                      shape="rows"
                      count={2}
                      label={`Loading more ${title.toLowerCase()}`}
                      testID="record-list-more"
                    />
                  ) : (
                    <View style={styles.foot}>
                      <SourceLine
                        title={title}
                        {...source}
                        testID="record-list-source"
                      />
                      <Text
                        wordSafe
                        variant="footnote"
                        testID="record-list-count"
                      >
                        {noun(kind, ready.rows.length)}
                      </Text>
                    </View>
                  )
                ) : null
              }
            />
          </ClearBarRest>
        </StatePageProvider>
      )}
    </>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    page: { flex: 1, backgroundColor: colors.paper },
    unavailable: {
      flexGrow: 1,
      justifyContent: 'center',
      paddingVertical: rhythm.section,
    },
    content: { paddingBottom: rhythm.section },
    intro: { paddingVertical: rhythm.tight, gap: rhythm.tight },
    foot: { paddingTop: rhythm.group, gap: rhythm.line },
  }),
);
