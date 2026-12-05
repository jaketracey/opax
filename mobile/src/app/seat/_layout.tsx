import { Stack } from 'expo-router';
import { useStackChrome } from '../../navigation/chrome';
import { seatScreens } from '../../navigation/stack/seat';
import { scrollBarsLayout } from '../../navigation/scroll-bars';
export default function Layout() {
  return (
    <Stack screenLayout={scrollBarsLayout} screenOptions={useStackChrome()}>
      {[...seatScreens()]}
    </Stack>
  );
}
