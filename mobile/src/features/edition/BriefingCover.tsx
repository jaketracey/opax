import { useId } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { paletteFor } from '../../design/palette';

// The cover is printed on the same navy stock in both appearances. Fade to
// solid navy before the title so longer headlines and larger text can grow
// down the page without moving the photo or losing their contrast.
// Kgbo, Wikimedia Commons, CC BY-SA 4.0. Full credit in SourcesScreen.
export function BriefingCover() {
  const id = useId();
  const navy = paletteFor('light').navy;
  return (
    <View pointerEvents="none" accessibilityElementsHidden style={styles.cover}>
      <Image
        fadeDuration={0}
        source={require('../../../assets/parliament-house-forecourt.jpg')}
        accessible={false}
        accessibilityIgnoresInvertColors
        style={styles.image}
        resizeMode="cover"
      />
      {/* A unit viewBox rescales after the Duo rail changes the card width. */}
      <Svg width="100%" height="100%" viewBox="0 0 1 1" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={navy} stopOpacity={0.02} />
            <Stop offset="0.33" stopColor={navy} stopOpacity={0.17} />
            <Stop offset="0.60" stopColor={navy} stopOpacity={0.91} />
            <Stop offset="1" stopColor={navy} />
          </LinearGradient>
        </Defs>
        <Rect width={1} height={1} fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { position: 'absolute', top: 0, left: 0, right: 0, height: 226 },
  image: { width: '100%', height: '100%', position: 'absolute' },
});
