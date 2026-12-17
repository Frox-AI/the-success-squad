import React, {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from 'react';
import { AppState, Linking, Modal, Platform, StyleSheet, View } from 'react-native';
import { Text } from './text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Download, RefreshCw, Sparkles, Wrench, X } from 'lucide-react-native';
import {
  API_BASE, api, isAdmin, DEFAULT_SITE_CONFIG,
  type AppVersionInfo, type SiteConfig,
} from './api';
import { useStore } from './theme';
import {
  FONT_BODY, FONT_DISPLAY, FONT_MED, FONT_SEMI, Glass, Press, PrimaryButton,
} from './components';
import { AmbientBackground } from './motion';
import { APP_VERSION, compareVersions } from './version';

/**
 * Owner website controls + app update system.
 *
 * SiteProvider must sit INSIDE StoreProvider (it reads the signed-in
 * user for the maintenance bypass and the theme tokens). On mount it
 * fetches GET /api/site-config and GET /api/app-version; any failure
 * fails silently to the defaults (every feature on, no banner, no
 * maintenance, no update prompt) so a dead endpoint never bricks the
 * app. It also renders, around the app:
 *  - native: a liquid-glass "Update available" modal when a newer APK
 *    exists or this install is below minSupportedVersion (no Later
 *    button when forceUpdate is on or below the minimum);
 *  - web: a top "New version available" banner with Reload when the
 *    server is running a newer version than this bundle;
 *  - maintenance full-screen for signed-in non-admins (admins bypass
 *    so they can turn it back off; signed-out users still reach the
 *    login gate so an admin can sign in during maintenance).
 */
interface Site {
  config: SiteConfig;
  versionInfo: AppVersionInfo | null;
  refresh: () => Promise<void>;
  checkForUpdates: (manual: boolean) => Promise<string>;
}
const Ctx = createContext<Site | null>(null);
export const useSite = (): Site => {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSite outside SiteProvider');
  return s;
};
/** For components that may render outside the provider (none today). */
export const useSiteOptional = () => useContext(Ctx);

const isWeb = Platform.OS === 'web';

function updateTarget(info: AppVersionInfo | null): string {
  if (!info) return '';
  return compareVersions(info.latestApkVersion, APP_VERSION) > 0
    ? info.latestApkVersion
    : info.minSupportedVersion;
}
const nativeUpdateAvailable = (info: AppVersionInfo | null): boolean =>
  !!info && (compareVersions(info.latestApkVersion, APP_VERSION) > 0
    || compareVersions(APP_VERSION, info.minSupportedVersion) < 0);
const webUpdateAvailable = (info: AppVersionInfo | null): boolean =>
  !!info && compareVersions(info.currentServerVersion, APP_VERSION) > 0;

export function SiteProvider({ children }: { children: React.ReactNode }) {
  const { t, user } = useStore();
  const insets = useSafeAreaInsets();
  const [config, setConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [versionInfo, setVersionInfo] = useState<AppVersionInfo | null>(null);
  // Version key the user dismissed with Later / the banner X, this
  // session only. A newer release (different key) prompts again.
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [openError, setOpenError] = useState('');
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const fetchAll = useCallback(async (): Promise<{
    config: SiteConfig | null; versionInfo: AppVersionInfo | null;
  }> => {
    const [cfg, ver] = await Promise.allSettled([api.siteConfig(), api.appVersion()]);
    const nextConfig = cfg.status === 'fulfilled' ? cfg.value : null;
    const nextVersion = ver.status === 'fulfilled' ? ver.value : null;
    if (alive.current) {
      if (nextConfig) setConfig(nextConfig);
      if (nextVersion) setVersionInfo(nextVersion);
    }
    return { config: nextConfig, versionInfo: nextVersion };
  }, []);

  const refresh = useCallback(async (): Promise<void> => {
    await fetchAll();
  }, [fetchAll]);

  // Fetch on mount, and again when the signed-in user changes (the
  // endpoints may need auth, and maintenance/flags must apply right
  // after login without an app restart).
  const userId = user?.id ?? null;
  useEffect(() => { void fetchAll(); }, [fetchAll, userId]);

  // Re-check when the app returns to the foreground, so owner changes
  // (flags, banner, maintenance, a forced update) apply without a
  // relaunch. A dismissed prompt stays dismissed for the session.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void fetchAll();
    });
    return () => sub.remove();
  }, [fetchAll]);

  const checkForUpdates = useCallback(async (manual: boolean): Promise<string> => {
    const { versionInfo: info } = await fetchAll();
    if (!info) {
      return manual
        ? 'Could not check for updates right now. Check your connection and try again.'
        : '';
    }
    const available = isWeb ? webUpdateAvailable(info) : nativeUpdateAvailable(info);
    if (!available) return `You're on the latest version (v${APP_VERSION})`;
    // A manual check always re-shows the popup/banner, even if the
    // user tapped Later earlier this session.
    if (manual) { setDismissedKey(null); setOpenError(''); }
    const target = isWeb ? info.currentServerVersion : updateTarget(info);
    return `Update available: v${target} (you are on v${APP_VERSION}).`;
  }, [fetchAll]);

  const value = useMemo<Site>(
    () => ({ config, versionInfo, refresh, checkForUpdates }),
    [config, versionInfo, refresh, checkForUpdates],
  );

  /* ---- derived prompt state ---- */
  const belowMin = !!versionInfo
    && compareVersions(APP_VERSION, versionInfo.minSupportedVersion) < 0;
  const forced = !!versionInfo && (versionInfo.forceUpdate || belowMin);
  const nativeKey = versionInfo
    ? `apk:${versionInfo.latestApkVersion}:${versionInfo.minSupportedVersion}` : '';
  const webKey = versionInfo ? `web:${versionInfo.currentServerVersion}` : '';
  const showNativeModal = !isWeb && nativeUpdateAvailable(versionInfo)
    && (forced || dismissedKey !== nativeKey);
  const showWebBanner = isWeb && webUpdateAvailable(versionInfo)
    && (forced || dismissedKey !== webKey);
  const target = updateTarget(versionInfo);
  const apkUrl = versionInfo?.apkUrl?.trim() ?? '';

  const openApk = () => {
    if (!apkUrl) return;
    setOpenError('');
    // apkUrl may be stored site-relative; native Linking needs absolute.
    Linking.openURL(apkUrl.startsWith('/') ? `${API_BASE}${apkUrl}` : apkUrl).catch(() => {
      setOpenError('Could not open the download link. Try again, or ask admin for the APK.');
    });
  };
  const reloadWeb = () => {
    if (typeof window !== 'undefined') window.location.reload();
  };

  /* ---- maintenance gate ---- */
  const maintenanceOn = config.maintenance.enabled && !!user && !isAdmin(user);

  return (
    <Ctx.Provider value={value}>
      {maintenanceOn ? (
        <View style={{ flex: 1, backgroundColor: t.bg }}>
          <AmbientBackground />
          <View style={[styles.maintenanceWrap, { paddingTop: insets.top + 24 }]}>
            <Glass strong style={styles.maintenanceCard}>
              <View style={[styles.iconBadge, { backgroundColor: t.chip, borderColor: t.border }]}>
                <Wrench size={28} color={t.coral} />
              </View>
              <Text accessibilityRole="header"
                style={{ fontFamily: FONT_DISPLAY, fontSize: 24, color: t.ink, textAlign: 'center' }}>
                We&apos;ll be back soon
              </Text>
              <Text style={{
                fontFamily: FONT_BODY, fontSize: 15, color: t.muted,
                lineHeight: 22, textAlign: 'center',
              }}>
                {config.maintenance.message.trim()
                  || 'The Success Squad is down for maintenance right now. Please check back shortly.'}
              </Text>
              <View style={{ alignSelf: 'stretch' }}>
                <PrimaryButton label="Check again" onPress={() => { void refresh(); }} />
              </View>
            </Glass>
          </View>
        </View>
      ) : (
        <View style={{ flex: 1, backgroundColor: t.bg }}>
          {showWebBanner && versionInfo ? (
            <View style={{ paddingTop: insets.top, paddingHorizontal: 12 }}>
              <Glass strong style={[styles.webBanner, { borderColor: t.mint }]}>
                <Sparkles size={20} color={t.mint} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink }}>
                    New version available
                  </Text>
                  <Text numberOfLines={3} style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>
                    v{versionInfo.currentServerVersion} is live — you are on v{APP_VERSION}.
                    {versionInfo.changelog.trim() ? ` ${versionInfo.changelog.trim()}` : ''}
                  </Text>
                </View>
                <Press onPress={reloadWeb} label="Reload to update" shine>
                  <View style={[styles.reloadBtn, { backgroundColor: t.mint }]}>
                    <RefreshCw size={15} color={t.onAccent} />
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.onAccent }}>
                      Reload
                    </Text>
                  </View>
                </Press>
                {!forced && (
                  <Press onPress={() => setDismissedKey(webKey)} label="Dismiss update banner">
                    <View style={[styles.dismissBtn, { backgroundColor: t.chip, borderColor: t.border }]}>
                      <X size={16} color={t.muted} />
                    </View>
                  </Press>
                )}
              </Glass>
            </View>
          ) : null}
          <View style={{ flex: 1 }}>{children}</View>
        </View>
      )}

      {/* Native APK update popup */}
      {!isWeb && (
        <Modal visible={showNativeModal} transparent animationType="fade"
          onRequestClose={() => { if (!forced) setDismissedKey(nativeKey); }}>
          <View style={styles.modalWrap}>
            <Glass strong style={styles.modalCard}>
              <View style={[styles.iconBadge, { backgroundColor: t.chip, borderColor: t.border }]}>
                <Download size={28} color={t.mint} />
              </View>
              <Text accessibilityRole="header"
                style={{ fontFamily: FONT_DISPLAY, fontSize: 23, color: t.ink, textAlign: 'center' }}>
                Update available v{target}
              </Text>
              <Text style={{
                fontFamily: FONT_BODY, fontSize: 14, color: t.muted,
                lineHeight: 21, textAlign: 'center',
              }}>
                {belowMin
                  ? `This version (v${APP_VERSION}) is no longer supported. Please update to keep using The Success Squad.`
                  : forced
                    ? `A required update is ready. You are on v${APP_VERSION}.`
                    : `A newer version of The Success Squad is ready. You are on v${APP_VERSION}.`}
              </Text>
              {versionInfo?.changelog.trim() ? (
                <View style={[styles.changelog, { backgroundColor: t.chip, borderColor: t.border }]}>
                  <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.muted, marginBottom: 4 }}>
                    What&apos;s new
                  </Text>
                  <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.ink, lineHeight: 20 }}>
                    {versionInfo.changelog.trim()}
                  </Text>
                </View>
              ) : null}
              {!apkUrl && (
                <Text accessibilityRole="alert" style={{
                  fontFamily: FONT_MED, fontSize: 14, color: t.coral,
                  lineHeight: 20, textAlign: 'center',
                }}>
                  Download link not set yet — ask admin
                </Text>
              )}
              {openError ? (
                <Text accessibilityRole="alert" style={{
                  fontFamily: FONT_BODY, fontSize: 13, color: t.danger,
                  lineHeight: 19, textAlign: 'center',
                }}>
                  {openError}
                </Text>
              ) : null}
              <View style={{ alignSelf: 'stretch', opacity: apkUrl ? 1 : 0.45 }}>
                <PrimaryButton label="Update now" disabled={!apkUrl} onPress={openApk} />
              </View>
              {!forced && (
                <Press onPress={() => setDismissedKey(nativeKey)} label="Later">
                  <Text style={{
                    fontFamily: FONT_SEMI, fontSize: 15, color: t.muted,
                    textAlign: 'center', paddingVertical: 8, paddingHorizontal: 24,
                  }}>
                    Later
                  </Text>
                </Press>
              )}
            </Glass>
          </View>
        </Modal>
      )}
    </Ctx.Provider>
  );
}

const styles = StyleSheet.create({
  webBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingVertical: 12, marginTop: 10, borderRadius: 20,
  },
  reloadBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    minHeight: 44, paddingHorizontal: 16, borderRadius: 14, justifyContent: 'center',
  },
  dismissBtn: {
    width: 44, height: 44, borderRadius: 14, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  modalWrap: {
    flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20,
    backgroundColor: 'rgba(3,18,20,0.72)',
  },
  modalCard: {
    width: '100%', maxWidth: 440, padding: 24, gap: 12, alignItems: 'center',
  },
  maintenanceWrap: {
    flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20,
  },
  maintenanceCard: {
    width: '100%', maxWidth: 480, padding: 28, gap: 14, alignItems: 'center',
  },
  iconBadge: {
    width: 60, height: 60, borderRadius: 20, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  changelog: {
    alignSelf: 'stretch', borderRadius: 16, borderWidth: 1, padding: 14,
  },
});
