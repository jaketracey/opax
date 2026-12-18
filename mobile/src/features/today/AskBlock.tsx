import { TalkRow } from '../ask/TalkRow';
import { PadReading } from '../../design/adaptive';
import { View } from 'react-native';
import { InsetGroup, SectionHeader } from '../../design/layout';
import { LinkRow } from '../../design/rows';
import { symbols } from '../../design/symbols';
import { rhythm } from '../../design/tokens';
import { track } from '../../analytics';
import { useAskNow } from '../ask/open';
import { starterList } from '../ask/starters';
import { starterPair, type SydneyDate } from './rules';

/** The day's two starters from the reviewed list, in order, wrapping. */
export const todayStarters = (
  today: SydneyDate,
  list: readonly string[] = starterList,
) => starterPair(today, list);

/**
 * Ask about parliament (today.md 5.11): two starters a day. Each row shows
 * its question, so a tap switches to the Ask tab and asks it at once in a
 * new conversation (Jake, 13 Nov; `useAskNow`). No source line (no figure).
 * Absent with no reviewed list.
 */
export function AskBlock({ today }: { today: SydneyDate }) {
  const askNow = useAskNow();
  const starters = todayStarters(today);
  if (!starters.length) return null;
  return (
    <PadReading>
      <View testID="today-ask" style={{ gap: rhythm.heading }}>
        <SectionHeader
          compact
          title="Ask OPAX"
          testID="today-ask-title"
        />
        <InsetGroup>
          <TalkRow rowID="today-voice" />
          {starters.map((question, i) => (
            <LinkRow
              key={question}
              title={question}
              symbol={symbols.ask}
              symbolInk="navy"
              onPress={() => {
                track('opax_chip', { chip_kind: 'ask', placement: 'today' });
                askNow({ question });
              }}
              accessibilityHint="Asks this question"
              testID={`today-ask-${i}`}
            />
          ))}
        </InsetGroup>
      </View>
    </PadReading>
  );
}
