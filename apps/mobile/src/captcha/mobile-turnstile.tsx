import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { colors } from '../theme';
import { acceptedBaseUrl, acceptedChallengeToken, allowedChallengeRequest, challengeHtml, parseChallengeMessage } from './turnstile-challenge';

export function MobileTurnstile({
  resetKey,
  unavailable,
  onToken,
}: {
  resetKey: number;
  unavailable: string;
  onToken: (token: string) => void;
}) {
  const siteKey = process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY?.trim();
  const baseUrl = acceptedBaseUrl(process.env.EXPO_PUBLIC_TURNSTILE_BASE_URL);
  const html = useMemo(() => (siteKey && baseUrl ? challengeHtml(siteKey) : ''), [baseUrl, siteKey]);
  if (!siteKey || !baseUrl || !html) {
    return <Text style={styles.alert}>{unavailable}</Text>;
  }
  return (
    <View style={styles.frame}>
      <WebView
        key={resetKey}
        source={{ html, baseUrl }}
        javaScriptEnabled
        domStorageEnabled
        mixedContentMode="never"
        javaScriptCanOpenWindowsAutomatically={false}
        originWhitelist={['https://*', 'http://localhost', 'http://127.0.0.1', 'about:*']}
        setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={(request) => {
          const allowed = allowedChallengeRequest(request.url, baseUrl);
          if (!allowed) onToken('');
          return allowed;
        }}
        onError={() => onToken('')}
        onHttpError={() => onToken('')}
        onMessage={(event) => {
          onToken(acceptedChallengeToken(parseChallengeMessage(event.nativeEvent.data)));
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { height: 80, overflow: 'hidden' },
  alert: { color: colors.clay, fontSize: 16 },
});
