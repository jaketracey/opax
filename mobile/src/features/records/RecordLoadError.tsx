import { router } from 'expo-router';
import { View } from 'react-native';
import { ApiError } from '../../api/errors';
import { isRecordSlug } from '../../api/record-policy';
import { Button, ContentUnavailable, copy } from '../../design/primitives';
import { rhythm } from '../../design/tokens';
import { openSource, webPageUrl } from '../../navigation/external';
import { SavedShelf, useSavedShelf } from './SavedShelf';
import { webFallback } from '../../navigation/web-fallback';

/** A timeout alone doesn't tell us whether the device is offline. */
export function connectionIssue(error: unknown) {
  return error instanceof ApiError &&
    (error.code === 'offline' || error.code === 'timeout')
    ? error.code
    : null;
}

const RECORD = 'This record';

/**
 * A record that isn't there: a link that names no record, or a record OPAX
 * doesn't hold. The screen centres it on the page (sweep 2, item 2).
 */
export function isMissingRecord(
  error: unknown,
  slug: string,
  subject = RECORD,
): boolean {
  if (slug && !isRecordSlug(slug)) return true;
  return (
    subject === RECORD &&
    error instanceof ApiError &&
    error.code === 'not-found'
  );
}

/**
 * The shared not-found pattern for a record (sweep 2, item 2): one voice,
 * the likely reason, and Search to go on from. In a sheet (the citation
 * formats) the sheet goes first, as a source sheet leaves for a record;
 * otherwise it would stay up in this tab's stack behind Search.
 */
export function MissingRecord({
  sheet = false,
  webPath,
  testID,
}: {
  sheet?: boolean;
  /** The record's address on the website, when the link named one. */
  webPath?: string;
  testID?: string;
}) {
  return (
    <ContentUnavailable
      symbol="doc.text.magnifyingglass"
      title="This record isn’t in OPAX"
      body="The link may be old."
      action={{
        label: 'Search OPAX',
        onPress: () => {
          // Guarded like the shared Done: a cold open has nothing beneath.
          if (sheet && router.canGoBack()) router.back();
          router.navigate('/search');
        },
        testID: testID ? `${testID}-search` : undefined,
      }}
      secondary={
        webPath && !sheet
          ? webFallback(webPath, 'Record', `${testID ?? 'record-missing'}-web`)
          : undefined
      }
      testID={testID}
    />
  );
}

/**
 * A record that can't be shown (records.md 2.5): one centred view per
 * reason, in plain words. A link that names no record, a record OPAX doesn't
 * hold, the device offline, or a read that failed, with Try again where
 * trying again can help and the web reader for a record the app can't read.
 * These pages read through recordClient, which only holds a session copy.
 * The shelf lists separate, persistent catalogue copies (SavedShelf).
 */
export function RecordLoadError({
  error,
  slug,
  onRetry,
  subject = RECORD,
  offlineTitle = 'Go online to open this record',
  sheet = false,
  testID,
}: {
  error: unknown;
  slug: string;
  onRetry: () => void;
  /** "This record", "This bill's text", "New records". */
  subject?: string;
  /** What going online will let the reader do on this screen. */
  offlineTitle?: string;
  /** Shown in a sheet: leaving for Search closes it first. */
  sheet?: boolean;
  testID?: string;
}) {
  const missing = isMissingRecord(error, slug, subject);
  const issue = connectionIssue(error);
  // Offline, on a page (a sheet has no stack to push a record on): the
  // records already saved on this device, read before this view is drawn.
  const shelf = useSavedShelf(!missing && !sheet && !!issue, error);
  if (missing)
    return (
      <MissingRecord
        sheet={sheet}
        webPath={isRecordSlug(slug) ? `/doc/${slug}` : undefined}
        testID={testID}
      />
    );
  if (error instanceof ApiError && error.code === 'not-found')
    return (
      <ContentUnavailable
        symbol="doc.text.magnifyingglass"
        title={`${subject} isn’t available`}
        testID={testID}
      />
    );
  if (issue) {
    // Whole on its first frame: the shelf is decided, then the view drawn.
    if (shelf === undefined) return null;
    const timedOut = issue === 'timeout';
    const message = (
      <ContentUnavailable
        symbol={timedOut ? 'clock' : 'wifi.slash'}
        title={timedOut ? `${subject} took too long to load` : offlineTitle}
        body={
          timedOut
            ? 'Check your internet connection and try again.'
            : 'OPAX doesn’t keep an offline copy after the app restarts.'
        }
        action={{ label: copy.tryAgain, onPress: onRetry }}
        testID={testID}
      />
    );
    if (!shelf.length) return message;
    return (
      <View style={{ gap: rhythm.group }}>
        {message}
        <SavedShelf
          items={shelf}
          testID={testID ? `${testID}-saved` : undefined}
        />
      </View>
    );
  }
  const web =
    slug && error instanceof ApiError && error.code === 'invalid-data'
      ? webPageUrl(`/doc/${slug}`)
      : null;
  return (
    <View style={{ gap: rhythm.tight }}>
      <ContentUnavailable
        symbol="exclamationmark.triangle"
        title={`${subject} couldn’t be loaded`}
        action={{ label: copy.tryAgain, onPress: onRetry }}
        testID={testID}
      />
      {web ? (
        <Button
          variant="plain"
          trailingIcon="arrow.up.right.square"
          label="Open on opax.com.au"
          onPress={() => void openSource(web, 'OPAX record')}
          testID={testID ? `${testID}-web` : undefined}
        />
      ) : null}
    </View>
  );
}
