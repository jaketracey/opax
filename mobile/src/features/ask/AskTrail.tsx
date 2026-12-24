import { StyleSheet, View } from 'react-native';
import { Icon } from '../../design/icon';
import { symbols } from '../../design/symbols';
import { Text } from '../../design/text';
import { rhythm } from '../../design/tokens';
import type { AskStep } from './stream';
import {
  TRAIL_SHOWN,
  earlierText,
  foundText,
  trailLabel,
  trailLine,
} from './status';

/**
 * What Ask has done so far, under the status line: each lookup that has
 * ended, in the Worker's own words ("Checking annual reports: Treasury"),
 * with what it came back with, then what has been found so far. The status
 * line above names the lookup still running. A long research run keeps the
 * latest few and counts the rest. It draws nothing until a lookup ends or
 * the retrieval reports a count, so a quick answer looks as it did.
 *
 * One element for VoiceOver and TalkBack, read on demand and never a live
 * region: the status line already announces the stage.
 */
export function AskTrail({
  trail,
  reading,
}: {
  trail: readonly AskStep[];
  reading: number;
}) {
  const found = foundText(trail, reading);
  if (!trail.length && !found) return null;
  const earlier = Math.max(0, trail.length - TRAIL_SHOWN);
  const shown = earlier ? trail.slice(-TRAIL_SHOWN) : trail;
  return (
    <View
      accessible
      accessibilityLabel={trailLabel(trail, reading)}
      accessibilityLanguage="en-AU"
      accessibilityLiveRegion="none"
      style={styles.trail}
      testID="ask-trail"
    >
      {earlier ? (
        <Text
          wordSafe
          variant="footnote"
          tone="inkSoft"
          testID="ask-trail-earlier"
        >
          {earlierText(earlier)}
        </Text>
      ) : null}
      {shown.map((step) => (
        <View key={step.id} style={styles.lookup}>
          <Icon
            name={
              step.state === 'done'
                ? symbols.selected
                : symbols.exclamationmarkCircle
            }
            tone={step.state === 'done' ? 'link' : 'inkSoft'}
            size={14}
            weight="semibold"
          />
          <Text
            wordSafe
            variant="footnote"
            tone="inkSoft"
            style={styles.description}
            testID={`ask-trail-step-${step.id}`}
          >
            {trailLine(step)}
          </Text>
        </View>
      ))}
      {found ? (
        <Text wordSafe variant="footnote" testID="ask-trail-found">
          {found}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  trail: { gap: rhythm.line },
  lookup: { flexDirection: 'row', alignItems: 'center', gap: rhythm.tight },
  description: { flexShrink: 1 },
});
