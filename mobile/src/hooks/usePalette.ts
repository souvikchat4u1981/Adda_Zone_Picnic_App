import { useColorScheme } from 'react-native';

import { Palette } from '@/constants/palette';

export function usePalette() {
  const scheme = useColorScheme();
  return scheme === 'dark' ? Palette.dark : Palette.light;
}
