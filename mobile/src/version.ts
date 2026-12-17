/**
 * Single version source for the running app.
 *
 * Bump this together with `expo.version` in app.json on every release
 * (web deploy and APK build alike) so the update checks in site.tsx
 * compare the right number against the server's app-version config.
 * expo-constants is not installed, so this constant is the source of
 * truth at runtime.
 */
export const APP_VERSION = '1.0.1';

/**
 * Compare two dotted version strings ("1.2.3", "v1.2", "2").
 * Returns a negative number when a < b, 0 when equal, positive when a > b.
 * Missing segments count as 0; non-numeric segments count as 0 so a
 * malformed server value can never crash the update check.
 */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string): number[] =>
    String(v ?? '')
      .trim()
      .replace(/^v/i, '')
      .split('.')
      .map((part) => {
        const n = parseInt(part, 10);
        return Number.isFinite(n) && n > 0 ? n : 0;
      });
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}
