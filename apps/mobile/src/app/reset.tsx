import { useRouter } from 'expo-router';
import { useState } from 'react';
import { parentApi } from '../lib/api';
import { useCopy } from '../i18n';
import { Body, Button, Card, Failure, Field, Page, Title } from '../ui';

export default function ResetScreen() {
  const copy = useCopy();
  const router = useRouter();
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  async function submit(): Promise<void> {
    if (password.length < 8) {
      setError(new Error(copy.passwordTooShort));
      return;
    }
    if (password !== confirm) {
      setError(new Error(copy.passwordTooShort));
      return;
    }
    setPending(true);
    setError(null);
    try {
      await parentApi.resetPassword(token.trim(), password, confirm);
      setDone(true);
    } catch (caught) {
      setError(caught);
    } finally {
      setPending(false);
    }
  }

  return (
    <Page>
      <Button label={copy.back} onPress={() => router.back()} tone="quiet" />
      <Title>{copy.resetTitle}</Title>
      <Card>
        <Field accessibilityLabel={copy.resetToken} autoCapitalize="none" value={token} onChangeText={setToken} />
        <Field accessibilityLabel={copy.password} secureTextEntry value={password} onChangeText={setPassword} />
        <Field accessibilityLabel={copy.confirmPassword} secureTextEntry value={confirm} onChangeText={setConfirm} />
        <Button label={pending ? copy.loading : copy.signIn} onPress={() => void submit()} disabled={pending} />
        {done ? <Body>{copy.resetDone}</Body> : null}
      </Card>
      {error ? <Failure error={error} onRetry={() => void submit()} /> : null}
    </Page>
  );
}
