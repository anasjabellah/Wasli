import type { ParentPickup } from '@wasli/shared';
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { formatStamp } from '../../format';
import { useCopy, useDirection, useLocale } from '../../i18n';
import { parentApi } from '../../lib/api';
import { ACTIVE, STAGES, TERMINAL } from '../../pickup-status';
import { useSession } from '../../session/session';
import { colors } from '../../theme';
import { Body, Button, Card, Failure, LoadingBlock, Page, Title } from '../../ui';

export default function PickupScreen() {
  const copy = useCopy();
  const { locale } = useLocale();
  const { text } = useDirection();
  const router = useRouter();
  const { status } = useSession();
  const params = useLocalSearchParams<{ id: string }>();
  const requestId = params.id;
  const [request, setRequest] = useState<ParentPickup | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const pending = useRef(false);
  const hasRequest = useRef(false);

  const load = useCallback(async () => {
    if (!requestId || pending.current) {
      return;
    }
    pending.current = true;
    try {
      const result = await parentApi.pickup(requestId);
      hasRequest.current = true;
      setRequest(result.request);
      setError(null);
    } catch (caught) {
      if (!hasRequest.current) {
        setError(caught);
      }
    } finally {
      pending.current = false;
      setLoading(false);
    }
  }, [requestId]);

  useFocusEffect(
    useCallback(() => {
      if (status !== 'ready') {
        return undefined;
      }
      void load();
    }, [load, status]),
  );

  useEffect(() => {
    if (!request || !ACTIVE.includes(request.status)) {
      return undefined;
    }
    const timer = setInterval(() => {
      void load();
    }, 5_000);
    return () => clearInterval(timer);
  }, [load, request?.status]);

  async function cancel(): Promise<void> {
    if (!request) {
      return;
    }
    setCancelling(true);
    setError(null);
    try {
      const result = await parentApi.cancelPickup(request.id);
      setRequest(result.request);
      setConfirmCancel(false);
    } catch (caught) {
      setError(caught);
    } finally {
      setCancelling(false);
    }
  }

  if (status === 'anonymous') {
    return <Redirect href="/login" />;
  }

  const stageIndex = request ? STAGES.indexOf(request.status as (typeof STAGES)[number]) : -1;
  const terminal = request ? TERMINAL.includes(request.status) && stageIndex < 0 : false;

  return (
    <Page>
      <Button label={copy.back} onPress={() => router.back()} tone="quiet" />
      {loading && !request ? <LoadingBlock /> : null}
      {error && !request ? <Failure error={error} onRetry={() => void load()} /> : null}
      {request ? (
        <>
          <Title>{request.studentName}</Title>
          <Body>{request.className ?? copy.noClass}</Body>
          <Body>{request.centerName}</Body>
          {terminal ? (
            <Card>
              <Body>{copy.statuses[request.status]}</Body>
              {request.cancelledReason ? <Body>{request.cancelledReason}</Body> : null}
              {request.rejectedReason ? <Body>{request.rejectedReason}</Body> : null}
            </Card>
          ) : (
            <Card>
              {STAGES.map((stage, index) => {
                const reached = stageIndex >= index;
                return (
                  <View key={stage} style={{ minHeight: 48, justifyContent: 'center' }}>
                    <Text style={[text, { color: reached ? colors.accent : colors.muted, fontSize: 16, fontWeight: reached ? '700' : '400' }]}>
                      {copy.statuses[stage]}
                    </Text>
                  </View>
                );
              })}
            </Card>
          )}
          <Card>
            <Moment label={copy.requestedAt} value={request.requestedAt} />
            <Moment label={copy.eligibleAt} value={request.eligibleAt} />
            <Moment label={copy.readyAt} value={request.readyAt} />
            <Moment label={copy.handedOverAt} value={request.handedOverAt} />
            <Moment label={copy.expiresAt} value={request.status === 'HANDED_OVER' ? null : request.expiresAt} />
          </Card>
          {request.status === 'READY' ? (
            <Card>
              <Text style={[text, { fontSize: 18, fontWeight: '700', color: colors.ink }]}>{copy.pinTitle}</Text>
              {request.pin ? (
                <>
                  <Text
                    accessibilityLabel={copy.pinTitle}
                    style={{ fontSize: 36, letterSpacing: 8, fontWeight: '700', color: colors.ink, writingDirection: 'ltr', textAlign: 'center' }}
                  >
                    {request.pin}
                  </Text>
                  <Body>{copy.pinHint}</Body>
                  {request.pinExpiresAt ? <Body>{`${copy.expiresAt} ${formatStamp(request.pinExpiresAt, locale)}`}</Body> : null}
                </>
              ) : (
                <Body>{copy.pinHidden}</Body>
              )}
            </Card>
          ) : null}
          {request.status === 'HANDED_OVER' ? (
            <Card>
              <Text style={[text, { fontSize: 18, fontWeight: '700', color: colors.ink }]}>{copy.handedOverTitle}</Text>
              <Body>{copy.handedOverBody}</Body>
            </Card>
          ) : null}
          {error ? <Failure error={error} onRetry={() => void cancel()} /> : null}
          {request.canCancel ? (
            <Button
              label={cancelling ? copy.cancelling : confirmCancel ? copy.confirmCancel : copy.cancel}
              onPress={() => {
                if (!confirmCancel) {
                  setConfirmCancel(true);
                  return;
                }
                void cancel();
              }}
              disabled={cancelling}
              tone="danger"
            />
          ) : null}
        </>
      ) : null}
    </Page>
  );
}

function Moment({ label, value }: { label: string; value: string | null }) {
  const { locale } = useLocale();
  if (!value) {
    return null;
  }
  return <Body>{`${label} ${formatStamp(value, locale)}`}</Body>;
}
