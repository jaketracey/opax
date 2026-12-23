import { Platform } from 'react-native';
import { designFlags } from '../../design/flags';

// Row insets follow the group. The page and header share white paper on iOS.
export function askSurface(): 'sunken' | 'paper' {
  return designFlags.groupedSurfaces ? 'sunken' : 'paper';
}

export function askGround() {
  return Platform.OS === 'ios' ? 'paper' : askSurface();
}
