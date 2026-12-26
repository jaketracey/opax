import { RouteOptions } from '../navigation/preview';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';

import { billKey, electorateId, isPersonId, personSlug } from '../api/ids';
import { billTextPathPattern, isRecordSlug } from '../api/record-policy';
import {
  EmptyState,
  LayoutRegion,
  SidebarSafe,
  SplitLayout,
  useAdaptiveDevice,
  useLayout,
} from '../design/primitives';
import { makeStyles } from '../design/use-colors';
import { RecordDetail, RecordShare } from './split/RecordDetail';
import {
  decodeEntry,
  encodeEntry,
  entryForRoute,
  entryFromRoute,
  entryLabel,
  entryRoute,
  hasPaneActions,
  type RecordEntry,
} from './split/entry';
import { SearchScreen } from './search/SearchScreen';
import { SearchSplitContext } from './search/split';
import type { PaneRow } from './search/ResultsView';

/**
 * Search. On iPhone (and a compact iPad window) the screen alone; on iPad
 * regular width a split, the results on the left and the chosen person,
 * party, electorate, bill or record in the pane. A link may name a record
 * to open. Otherwise the pane starts on the first result row.
 */
export default function Search() {
  const styles = useStyles();

  const adaptive = useAdaptiveDevice();
  if (!adaptive) return <SearchScreen />;
  return (
    <SidebarSafe style={styles.screen}>
      <LayoutRegion style={styles.screen}>
        <SearchSplit />
      </LayoutRegion>
    </SidebarSafe>
  );
}

/** Only pin a link the destination can read. A valid record may be
 * outside the visible shortlist, so validate the key, not membership. */
function linkedRecord(open?: string): RecordEntry | null {
  const entry = typeof open === 'string' ? decodeEntry(open) : null;
  if (!entry?.key.trim()) return null;
  const { kind, key } = entry;
  try {
    if (kind === 'bill') billKey(key);
    if (
      kind === 'text' &&
      !billTextPathPattern.test(`/bill-texts/${key}/index.json`)
    )
      return null;
    if (kind === 'electorate') electorateId(key);
    if (kind === 'person' || kind === 'search-person') {
      if (!isPersonId(key)) personSlug(key);
    }
    if (kind === 'doc' && !isRecordSlug(key)) return null;
    return entry;
  } catch {
    return null;
  }
}

function SearchSplit() {
  const split = useLayout().split;
  const [selection, setSelection] = useState<{
    entry: RecordEntry;
    linked: boolean;
  } | null>(null);
  const selected = selection?.entry ?? null;
  const select = useCallback((entry: RecordEntry | null) => {
    setSelection(entry ? { entry, linked: false } : null);
  }, []);
  const onSearch = useCallback((open?: string) => {
    const entry = linkedRecord(open);
    setSelection(entry ? { entry, linked: true } : null);
  }, []);
  const [entries, setEntries] = useState<RecordEntry[]>([]);
  const onRows = useCallback((rows: PaneRow[]) => {
    const next = rows.flatMap((row) => {
      const entry = entryForRoute(row.route, row.title);
      return entry ? [entry] : [];
    });
    setEntries(next);
    // A link may name a record outside All's first three rows. Keep it
    // through partial results until a new search or the reader takes over.
    setSelection((current) =>
      current &&
      (current.linked ||
        next.some((e) => encodeEntry(e) === encodeEntry(current.entry)))
        ? current
        : null,
    );
  }, []);
  const first = entries[0] ?? null;
  const keys = useMemo(() => entries.map(encodeEntry), [entries]);
  const effective = selected ?? first;
  const context = useMemo(
    () =>
      split
        ? {
            select,
            selectedKey: effective ? encodeEntry(effective) : null,
          }
        : null,
    [split, effective, select],
  );
  const list = (
    <SearchSplitContext.Provider value={context}>
      <SearchScreen onRows={split ? onRows : undefined} onSearch={onSearch} />
    </SearchSplitContext.Provider>
  );
  return (
    <>
      {/* The list column keeps an inline title; large titles over two
          panes would collapse with whichever scrolls first. On every device
          with a split, the Duo's inner display included (sweep 2, item 10). */}
      {split ? (
        <RouteOptions options={{ headerLargeTitleEnabled: false }} />
      ) : null}
      <SplitLayout<RecordEntry>
        id="search"
        testID="search-split"
        list={list}
        selected={selected}
        initialSelection={() => first}
        onSelect={select}
        entryKey={encodeEntry}
        entryRoute={entryRoute}
        entryFromRoute={entryFromRoute}
        entryTitle={entryLabel}
        keys={keys}
        entryForKey={(key) =>
          entries.find((entry) => encodeEntry(entry) === key)!
        }
        renderDetail={(entry) => <RecordDetail entry={entry} />}
        detailActions={(entry) =>
          hasPaneActions(entry) ? <RecordShare entry={entry} /> : null
        }
        empty={
          <EmptyState
            size="pane"
            icon="magnifyingglass"
            title="Search for a person, bill or topic"
            testID="search-split-empty"
          />
        }
      />
    </>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.paper },
  }),
);
