import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

/** Web in-app embed: a real iframe (youtube-nocookie / meet.jit.si /
 *  YouTube live chat). Never a redirect out of the app. */
export function Embed({ uri, title, style, height }: {
  uri: string; title: string; style?: StyleProp<ViewStyle>; height?: number;
}) {
  return (
    <View style={[{ height: height ?? 320, borderRadius: 18, overflow: 'hidden' }, style]}>
      {React.createElement('iframe', {
        src: uri,
        title,
        style: { width: '100%', height: '100%', border: 0, display: 'block' },
        allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; camera; microphone; display-capture; fullscreen',
        allowFullScreen: true,
        referrerPolicy: 'strict-origin-when-cross-origin',
      })}
    </View>
  );
}
