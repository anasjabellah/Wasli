import type { ParentChild } from '@wasli/shared';
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Text } from 'react-native';
import { formatStamp, relationshipLabel } from '../../format';
import { useCopy, useDirection, useLocale } from '../../i18n';
import { ApiError, parentApi } from '../../lib/api';
import { useSession } from '../../session/session';
import { colors } from '../../theme';
import { Body, Button, Card, Failure, LoadingBlock, Page, StatusPill, Title } from '../../ui';

export default function StudentScreen() {
  const copy = useCopy();
  const { locale } = useLocale();
  const { text } = useDirection();
  const router = useRouter();
  const { status } = useSession();
  const params = useLocalSearchParams<{ id: string }>();
  const studentId = params.id;
  const [child, setChild] = useState<ParentChild | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<'sent' | 'duplicate' | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const loaded = useRef(false);

  const load = useCallback(async () => {
    if (!studentId) {
      return;
    }
    if (!loaded.current) {
      setLoading(true);
    }
    setError(null);
    try {
      const result = await parentApi.child(studentId);
      setChild(result.child);
      loaded.current = true;
    } catch (caught) {
      if (!loaded.current) {
        setError(caught);
      }
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useFocusEffect(
    useCallback(() => {
      if (status !== 'ready') {
        return undefined;
      }
      void load();
    }, [load, status]),
  );

  async function arrive(): Promise<void> {
    if (!child || child.activePickup) {
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const result = await parentApi.createPickup(child.id);
      setNotice('sent');
      setRequestId(result.request.id);
      setChild({
        ...child,
        activePickup: {
          id: result.request.id,
          status: result.request.status,
          requestedAt: result.request.requestedAt,
          expiresAt: result.request.expiresAt,
        },
      });
    } catch (caught) {
      const failure = caught instanceof ApiError ? caught.failure : null;
      if (failure?.code === 'DUPLICATE_PICKUP' && failure.requestId) {
        setNotice('duplicate');
        setRequestId(failure.requestId);
      } else {
        setError(caught);
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (status === 'anonymous') {
    return <Redirect href="/login" />;
  }

  const tracked = requestId ?? child?.activePickup?.id ?? null;

  return (
    <Page>
      <Button label={copy.back} onPress={() => router.back()} tone="quiet" />
      {loading && !child ? <LoadingBlock /> : null}
      {error && !child ? <Failure error={error} onRetry={() => void load()} /> : null}
      {error && child ? <Failure error={error} onRetry={() => void arrive()} /> : null}
      {child ? (
        <>
          <Title>{`${child.firstName} ${child.lastName}`}</Title>
          <Card>
            <Text style={[text, { color: colors.muted }]}>{copy.relationship}</Text>
            <Body>{relationshipLabel(child.relationship, copy.relationships)}</Body>
            <Text style={[text, { color: colors.muted }]}>{copy.classLabel}</Text>
            <Body>{child.className ?? copy.noClass}</Body>
            <Text style={[text, { color: colors.muted }]}>{copy.centerLabel}</Text>
            <Body>{child.center.name}</Body>
            {child.center.addressLine ? <Body>{child.center.addressLine}</Body> : null}
            {child.center.city ? <Body>{child.center.city}</Body> : null}
            <Text style={[text, { color: colors.muted }]}>{copy.statusLabel}</Text>
            {child.activePickup ? <StatusPill status={child.activePickup.status} /> : <Body>{copy.noActiveRequests}</Body>}
            {child.activePickup ? <Body>{`${copy.requestedAt} ${formatStamp(child.activePickup.requestedAt, locale)}`}</Body> : null}
          </Card>
          {notice ? (
            <Card>
              <Body>{notice === 'duplicate' ? copy.duplicate : copy.confirmation}</Body>
              {tracked ? <Button label={copy.track} onPress={() => router.push(`/pickups/${tracked}`)} /> : null}
            </Card>
          ) : null}
          {!notice && child.activePickup ? (
            <Button label={copy.track} onPress={() => router.push(`/pickups/${child.activePickup?.id}`)} />
          ) : null}
          {!notice && !child.activePickup ? (
            <Button
              label={submitting ? copy.submitting : copy.arrived}
              onPress={() => void arrive()}
              disabled={submitting}
            />
          ) : null}
        </>
      ) : null}
    </Page>
  );
}
