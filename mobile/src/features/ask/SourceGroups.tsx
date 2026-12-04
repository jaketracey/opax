import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { InsetGroup } from '../../design/layout';
import { Text } from '../../design/text';
import { rhythm } from '../../design/tokens';
import type { Source } from './model';
import { sourceTypeGroups } from './source-groups';

/**
 * An answer's sources under a small header per type with its count
 * ("Hansard (4)", "Annual reports (2)"), where there is more than one type: the answer's Records list, the
 * phone's Sources sheet and the iPad pane. The rows are the caller's own, so
 * each place keeps its taps, marks and test ids; `n` is the source's place
 * in the list given, which is its citation numeral where the list is cited.
 */
export function SourceTypeGroups({
  sources,
  row,
  testID,
}: {
  sources: readonly Source[];
  row: (source: Source, n: number) => ReactElement;
  testID?: string;
}) {
  const groups = sourceTypeGroups(sources);
  // One kind of record: the list's own header and count already say it all.
  const headed = groups.length > 1;
  return (
    <View style={styles.groups} testID={testID}>
      {groups.map((group) => (
        <View key={group.type} style={styles.group}>
          {headed ? (
            <Text
              wordSafe
              variant="secondary"
              accessibilityRole="header"
              testID={testID && `${testID}-${group.type}`}
            >
              {group.header}
            </Text>
          ) : null}
          <InsetGroup>
            {group.items.map(({ source, n }) => row(source, n))}
          </InsetGroup>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  groups: { gap: rhythm.block },
  group: { gap: rhythm.tight },
});
