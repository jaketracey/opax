import { Stack } from 'expo-router';
import {
  closeSheetItem,
  headerItems,
  useStackChrome,
} from '../../navigation/chrome';
import { openSource } from '../../navigation/external';
import { webOrigin } from '../../design/environment';
import { scrollBarsLayout } from '../../navigation/scroll-bars';

export { RouteErrorBoundary as ErrorBoundary } from '../../navigation/RouteErrorBoundary';
export default function CommunityStack() {
  const chrome = useStackChrome();
  return (
    <Stack
      screenLayout={scrollBarsLayout}
      screenOptions={{
        ...chrome,
        ...headerItems(() => [
          {
            type: 'button',
            label: 'Support',
            accessibilityLabel: 'Contact OPAX support',
            icon: { type: 'sfSymbol', name: 'questionmark.circle' },
            onPress: () =>
              void openSource(`${webOrigin}/support`, 'OPAX support'),
          },
          { ...closeSheetItem(), variant: 'plain' },
        ]),
      }}
    />
  );
}
