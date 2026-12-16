import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { loginMayProceed } from '../captcha/turnstile-challenge';
import { MobileTurnstile } from '../captcha/mobile-turnstile';
import { useCopy, useDirection, useLocale } from '../i18n';
import { ApiError } from '../lib/api';
import { useSession } from '../session/session';
import { colors } from '../theme';
import { Body, Button, Card, Eyebrow, Failure, Field, Page, Title } from '../ui';

export default function LoginScreen() {
  const copy = useCopy();
  const { text, row } = useDirection();
  const { toggle } = useLocale();
  const router = useRouter();
  const { status, login } = useSession();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [challengeKey, setChallengeKey] = useState(0);
  const [error, setError] = useState<unknown>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);

  if (status === 'ready') {
    return <Redirect href="/home" />;
  }

  async function submit(): Promise<void> {
    const nextIdentifier = identifier.trim();
    if (!nextIdentifier || !password) {
      setFieldError(copy.required);
      setError(null);
      return;
    }
    if (password.length < 8) {
      setFieldError(copy.passwordTooShort);
      setError(null);
      return;
    }
    setFieldError(null);
    const configured = Boolean(process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY && process.env.EXPO_PUBLIC_TURNSTILE_BASE_URL);
    if (!configured) {
      setError(new ApiError({ code: 'CAPTCHA_UNAVAILABLE', message: 'CAPTCHA_UNAVAILABLE' }));
      return;
    }
    if (!loginMayProceed(turnstileToken)) {
      setError(new ApiError({ code: 'CAPTCHA_REQUIRED', message: 'CAPTCHA_REQUIRED' }));
      return;
    }
    try {
      await login(nextIdentifier, password, turnstileToken);
    } catch (caught) {
      setTurnstileToken('');
      setChallengeKey((current) => current + 1);
      setError(caught);
    }
  }

  function retry(): void {
    setTurnstileToken('');
    setChallengeKey((current) => current + 1);
    setError(null);
  }

  return (
    <Page>
      <View style={[row, { justifyContent: 'space-between', alignItems: 'center' }]}>
        <Eyebrow>{copy.product}</Eyebrow>
        <Button label={copy.language} onPress={toggle} tone="quiet" />
      </View>
      <Button label={copy.product} onPress={() => router.push('/onboarding')} tone="quiet" />
      <Title>{copy.loginTitle}</Title>
      <Body>{copy.tagline}</Body>
      <Card>
        <Text style={[text, { color: colors.muted }]}>{copy.identifier}</Text>
        <Field
          accessibilityLabel={copy.identifier}
          autoCapitalize="none"
          autoComplete="username"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="username"
          value={identifier}
          onChangeText={setIdentifier}
          style={{ writingDirection: 'ltr', textAlign: 'left' }}
        />
        <Text style={[text, { color: colors.muted }]}>{copy.password}</Text>
        <Field
          accessibilityLabel={copy.password}
          autoComplete="current-password"
          secureTextEntry={!showPassword}
          textContentType="password"
          value={password}
          onChangeText={setPassword}
          style={{ writingDirection: 'ltr', textAlign: 'left' }}
        />
        <Button
          label={showPassword ? copy.hidePassword : copy.showPassword}
          onPress={() => setShowPassword((current) => !current)}
          tone="quiet"
        />
        {fieldError ? <Text style={{ color: colors.clay, fontSize: 16 }}>{fieldError}</Text> : null}
        <MobileTurnstile
          resetKey={challengeKey}
          unavailable={copy.errors.CAPTCHA_UNAVAILABLE}
          onToken={setTurnstileToken}
        />
        <Button label={copy.signIn} onPress={() => void submit()} />
        <Button label={copy.forgot} onPress={() => router.push('/forgot')} tone="quiet" />
      </Card>
      {error ? <Failure error={error instanceof ApiError ? error : error} onRetry={retry} /> : null}
    </Page>
  );
}
