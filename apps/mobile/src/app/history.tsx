import type { ParentPickup } from '@wasli/shared';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { formatStamp } from '../format';
import { useCopy, useDirection, useLocale } from '../i18n';
import { parentApi } from '../lib/api';
import { TERMINAL } from '../pickup-status';
import { useSession } from '../session/session';
import { colors } from '../theme';
import { Body, Button, Card, Failure, LoadingBlock, Page, StatusPill, Title } from '../ui';

export default function HistoryScreen() {
  const copy = useCopy();
  const { locale } = useLocale();
  const { text } = useDirection();
  const router = useRouter();
  const { status } = useSession();
  const [requests, setRequests] = useState<ParentPickup[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await parentApi.pickups();
      setRequests(result.requests.filter((request) => TERMINAL.includes(request.status)));
    } catch (caught) {
      setError(caught);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (status !== 'ready') {
        return undefined;
      }
      void load();
    }, [load, status]),
  );

  if (status === 'anonymous') {
    return <Redirect href="/login" />;
  }

  return (
    <Page>
      <Button label={copy.back} onPress={() => router.back()} tone="quiet" />
      <Title>{copy.history}</Title>
      {loading && !requests ? <LoadingBlock /> : null}
      {error && !requests ? <Failure error={error} onRetry={() => void load()} /> : null}
      {requests && requests.length === 0 ? (
        <Card>
          <Body>{copy.noHistory}</Body>
        </Card>
      ) : null}
      {requests?.map((request) => (
        <Pressable key={request.id} accessibilityRole="button" onPress={() => router.push(`/pickups/${request.id}`)} style={{ minHeight: 48 }}>
          <Card>
            <Text style={[text, { fontSize: 18, fontWeight: '700', color: colors.ink }]}>{request.studentName}</Text>
            <Body>{request.className ?? copy.noClass}</Body>
            <StatusPill status={request.status} />
            <Body>{formatStamp(request.handedOverAt ?? request.requestedAt, locale)}</Body>
          </Card>
        </Pressable>
      ))}
    </Page>
  );
}
