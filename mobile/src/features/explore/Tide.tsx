import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { useRead } from '../../api/useRead';
import { InsetGroup } from '../../design/layout';
import {
  Group,
  LinkRow,
  PadGrid,
  Screen,
  Section,
  SegmentedControl,
  Text,
} from '../../design/primitives';
import { ValueRow } from '../../design/rows';
import { topicRoute } from '../../navigation/routes/search';
import { ReadState, ShareBars } from '../reports/parts';
import {
  TIDE_PARLIAMENTS,
  TIDE_SORTS,
  changeText,
  noTopicLabelLine,
  shareText,
  tideCellText,
  tideCoverage,
  tideNote,
  tideRows,
  tideScopeLabel,
  tideSortHeader,
  topicLabel,
  type TideSort,
} from './model';
import { ExploreChrome } from './parts';
import { explore } from './runtime';
export default function Tide() {
  const { view } = useLocalSearchParams<{ view?: string }>();
  const [display, setDisplay] = useState<'bars' | 'table'>(
    view === 'table' ? 'table' : 'bars',
  );
  const [scope, setScope] = useState<'federal' | 'all'>('federal'),
    [order, setOrder] = useState<TideSort>('rising');
  const load = useCallback(
      (signal?: AbortSignal) => explore.tide(scope, signal),
      [scope],
    ),
    read = useRead(load);
  return (
    <>
      <ExploreChrome title="The tide" game="tide" />
      <Screen column="wide" testID="explore-tide-screen">
        <Section>
          <Text wordSafe variant="body">
            Which topics took up more or less of the debate over time?
          </Text>
          <Text variant="strong">Parliaments</Text>
          <SegmentedControl
            segments={[
              { value: 'federal', label: 'Federal' },
              { value: 'all', label: 'All' },
            ]}
            value={scope}
            onChange={(v) => setScope(v as 'federal' | 'all')}
          />
          <Text variant="footnote" wordSafe>
            {`Choose All to include ${TIDE_PARLIAMENTS.names}. Coverage varies by year.`}
          </Text>
          <Text variant="strong">Order</Text>
          <SegmentedControl
            segments={TIDE_SORTS}
            value={order}
            onChange={setOrder}
          />
          <Text variant="strong">View</Text>
          <SegmentedControl
            testID="tide-view"
            segments={[
              { value: 'bars', label: 'Charts' },
              { value: 'table', label: 'Table' },
            ]}
            value={display}
            onChange={setDisplay}
          />
        </Section>
        <ReadState
          read={read}
          citation="OPAX labelled speeches by decade"
          sheet={(data) => ({
            title: 'How to read the tide',
            coverage: tideScopeLabel(scope),
            notes: [tideNote(scope)],
            extra: (
              <InsetGroup>
                {tideCoverage(data.decades).map((item) => (
                  <ValueRow
                    key={item.label}
                    label={item.label}
                    value={item.value}
                  />
                ))}
              </InsetGroup>
            ),
          })}
          testID="tide"
        >
          {(data) => {
            const { rows, unlabelled } = tideRows(data, order);
            const missing = noTopicLabelLine(unlabelled);
            const filter = scope === 'federal' ? { state: 'federal' } : {};
            return (
              <Group>
                <Text variant="strong" wordSafe>
                  {tideSortHeader(order, data.decades)}
                </Text>
                <Text variant="footnote" wordSafe>
                  Each percentage is the topic’s share of speeches with a topic
                  label in that period. Select a period to read the speeches.
                </Text>
                <PadGrid>
                  {rows.map(({ slug, points, now, change }) => {
                    const title = topicLabel(slug);
                    const openPeriod = (i: number) => {
                      const d = data.decades.find(
                        (item) => item.slug === points[i]?.decade,
                      );
                      if (d)
                        router.push(
                          topicRoute(
                            slug,
                            {
                              from: String(d.from),
                              to: String(d.to),
                              ...filter,
                            },
                            title,
                          ),
                        );
                    };
                    const periods = points.map((p) => ({
                      ...p,
                      label:
                        data.decades.find((d) => d.slug === p.decade)?.label ??
                        p.decade,
                    }));
                    const summary =
                      order === 'now'
                        ? shareText(now)
                        : changeText(change).replace(
                            ' points',
                            ' percentage points',
                          );
                    return (
                      <Section key={slug} title={title}>
                        <LinkRow
                          title={summary}
                          accessibilityLabel={title + ', ' + summary}
                          onPress={() =>
                            router.push(topicRoute(slug, filter, title))
                          }
                        />
                        {display === 'table' ? (
                          <InsetGroup>
                            {periods.map((period, i) => (
                              <LinkRow
                                key={period.decade}
                                testID={'tide-' + slug + '-' + period.decade}
                                title={period.label}
                                detail={tideCellText(period)}
                                accessibilityLabel={[
                                  title,
                                  period.label,
                                  tideCellText(period),
                                ].join(', ')}
                                onPress={() => openPeriod(i)}
                              />
                            ))}
                          </InsetGroup>
                        ) : (
                          <ShareBars
                            label={title}
                            points={periods}
                            onSelect={openPeriod}
                          />
                        )}
                      </Section>
                    );
                  })}
                </PadGrid>
                {missing ? (
                  <Text variant="footnote" wordSafe>
                    {missing}
                  </Text>
                ) : null}
              </Group>
            );
          }}
        </ReadState>
      </Screen>
    </>
  );
}
