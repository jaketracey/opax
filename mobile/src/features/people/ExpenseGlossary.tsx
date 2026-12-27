import { RouteOptions } from '../../navigation/preview';
import { useRef } from 'react';
import { useLocalSearchParams } from 'expo-router';
import {
  AccessibilityInfo,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  findNodeHandle,
} from 'react-native';
import { AndroidReadingHeader } from '../../navigation/AndroidReadingHeader';
import { catalogs } from '../../api/runtime';
import { Screen } from '../../design/layout';
import { LinkRow } from '../../design/rows';
import { InlineError, Skeleton } from '../../design/states';
import { Heading, Text } from '../../design/text';
import { formatMoney } from '../../design/format';
import { hairline, rhythm } from '../../design/tokens';
import { makeStyles } from '../../design/use-colors';
import { BlockSource, recordBlock } from '../your-mp/Evidence';
import { closeSheetItem, headerItems } from '../../navigation/chrome';
import { useRead } from './Sections';

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** "travel" from "Travel" or "Office facilities" → "office-facilities". */
export const categoryKey = (name: string) =>
  name
    .toLocaleLowerCase('en-AU')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/**
 * Expense categories (people.md 2.13): one name, a plain sheet of
 * definitions, "Done" only. Opened from a profile's category row, it is
 * scrolled to that category, washed in navy, with the member's own amount.
 */
export default function ExpenseGlossary() {
  const styles = useStyles();

  const params = useLocalSearchParams<{
    category?: string;
    person?: string;
    amount?: string;
    years?: string;
  }>();
  const requested = one(params.category)?.trim();
  // The expense export combines categories below the top twelve. The
  // glossary has one definition for that group, distinct from Other Car Costs.
  const count = requested?.match(
    /^Other \(([1-9]\d*) categor(?:y|ies)\)$/,
  )?.[1];
  const target = count ? 'Other' : requested;
  const person = one(params.person);
  const rawAmount = one(params.amount)?.trim();
  const amount = rawAmount ? Number(rawAmount) : NaN;
  const years = one(params.years);
  const { read, retry } = useRead(
    (signal?: AbortSignal) => catalogs.expenseCategories(signal),
    'all',
  );
  const scroll = useRef<ScrollView>(null);
  const listY = useRef<number | null>(null);
  const groupY = useRef<number | null>(null);
  const targetY = useRef<number | null>(null);
  const targetName = useRef<View>(null);
  const placed = useRef<string | null>(null);
  const place = () => {
    if (
      placed.current === (target ?? '') ||
      listY.current === null ||
      groupY.current === null ||
      targetY.current === null
    )
      return;
    placed.current = target ?? '';
    scroll.current?.scrollTo({
      y: listY.current + groupY.current + targetY.current,
      animated: false,
    });
    const node = targetName.current && findNodeHandle(targetName.current);
    if (node) AccessibilityInfo.setAccessibilityFocus(node);
  };
  const record = read.status === 'ready' ? read.value : null;
  const selected = target
    ? (record?.data.categories.find((c) => c.name === target) ??
      record?.data.categories.find(
        (c) => categoryKey(c.name) === categoryKey(target),
      ))
    : undefined;
  const ownAmount = count
    ? `${person} · ${formatMoney(amount)} across ${count} ${count === '1' ? 'category' : 'categories'}`
    : `${person} claimed ${formatMoney(amount)}`;
  return (
    <>
      <RouteOptions
        options={{
          title: 'Expense categories',
          ...(Platform.OS === 'android'
            ? { header: AndroidReadingHeader }
            : {}),
          ...headerItems(() => [closeSheetItem()]),
        }}
      />
      <Screen testID="expense-glossary" scrollRef={scroll}>
        {read.status === 'error' ? (
          <InlineError
            subject="Expense categories"
            onRetry={retry}
            testID="expense-glossary-error"
          />
        ) : !record ? (
          <Skeleton
            shape="rows"
            count={3}
            label="Loading expense categories"
            testID="expense-glossary-loading"
          />
        ) : (
          <View
            onLayout={(e) => {
              listY.current = e.nativeEvent.layout.y;
              place();
            }}
          >
            {target && !selected ? (
              <Text variant="body" wordSafe>
                No definition matches this category. Browse the full list below.
              </Text>
            ) : null}
            {record.data.groups.map((g, gi) => (
              <View
                key={g.id}
                style={gi ? styles.group : null}
                onLayout={
                  record.data.categories.some(
                    (c) => c.group === g.id && c === selected,
                  )
                    ? (e) => {
                        groupY.current = e.nativeEvent.layout.y;
                        place();
                      }
                    : undefined
                }
              >
                {g.blurb || g.title ? (
                  <Text
                    wordSafe
                    variant="groupHeader"
                    tone="inkSoft"
                    accessibilityRole="header"
                    style={styles.groupHeader}
                  >
                    {g.blurb || g.title}
                  </Text>
                ) : null}
                {record.data.categories
                  .filter((c) => c.group === g.id)
                  .map((c, ci) => {
                    const here = c === selected;
                    return (
                      <View
                        key={c.name}
                        testID={`expense-category-${categoryKey(c.name)}`}
                        onLayout={
                          here
                            ? (e) => {
                                targetY.current = e.nativeEvent.layout.y;
                                place();
                              }
                            : undefined
                        }
                        style={[
                          styles.category,
                          ci ? styles.inset : null,
                          here ? styles.here : null,
                        ]}
                      >
                        <View
                          ref={here ? targetName : undefined}
                          accessible
                          accessibilityRole="header"
                          accessibilityLabel={c.name}
                        >
                          <Heading level={3}>{c.name}</Heading>
                        </View>
                        {here && person && Number.isFinite(amount) ? (
                          <Text
                            wordSafe
                            variant="strong"
                            testID="expense-glossary-own"
                          >
                            {`${ownAmount}${years ? `, ${years}` : ''}`}
                          </Text>
                        ) : null}
                        <Text wordSafe variant="body">
                          {c.text}
                        </Text>
                        {c.note ? (
                          <Text wordSafe variant="footnote" tone="inkSoft">
                            {c.note}
                          </Text>
                        ) : null}
                        {here && c.url ? (
                          <LinkRow
                            title="Open original source"
                            accessibilityLabel={`Open original source for ${c.name}`}
                            external={{ url: c.url, label: c.source }}
                            testID="expense-glossary-original"
                          />
                        ) : null}
                      </View>
                    );
                  })}
              </View>
            ))}
            <View style={styles.source}>
              <BlockSource
                block={recordBlock(record)}
                citation={record.data.meta.source}
                licence={record.data.meta.licence ?? undefined}
                originals={record.data.categories.flatMap((c) =>
                  c.url
                    ? [{ label: c.source, url: c.url, record: c.name }]
                    : [],
                )}
                testID="expense-glossary-source"
              />
            </View>
            {/* The page's end, for journeys that scroll to it. */}
            <View
              testID="expense-glossary-end"
              collapsable={false}
              style={styles.end}
            />
          </View>
        )}
      </Screen>
    </>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    group: { marginTop: rhythm.section },
    groupHeader: { marginBottom: rhythm.heading },
    category: { paddingVertical: rhythm.block, gap: rhythm.line },
    inset: { borderTopWidth: hairline, borderTopColor: colors.dividerSubtle },
    here: {
      backgroundColor: colors.navyWash,
      marginHorizontal: -rhythm.block,
      paddingHorizontal: rhythm.block,
    },
    source: { marginTop: rhythm.group },
    end: { height: 1 },
  }),
);
