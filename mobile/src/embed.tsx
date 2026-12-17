import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { WebView } from 'react-native-webview';

/** Native in-app embed (YouTube player / Jitsi room / live chat).
 *  Web uses embed.web.tsx (iframe) via Metro platform resolution. */
export function Embed({ uri, title, style, height }: {
  uri: string; title: string; style?: StyleProp<ViewStyle>; height?: number;
}) {
  return (
    <View style={[{ height: height ?? 320, borderRadius: 18, overflow: 'hidden' }, style]}>
      <WebView
        source={{ uri }}
        accessibilityLabel={title}
        allowsFullscreenVideo
        mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
        javaScriptEnabled
        domStorageEnabled
        style={{ flex: 1, backgroundColor: 'transparent' }}
      />
    </View>
  );
}
