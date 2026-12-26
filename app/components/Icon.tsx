// components/Icon.tsx
// One thin-line icon style for the whole app. Screens keep writing Ionicons names; this draws the
// matching Feather icon (2px stroke, no fills) so every icon has the same weight. A few icons
// stay filled on purpose because the fill is the meaning (a favorite that is on, the Google logo).

import React from 'react';
import { StyleSheet } from 'react-native';
import { Feather, Ionicons as IoniconsBase } from '@expo/vector-icons';

type IonName = keyof typeof IoniconsBase.glyphMap;
import { featherNameFor } from './iconMap';
import AppIcon from './AppIcons';
import { CUSTOM_FOR } from './appGlyphs';

export { CUSTOM_FOR };



type Props = React.ComponentProps<typeof IoniconsBase>;

function IconImpl({ name, size = 20, ...rest }: Props) {
  const custom = CUSTOM_FOR[String(name).replace(/-(outline|sharp)$/, '')];
  if (custom) {
    const color = (rest as any).color ?? StyleSheet.flatten((rest as any).style)?.color ?? '#000';
    return <AppIcon name={custom} size={Math.round(Number(size) * 0.92)} color={color} style={(rest as any).style} />;
  }
  const feather = featherNameFor(String(name));
  // Feather glyphs read slightly larger than Ionicons at the same size
  if (feather) return <Feather name={feather} size={Math.round(Number(size) * 0.9)} {...(rest as any)} />;
  return <IoniconsBase name={name as IonName} size={size} {...rest} />;
}

// Drop-in replacement for `import { Ionicons } from '@expo/vector-icons'`
export const Ionicons = Object.assign(IconImpl, { glyphMap: IoniconsBase.glyphMap });
export default Ionicons;

/** For react-native-paper's `icon` / `leadingIcon` props. */
export const paperIcon = (ionName: IonName) => ({ size, color }: { size: number; color: string }) =>
  <Ionicons name={ionName} size={size} color={color} />;
