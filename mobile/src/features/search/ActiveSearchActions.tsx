import { Host, Menu, Button as SwiftButton } from '@expo/ui/swift-ui';
import {
  accessibilityIdentifier,
  frame,
  labelStyle,
} from '@expo/ui/swift-ui/modifiers';
import type { NativeStackHeaderItem } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Button, IconButton } from '../../design/controls';
import type { SFSymbol } from '../../design/icon';
import { minimumTarget, rhythm } from '../../design/tokens';

type SearchMenu = Extract<NativeStackHeaderItem, { type: 'menu' }>;

function menuRows(items: SearchMenu['menu']['items']): React.ReactElement[] {
  return items.map((item) => {
    const symbol = item.icon?.type === 'sfSymbol' ? item.icon.name : undefined;
    return item.type === 'submenu' ? (
      <Menu key={item.label} label={item.label} systemImage={symbol}>
        {menuRows(item.items)}
      </Menu>
    ) : (
      <SwiftButton
        key={item.label}
        label={item.label}
        systemImage={symbol}
        onPress={item.onPress}
      />
    );
  });
}

/** Compact iPhone search replaces the navigation bar until Cancel, including
 * after the keyboard closes. Use the same actions, query and sort checkmark
 * in the results so changing scope does not leave them inaccessible. */
export function ActiveSearchActions({
  items,
}: {
  items: NativeStackHeaderItem[];
}) {
  return (
    <View style={styles.row} testID="search-active-actions">
      {items.map((item) => {
        if (item.type === 'menu')
          return (
            <Host key={item.label} style={styles.menu}>
              <Menu
                label={item.label}
                systemImage="ellipsis.circle"
                modifiers={[
                  labelStyle('iconOnly'),
                  frame({ minWidth: minimumTarget, minHeight: minimumTarget }),
                  accessibilityIdentifier('search-active-more'),
                ]}
              >
                {menuRows(item.menu.items)}
              </Menu>
            </Host>
          );
        if (item.type !== 'button' || item.icon?.type !== 'sfSymbol')
          return null;
        const label = item.accessibilityLabel ?? item.label;
        const symbol = item.icon.name as SFSymbol;
        return item.label === 'Filters' ? (
          <Button
            key={item.label}
            label={item.label}
            accessibilityLabel={label}
            testID="search-active-filters"
            variant="default"
            size="compact"
            hug
            icon={symbol}
            onPress={item.onPress}
          />
        ) : (
          <IconButton
            key={item.label}
            symbol={symbol}
            accessibilityLabel={label}
            onPress={item.onPress}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: rhythm.tight,
  },
  menu: { width: minimumTarget, height: minimumTarget },
});
