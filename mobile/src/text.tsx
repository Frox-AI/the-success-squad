import React from 'react';
import { StyleSheet, Text as RNText, type TextProps, type TextStyle } from 'react-native';
import { useStoreOptional } from './theme';

/**
 * App-wide accessible Text: every screen imports Text from here, so the
 * font-size slider and dyslexia-friendly spacing/font in Settings apply
 * everywhere (not just one screen). High contrast is token-level (theme).
 */
export function Text({ style, ...props }: TextProps) {
  const store = useStoreOptional();
  const scale = store?.settings.fontScale ?? 1;
  const dyslexia = store?.settings.dyslexiaFriendly ?? false;
  if (scale === 1 && !dyslexia) return <RNText {...props} style={style} />;
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const override: TextStyle = {};
  if (typeof flat.fontSize === 'number') override.fontSize = Math.round(flat.fontSize * scale * 10) / 10;
  else if (scale !== 1) override.fontSize = Math.round(14 * scale * 10) / 10;
  if (typeof flat.lineHeight === 'number') {
    override.lineHeight = Math.round(flat.lineHeight * scale * (dyslexia ? 1.25 : 1) * 10) / 10;
  } else if (dyslexia && override.fontSize) {
    override.lineHeight = Math.round(override.fontSize * 1.7 * 10) / 10;
  }
  if (dyslexia) {
    override.letterSpacing = Math.max(flat.letterSpacing ?? 0, 0.8);
    // Plain, highly legible sans instead of display faces.
    override.fontFamily = undefined;
  }
  return <RNText {...props} style={[style, override]} />;
}
