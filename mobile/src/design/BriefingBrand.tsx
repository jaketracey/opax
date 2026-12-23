import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { paletteFor } from './palette';
import { Text } from './text';
import { useColors } from './use-colors';

// Shared geometry with the website's masthead. The navy/blue stars follow
// appearance while the land keeps the launch screen's gold in both themes.
const land =
  'M108.6 23.0L113.3 31.2L116.6 37.9L124.0 48.0L132.9 58.7L134.0 66.4L128.5 80.9L125.7 90.4L117.5 95.3L111.9 93.6L104.1 92.4L97.8 84.9L93.3 83.6L82.3 74.2L65.5 80.3L52.6 83.9L46.2 81.8L47.8 75.4L45.3 67.0L42.0 60.5L44.2 49.4L52.6 45.8L62.1 40.2L64.4 36.4L69.0 32.0L73.3 30.1L78.7 32.8L81.8 27.0L84.6 24.4L89.9 26.1L95.8 26.5L94.9 29.1L92.6 32.6L96.2 35.4L100.6 36.6L104.7 39.2L106.6 33.1L106.9 27.4Z M113.8 100.1L121.3 100.4L121.9 104.3L119.0 109.0L115.3 105.8Z';
const stars =
  'M 88.0 1.0 L 90.9 7.1 L 97.0 10.0 L 90.9 12.9 L 88.0 19.0 L 85.1 12.9 L 79.0 10.0 L 85.1 7.1 Z M 142.7 29.9 L 144.8 34.2 L 149.2 36.4 L 144.8 38.5 L 142.7 42.9 L 140.6 38.5 L 136.2 36.4 L 140.6 34.2 Z M 156.2 87.6 L 158.8 93.0 L 164.2 95.6 L 158.8 98.2 L 156.2 103.6 L 153.6 98.2 L 148.2 95.6 L 153.6 93.0 Z M 118.4 137.1 L 120.3 141.1 L 124.4 143.1 L 120.3 145.0 L 118.4 149.1 L 116.4 145.0 L 112.4 143.1 L 116.4 141.1 Z M 57.6 135.1 L 60.2 140.5 L 65.6 143.1 L 60.2 145.7 L 57.6 151.1 L 55.0 145.7 L 49.6 143.1 L 55.0 140.5 Z M 19.8 89.1 L 21.9 93.5 L 26.3 95.6 L 21.9 97.7 L 19.8 102.1 L 17.6 97.7 L 13.3 95.6 L 17.6 93.5 Z M 33.3 27.4 L 36.2 33.4 L 42.3 36.4 L 36.2 39.3 L 33.3 45.4 L 30.3 39.3 L 24.3 36.4 L 30.3 33.4 Z';

/** The tab still owns the native “Today” name and the back button. */
export function BriefingBrand() {
  const colors = useColors();
  return (
    <View
      style={styles.lockup}
      accessible
      accessibilityRole="header"
      accessibilityLabel="OPAX, Today"
    >
      <Svg width={36} height={33} viewBox="0 0 176 160" accessible={false}>
        <Path d={land} translateY={14} fill={paletteFor('light').bronzeBright} />
        <Path d={stars} fill={colors.link} />
      </Svg>
      <Text
        variant="sectionTitle"
        maxFontSizeMultiplier={1.18}
        style={styles.name}
      >
        OPAX
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  lockup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontWeight: '800', letterSpacing: -1 },
});
