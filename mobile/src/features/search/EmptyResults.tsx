import {
  ContentUnavailable,
  Group,
  InlineError,
  InsetGroup,
  LinkRow,
  Skeleton,
  Text,
} from '../../design/primitives';
import { rhythm } from '../../design/tokens';
import { hasFilters, type SpeechFilters } from './filters';
import { emptyRecovery, type Recovery, type RecoveryAction } from './recovery';
import type { Group as ListGroup, Scope } from './scopes';

export interface RecoveryHandlers {
  onAsk: () => void;
  /** Show all results: the All scope with the same query. */
  onAll: () => void;
  onClearFilters: () => void;
  onUnquote: () => void;
  /** The Speeches scope (All's "See all" for speeches). */
  onSpeeches: () => void;
}
export function runRecovery(
  action: RecoveryAction,
  handlers: RecoveryHandlers & { onRetry?: () => void; onWeb?: () => void },
) {
  ({
    ask: handlers.onAsk,
    all: handlers.onAll,
    'clear-filters': handlers.onClearFilters,
    unquote: handlers.onUnquote,
    retry: handlers.onRetry ?? (() => undefined),
    web: handlers.onWeb ?? (() => undefined),
  })[action]();
}

/**
 * Nothing found where the reader looked: `ContentUnavailable` (search
 * variant) with the first action, and the rest as rows under it. Never a
 * dead end: every state offers results elsewhere or an answer.
 */
export function EmptyResults({
  where,
  q,
  filters,
  recover,
  recovery,
  unavailable = false,
}: {
  where: Scope | ListGroup;
  q: string;
  filters?: SpeechFilters;
  recover: RecoveryHandlers;
  recovery?: Recovery;
  /** The catalogue found matches, but none are eligible in the app. */
  unavailable?: boolean;
}) {
  const state =
    recovery ??
    emptyRecovery({
      where,
      q,
      // All's one read is the filtered speeches read: its filters can
      // empty it too, so both offer Clear filters.
      filtersOn:
        !!filters &&
        hasFilters(filters) &&
        (where === 'speeches' || where === 'all'),
      records: !!filters && filters.kind !== 'speech',
    });
  const [first, ...rest] = state.actions;
  return (
    <Group gap={rhythm.block} testID="search-empty">
      {/* Inline: the action sits a block under the body, not under
          SwiftUI's own padding (sweep 2, item 8.4). */}
      <ContentUnavailable
        inline
        symbol="magnifyingglass"
        title={
          unavailable
            ? 'Matches unavailable in the app'
            : (state.title ?? 'No results')
        }
        body={
          unavailable
            ? 'None of the matching records can be shown here. Try a broader search.'
            : state.body
        }
        action={
          first
            ? {
                label: first.label,
                testID: first.testID,
                onPress: () => runRecovery(first.action, recover),
              }
            : undefined
        }
      />
      {rest.length ? (
        <InsetGroup>
          {rest.map((item) => (
            <LinkRow
              key={item.action}
              title={item.label}
              accessory="none"
              onPress={() => runRecovery(item.action, recover)}
              testID={item.testID}
            />
          ))}
        </InsetGroup>
      ) : null}
    </Group>
  );
}

/** The cached files failed: "People couldn't load." with Try again. */
export function SourcesError({
  subject,
  onRetry,
}: {
  subject: string;
  onRetry: () => void;
}) {
  return (
    <InlineError
      subject={subject}
      message={`${subject} couldn’t load.`}
      onRetry={onRetry}
      testID="search-sources-error"
    />
  );
}

type Paging = {
  next: { status: 'loading' | 'error' | 'ready' } | null;
  more: boolean;
  retry: () => void;
  loadMore: () => void;
};

/** A page of excluded records does not mean the catalogue is exhausted.
 * While the next page loads (or needs a retry), `more` is false. */
export function canContinue(list: Paging) {
  return (
    list.more ||
    list.next?.status === 'loading' ||
    list.next?.status === 'error'
  );
}

/** Don't promise a number of rows before the next eligibility check. */
export function FilteredPage({ list, noun }: { list: Paging; noun: string }) {
  if (list.next?.status === 'loading')
    return <Skeleton shape="rows" count={1} label={`Loading more ${noun}`} />;
  if (list.next?.status === 'error')
    return (
      <InlineError
        subject={`More ${noun}`}
        message={`More ${noun} couldn’t load.`}
        onRetry={list.retry}
        testID="results-more-error"
      />
    );
  return (
    <Group gap={rhythm.heading}>
      <Text variant="footnote" tone="inkSoft">
        None of the matches on this page can be shown in the app.
      </Text>
      <InsetGroup>
        <LinkRow
          title={`Check next page of ${noun}`}
          accessory="none"
          onPress={list.loadMore}
          testID="results-more"
        />
      </InsetGroup>
    </Group>
  );
}
