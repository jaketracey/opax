import { RouteOptions } from '../../navigation/preview';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { PlainPressable as Pressable } from '../../design/pressable';
import { Skeleton, Text } from '../../design/primitives';
import { useListSearchBar } from '../../design/search-bar';
import { StatePageProvider } from '../../design/states';
import { hairline, layout, minimumTarget, rhythm } from '../../design/tokens';
import { makeStyles, useColors } from '../../design/use-colors';
import { publishContents } from './contentsChannel';
import { RecordLoadError } from './RecordLoadError';
import { records } from './runtime';
import { useRead } from './useRead';
import { useFloatingBarFoot } from '../../navigation/floating-bar';

/** Past this many sections the sheet gains a search field. */
const SEARCH_FROM = 20;

/**
 * Contents (records.md 4.2): the version's own section headings as a plain
 * list. A tap hands the section back to the reader and closes the sheet;
 * nothing navigates. Reads the version from the session cache.
 */
export default function BillTextContents() {
  const colors = useColors();
  const styles = useStyles();

  const { key = '', version = '' } = useLocalSearchParams<{
    key: string;
    version?: string;
  }>();
  const load = useCallback(
    (signal?: AbortSignal) =>
      version
        ? records.billVersion(key, version, signal)
        : records
            .billManifest(key, signal)
            .then((manifest) =>
              records.billVersion(
                key,
                manifest.data.default_version_id,
                signal,
              ),
            ),
    [key, version],
  );
  const { value, error, retry } = useRead(load);
  const sections = useMemo(
    () =>
      value?.data.sections.map((section, index) => ({ ...section, index })) ??
      [],
    [value],
  );
  const [query, setQuery] = useState('');
  const search = useListSearchBar({
    placeholder: 'Section number or heading',
    onChangeText: setQuery,
    onSearchButtonPress: setQuery,
    onCancelButtonPress: () => setQuery(''),
  });
  // The list has no foot padding of its own; on a tab page it ends above
  // the floating Today and Search buttons.
  const foot = useFloatingBarFoot(0);
  const needle = query.trim().toLocaleLowerCase('en-AU');
  const shown = needle
    ? sections.filter((section) =>
        section.title.toLocaleLowerCase('en-AU').includes(needle),
      )
    : sections;
  const choose = (section: string) => {
    if (!value) return;
    publishContents(key, value.data.version.id, section);
    router.back();
  };
  return (
    <>
      {sections.length > SEARCH_FROM ? (
        <RouteOptions options={{ headerSearchBarOptions: search }} />
      ) : null}
      <StatePageProvider refreshing={false}>
        <FlatList
          testID="bill-text-contents-screen"
          style={styles.list}
          contentContainerStyle={foot}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          data={shown}
          keyExtractor={(section) => section.id}
          ListHeaderComponent={
            error ? (
              <RecordLoadError
                error={error}
                slug=""
                subject="This bill’s text"
                offlineTitle="Go online to see the contents"
                sheet
                onRetry={retry}
                testID="bill-text-contents-error"
              />
            ) : !value ? (
              <View style={styles.row}>
                <Skeleton
                  shape="rows"
                  count={5}
                  label="Loading sections"
                  testID="bill-text-contents-loading"
                />
              </View>
            ) : null
          }
          ListEmptyComponent={
            needle && sections.length ? (
              <Text
                wordSafe
                variant="body"
                tone="inkSoft"
                style={styles.row}
                testID="bill-text-contents-none"
              >
                No section matches “{query.trim()}”.
              </Text>
            ) : null
          }
          ItemSeparatorComponent={Separator}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityHint="Shows this section"
              onPress={() => choose(item.id)}
              testID={`bill-text-section-${item.index}`}
              style={({ pressed }) => [
                styles.row,
                pressed ? { backgroundColor: colors.sunken } : null,
              ]}
            >
              <Text wordSafe variant="body">
                {item.title}
              </Text>
            </Pressable>
          )}
        />
      </StatePageProvider>
    </>
  );
}

function Separator() {
  const styles = useStyles();

  return <View style={styles.separator} />;
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    list: { flex: 1, backgroundColor: colors.paper },
    row: {
      minHeight: minimumTarget,
      justifyContent: 'center',
      paddingVertical: rhythm.row,
      paddingHorizontal: layout.screenMargin,
    },
    separator: {
      height: hairline,
      marginLeft: layout.screenMargin,
      backgroundColor: colors.dividerSubtle,
    },
  }),
);
