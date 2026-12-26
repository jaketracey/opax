import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Roster } from '../../api/catalog-decoders';
import { formatCount } from '../../design/format';
import {
  Group,
  InsetGroup,
  LinkRow,
  SectionHeader,
  Skeleton,
} from '../../design/primitives';
import { rhythm } from '../../design/tokens';
import { resultsRoute } from '../../navigation/routes/search';
import {
  canContinue,
  EmptyResults,
  SourcesError,
  type RecoveryHandlers,
} from './EmptyResults';
import { filtersLine, hasFilters, type SpeechFilters } from './filters';
import { FiltersLine } from './FiltersLine';
import { SearchInRows } from './GroupResults';
import {
  matchAll,
  orderGroups,
  topHits,
  type GroupKind,
  type Match,
  type MatchSources,
} from './ranking';
import { MatchRow, type RowSources } from './rows';
import { moneyGroups, registerGroups, type Scope } from './scopes';
import type { SpeechList } from './speeches';
import { SpeechResults } from './SpeechResults';
import { ReportResults } from './ReportResults';
import type { Read, GroupPage } from './requests';

const seeAllNoun: Record<GroupKind, string> = {
  topics: 'topics',
  people: 'people',
  electorates: 'electorates',
  bills: 'bills',
  parties: 'parties',
};
/** People and Bills are scopes; the other groups are pushed lists. */
const scopeFor: Partial<Record<GroupKind, Scope>> = {
  people: 'people',
  bills: 'bills',
};

/** The on-device part of All: Top hits, then groups by the tier rule. */
export function allLocal(q: string, sources: MatchSources | null) {
  if (!sources) return { top: [] as Match[], groups: [], total: 0 };
  const ordered = orderGroups(matchAll(q, sources));
  const top = topHits(ordered);
  const total = ordered.reduce((n, g) => n + g.rows.length, 0);
  return {
    top,
    total,
    groups: ordered
      .map((g) => ({
        ...g,
        total: g.rows.length,
        rows: g.rows.filter((row) => !top.includes(row)),
      }))
      .filter((g) => g.rows.length),
  };
}

/**
 * All (journeys/search.md 3.4): Top hits (the first row of up to three
 * groups, not repeated below), the on-device groups by the tier rule, then
 * Speeches (the submit's one read), then tap-to-run rows for Declared
 * interests, Pay, Expenses and Money. Each group shows three rows and
 * "See all {n} {group}".
 */
export function AllResults({
  q,
  sources,
  roster,
  filters,
  speeches,
  onScope,
  recover,
  onOpenFilters,
  onRetrySources,
  reports = null,
}: {
  q: string;
  sources: (MatchSources & RowSources) | null;
  roster: Roster | null;
  filters: SpeechFilters;
  speeches: SpeechList;
  onScope: (scope: Scope) => void;
  recover: RecoveryHandlers;
  /** Tapping the Speeches group's filter line opens Filters. */
  onOpenFilters?: () => void;
  onRetrySources?: () => void;
  reports?: Read<GroupPage> | null;
}) {
  const local = allLocal(q, sources);
  const speechRows = speeches.rows;
  const noSpeeches =
    speeches.first?.status === 'ready' &&
    speechRows?.length === 0 &&
    !canContinue(speeches);
  const nothing = !!sources && !local.total && noSpeeches;
  const noReports =
    reports?.status === 'ready' && !reports.result.data.results.length;
  return (
    <Group gap={rhythm.group} testID="search-results">
      {nothing && noReports ? (
        <EmptyResults
          where="all"
          q={q}
          filters={filters}
          recover={recover}
          unavailable={speeches.total > 0}
        />
      ) : null}
      {!sources && onRetrySources ? (
        <SourcesError subject="People" onRetry={onRetrySources} />
      ) : !sources ? (
        <Skeleton shape="people" count={3} label="Searching" />
      ) : null}
      {local.top.length ? (
        <View testID="search-top-hits">
          <SectionHeader title="Top hits" level={3} />
          <View style={styles.rows}>
            <InsetGroup>
              {local.top.map((match) => (
                <ResultSlot key={`${match.kind}:${match.key}`} match={match}>
                  <MatchRow
                    match={match}
                    q={q}
                    sources={sources!}
                    variant="result"
                    testID={resultID(match)}
                  />
                </ResultSlot>
              ))}
            </InsetGroup>
          </View>
        </View>
      ) : null}
      {local.groups.map((group) => (
        <View key={group.kind} testID={`search-group-${group.kind}`}>
          <SectionHeader title={group.label} level={3} />
          <View style={styles.rows}>
            <InsetGroup>
              {group.rows.slice(0, 3).map((match) => (
                <ResultSlot key={`${match.kind}:${match.key}`} match={match}>
                  <MatchRow
                    match={match}
                    q={q}
                    sources={sources!}
                    variant="result"
                    testID={resultID(match)}
                  />
                </ResultSlot>
              ))}
              {group.rows.length > 3 ? (
                <LinkRow
                  title={`See all ${formatCount(group.total)} ${seeAllNoun[group.kind]}`}
                  onPress={() => {
                    const scope = scopeFor[group.kind];
                    if (scope) onScope(scope);
                    else
                      router.push(
                        resultsRoute(group.kind, { group: group.kind, q }),
                      );
                  }}
                  testID={`search-group-${group.kind}-all`}
                />
              ) : null}
            </InsetGroup>
          </View>
        </View>
      ))}
      <ReportResults q={q} read={reports} />
      {noSpeeches ? null : (
        <View testID="search-group-speeches">
          <SectionHeader
            title={filters.kind === 'all' ? 'Records' : 'Speeches'}
            level={3}
          />
          {hasFilters(filters) ? (
            // The group's rows are the filtered rows: say so above them
            // (specs/search.md 2.6.3 item 3). People and Bills ignore the
            // filters, so only this group carries the line.
            <FiltersLine
              text={filtersLine(filters)}
              onClear={recover.onClearFilters}
              onPress={onOpenFilters}
              testID="search-group-speeches-filters"
              clearTestID="search-group-speeches-filters-clear"
            />
          ) : null}
          <View style={styles.rows}>
            <SpeechResults
              list={speeches}
              q={q}
              filters={filters}
              sort="relevance"
              roster={roster}
              variant="group"
              recover={recover}
              onRetrySources={onRetrySources}
            />
          </View>
        </View>
      )}
      <SearchInRows
        q={q}
        include={registerGroups}
        header="Search in"
        testID="search-in"
      />
      <SearchInRows
        q={q}
        include={moneyGroups}
        header="Money"
        testID="search-in-money"
      />
    </Group>
  );
}

/**
 * The result's id on a plain view around its row. A row with an href and
 * a preview or menu is wrapped by expo-router's NativeLinkPreview, a
 * `display: 'contents'` native view (57.0.24 build/link/ExpoLink.js:53,
 * 64-67 and LinkWithPreview.js:101-128). In the 4-fix2 Maestro hierarchy
 * the whole people top hit was absent (row, -portrait, -name, its text)
 * and so were Just declared's entries; both take that path. The listed
 * records-result-0 has no link (its pinned record has no href or url).
 * This view is never flattened, so `search-result-<slug>` reaches the
 * hierarchy whichever host the row uses; the row keeps the same id for
 * its own parts (-portrait, -name).
 */
function ResultSlot({
  match,
  children,
}: {
  match: Match;
  children: ReactNode;
}) {
  return (
    <View testID={resultID(match)} collapsable={false}>
      {children}
    </View>
  );
}

/** Result row ids: people keep `search-result-<slug>` for the flows. */
export function resultID(match: Match) {
  switch (match.kind) {
    case 'people':
      return `search-result-${match.item.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')}`;
    case 'bills':
      return `search-result-bill-${match.key}`;
    case 'electorates':
      return `search-result-electorate-${match.key}`;
    case 'parties':
      return `search-result-party-${match.key}`;
    case 'topics':
      return `search-result-topic-${match.key}`;
  }
}

const styles = StyleSheet.create({
  rows: { marginTop: rhythm.heading },
});
