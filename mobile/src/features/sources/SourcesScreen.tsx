import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, RefreshControl } from 'react-native';
import { portraits } from '../../api/runtime';
import { formatCount } from '../../design/format';
import { InsetGroup, LinkRow, Screen, Text } from '../../design/primitives';
import { useColors } from '../../design/use-colors';
import { explore } from '../explore/runtime';
import { sourcesHrefs, useSourcesBase } from './base';
import { code, statement } from './datasets';
import { fontList } from './FontsList';
import { useSources } from './loader';
import { sourcesCopy as text } from './parts';

/** The hub's counts that need a read: shown once loaded, absent on failure. */
function useCreditCounts(request: number) {
  const [counts, setCounts] = useState<{
    portraits?: number;
    photos?: number;
  }>({});
  useEffect(() => {
    let active = true;
    void portraits
      ?.list()
      .then((rows) => {
        if (active) setCounts((c) => ({ ...c, portraits: rows.length }));
      })
      .catch(() => {});
    void explore
      .pictures()
      .then((record) => {
        const n = Object.values(record.data).flat().length;
        if (active) setCounts((c) => ({ ...c, photos: n }));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [request]);
  return counts;
}

/**
 * Sources and licences (account.md 4.2): one statement, four lists with
 * their counts, and OPAX's own code. The same hub in the Account sheet and
 * the Licence sheet; its rows push within whichever stack it is in. The 1.0
 * link `?dataset=<id>` opens that dataset in place of the hub.
 */
export function SourcesScreen() {
  const colors = useColors();

  const href = sourcesHrefs(useSourcesBase());
  const { dataset } = useLocalSearchParams<{ dataset?: string }>();
  const sources = useSources();
  const [request, setRequest] = useState(0);
  const counts = useCreditCounts(request);
  if (typeof dataset === 'string' && dataset)
    return <Redirect href={href.dataset(dataset)} />;
  const value = (n: number | undefined) =>
    n === undefined ? undefined : formatCount(n);
  return (
    <Screen
      grouped
      testID="sources-screen"
      refreshControl={
        <RefreshControl
          colors={[colors.navy]}
          progressBackgroundColor={colors.raised}
          refreshing={sources.refreshing}
          onRefresh={() => {
            sources.refresh();
            setRequest((n) => n + 1);
          }}
          tintColor={colors.navy}
        />
      }
    >
      <Text wordSafe variant="body" testID="sources-statement">
        {statement}
      </Text>
      <InsetGroup>
        <LinkRow
          title={text.datasets}
          value={formatCount(sources.list.length)}
          href={href.datasets}
          testID="sources-datasets"
        />
        <LinkRow
          title={text.portraits}
          value={value(counts.portraits)}
          href={href.portraits}
          testID="sources-portraits"
        />
        <LinkRow
          title={text.photos}
          value={value(counts.photos)}
          href={href.photos}
          testID="sources-photos"
        />
        <LinkRow
          title={text.fonts}
          value={formatCount(fontList().length)}
          href={href.fonts}
          testID="sources-fonts"
        />
      </InsetGroup>
      {Platform.OS === 'ios' ? (
        <InsetGroup>
          <LinkRow
            title="Daily briefing photograph"
            detail="Parliament House, Canberra, by Kgbo via Wikimedia Commons. Cropped with a navy overlay."
            external={{
              url: 'https://commons.wikimedia.org/wiki/File:Exterior_of_Parliament_House,_Canberra,_2022,_04.jpg',
              label: 'Original photograph',
            }}
            testID="sources-briefing-photo"
          />
          <LinkRow
            title="Photo licence · CC BY-SA 4.0"
            external={{
              url: 'https://creativecommons.org/licenses/by-sa/4.0/',
              label: 'Creative Commons Attribution-ShareAlike 4.0',
            }}
            testID="sources-briefing-licence"
          />
        </InsetGroup>
      ) : null}
      <InsetGroup>
        <LinkRow
          title={code.title}
          detail={code.licence}
          external={{ url: code.url, label: code.title }}
          testID="sources-code"
        />
      </InsetGroup>
    </Screen>
  );
}
export default SourcesScreen;
