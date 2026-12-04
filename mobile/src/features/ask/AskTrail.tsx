import { StyleSheet, View } from 'react-native';
import { Text } from '../../design/text';
import { rhythm } from '../../design/tokens';
import type { AskStep } from './stream';
import {
  TRAIL_SHOWN,
  foundText,
  stepOutcome,
  stepText,
  trailLabel,
} from './status';

/**
 * What Ask has done so far, under the status line: each lookup that has
 * ended, in the Worker's own words ("Checking annual reports: Treasury"),
 * with what it came back with, then the records found so far. The status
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
          {`${earlier} earlier ${earlier === 1 ? 'lookup' : 'lookups'}`}
        </Text>
      ) : null}
      {shown.map((step) => {
        const outcome = stepOutcome(step);
        return (
          <Text
            key={step.id}
            wordSafe
            variant="footnote"
            tone="inkSoft"
            testID={`ask-trail-step-${step.id}`}
          >
            {outcome ? `${stepText(step)} · ${outcome}` : stepText(step)}
          </Text>
        );
      })}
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
});
