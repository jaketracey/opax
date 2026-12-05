import { Stack } from 'expo-router';
import { useStackChrome } from '../../navigation/chrome';
import { welcomeScreens } from '../../navigation/stack/seat';
import { scrollBarsLayout } from '../../navigation/scroll-bars';

/**
 * The welcome page has no bar, so the stack's hard top scroll edge would
 * draw its divider under the status bar (w4-welcome-01). The page hides
 * its top edge; the seat step keeps the stack's chrome under its bar.
 */
export default function Layout() {
  const chrome = useStackChrome();
  return (
    <Stack screenLayout={scrollBarsLayout} screenOptions={chrome}>
      {[...welcomeScreens()]}
    </Stack>
  );
}
