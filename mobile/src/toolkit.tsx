import React from 'react';
import { Platform, Share, StyleSheet, View } from 'react-native';
import { Text } from './text';
import { useStore } from './theme';
import { FONT_BODY, FONT_DISPLAY, FONT_SEMI, Glass, Press } from './components';
import type { LucideIcon } from 'lucide-react-native';

export function Notice({ text, tone }: { text: string; tone?: 'error' | 'ok' }) {
  const { t } = useStore();
  if (!text) return null;
  return (
    <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{
      fontFamily: FONT_BODY, fontSize: 14, lineHeight: 20, marginVertical: 10,
      color: tone === 'error' ? t.danger : t.mint,
    }}>
      {text}
    </Text>
  );
}
export const errText = (e: unknown, fallback: string) =>
  (e instanceof Error ? e.message : fallback);

/** Copy on web, native share sheet elsewhere. Returns how it went. */
export async function copyOrShare(text: string, title = 'Success Squad'): Promise<string> {
  if (Platform.OS === 'web') {
    try {
      await navigator.clipboard.writeText(text);
      return 'Copied to clipboard.';
    } catch { /* fall through to share */ }
  }
  try {
    await Share.share({ title, message: text });
    return 'Share sheet opened.';
  } catch {
    return 'Could not copy or share on this device.';
  }
}

/** Download JSON on web; share it as text on native. */
export async function downloadOrShareJson(data: unknown, filename: string): Promise<string> {
  const text = JSON.stringify(data, null, 2);
  if (Platform.OS === 'web') {
    try {
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
      return 'Your data file downloaded.';
    } catch { /* fall through */ }
  }
  return copyOrShare(text, filename);
}

/** Salted iterated hash for the local app-lock PIN (never stored plain). */
export function hashPin(pin: string): string {
  let h1 = 0xdeadbeef; let h2 = 0x41c6ce57;
  const salted = `success-squad-pin:${pin}`;
  for (let round = 0; round < 5000; round += 1) {
    for (let i = 0; i < salted.length; i += 1) {
      const ch = salted.charCodeAt(i) + round;
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  }
  return `pin1:${(h2 >>> 0).toString(16)}${(h1 >>> 0).toString(16)}`;
}

export function ToolCard({ icon: Icon, title, body, onPress, color }: {
  icon: LucideIcon; title: string; body: string; onPress: () => void; color?: string;
}) {
  const { t } = useStore();
  return (
    <Press onPress={onPress} label={title} hint={body} shine tilt>
      <Glass style={styles.card}>
        <View style={[styles.iconBadge, { backgroundColor: t.chip, borderColor: t.border }]}>
          <Icon size={24} color={color ?? t.mint} />
        </View>
        <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 16, color: t.ink }}>{title}</Text>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 18 }}>
          {body}
        </Text>
      </Glass>
    </Press>
  );
}

export function StatPill({ label, value }: { label: string; value: string }) {
  const { t } = useStore();
  return (
    <Glass style={styles.statPill}>
      {/* combined label announced as one stat */}
      <Text accessibilityLabel={`${label}: ${value}`}
        style={{ fontFamily: FONT_DISPLAY, fontSize: 20, color: t.ink }}>{value}</Text>
      <Text importantForAccessibility="no" style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>{label}</Text>
    </Glass>
  );
}

export function SmallButton({ label, onPress, coral, disabled }: {
  label: string; onPress: () => void; coral?: boolean; disabled?: boolean;
}) {
  const { t } = useStore();
  return (
    <Press onPress={onPress} label={label} disabled={disabled}>
      <View style={[styles.smallBtn, {
        backgroundColor: coral ? t.coral : t.mint, opacity: disabled ? 0.5 : 1,
      }]}>
        <Text style={{
          fontFamily: FONT_SEMI, fontSize: 13, color: coral ? '#2A0B06' : t.onAccent,
        }}>
          {label}
        </Text>
      </View>
    </Press>
  );
}

export const toolStyles = StyleSheet.create({
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  cardPad: { padding: 18, gap: 10, marginBottom: 12 },
});

const styles = StyleSheet.create({
  card: { padding: 18, gap: 8, minHeight: 138, height: '100%', marginBottom: 12 },
  iconBadge: {
    width: 48, height: 48, borderRadius: 16, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  statPill: { flex: 1, padding: 14, gap: 2, minWidth: 96 },
  smallBtn: {
    minHeight: 44, paddingHorizontal: 16, borderRadius: 13,
    alignItems: 'center', justifyContent: 'center',
  },
});
