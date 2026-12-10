import { useRouter } from 'expo-router';
import { useState } from 'react';
import { parentApi } from '../lib/api';
import { useCopy } from '../i18n';
import { Body, Button, Card, Failure, Field, Page, Title } from '../ui';

export default function ForgotScreen() {
  const copy = useCopy();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  async function submit(): Promise<void> {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError(new Error(copy.emailInvalid));
      return;
    }
    setPending(true);
    setError(null);
    try {
      await parentApi.forgotPassword(email.trim());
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
      <Title>{copy.forgotTitle}</Title>
      <Body>{copy.forgotBody}</Body>
      <Card>
        <Field accessibilityLabel={copy.identifier} autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
        <Button label={pending ? copy.loading : copy.forgot} onPress={() => void submit()} disabled={pending} />
        {done ? <Body>{copy.forgotSent}</Body> : null}
      </Card>
      {error ? <Failure error={error} onRetry={() => void submit()} /> : null}
      <Button label={copy.resetTitle} onPress={() => router.push('/reset')} tone="quiet" />
    </Page>
  );
}
