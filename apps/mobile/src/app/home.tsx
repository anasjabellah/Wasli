import type { ParentChild, ParentPickup } from '@wasli/shared';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCopy, useDirection, useLocale } from '../i18n';
import { parentApi } from '../lib/api';
import { ACTIVE } from '../pickup-status';
import { useSession } from '../session/session';
import { colors } from '../theme';
import { Body, Button, Card, Eyebrow, Failure, LoadingBlock, Page, StatusPill, Title } from '../ui';

export default function HomeScreen() {
  const copy = useCopy();
  const { text, row } = useDirection();
  const { toggle } = useLocale();
  const router = useRouter();
  const { status, user, logout } = useSession();
  const [children, setChildren] = useState<ParentChild[] | null>(null);
  const [requests, setRequests] = useState<ParentPickup[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const pending = useRef(false);
  const loaded = useRef(false);
  const hasActive = useRef(false);

  const load = useCallback(async (initial: boolean) => {
    if (pending.current) {
      return;
    }
    pending.current = true;
    if (initial) {
      setLoading(true);
      setError(null);
    }
    try {
      const [childResult, pickupResult] = await Promise.all([parentApi.children(), parentApi.pickups()]);
      const active = pickupResult.requests.filter((request) => ACTIVE.includes(request.status));
      setChildren(childResult.children);
      setRequests(active);
      hasActive.current = active.length > 0 || childResult.children.some((child) => child.activePickup !== null);
      loaded.current = true;
      setError(null);
    } catch (caught) {
      if (!loaded.current) {
        setError(caught);
      }
    } finally {
      pending.current = false;
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (status !== 'ready') {
        return undefined;
      }
      void load(!loaded.current);
      const timer = setInterval(() => {
        if (hasActive.current) {
          void load(false);
        }
      }, 5_000);
      return () => clearInterval(timer);
    }, [load, status]),
  );

  if (status === 'anonymous') {
    return <Redirect href="/login" />;
  }

  const active = requests ?? [];

  return (
    <Page>
      <View style={[row, { justifyContent: 'space-between', alignItems: 'center' }]}>
        <Eyebrow>{copy.product}</Eyebrow>
        <Button label={copy.language} onPress={toggle} tone="quiet" />
      </View>
      <Title>{user ? `${copy.welcome} ${user.firstName}` : copy.welcome}</Title>
      <View style={[row, { gap: 12, flexWrap: 'wrap' }]}>
        <Button label={copy.notifications} onPress={() => router.push('/notifications')} tone="quiet" />
        <Button label={copy.history} onPress={() => router.push('/history')} tone="quiet" />
        <Button label={copy.parentAccount} onPress={() => router.push('/profile')} tone="quiet" />
      </View>
      {loading && !children ? <LoadingBlock /> : null}
      {error && !children ? <Failure error={error} onRetry={() => void load(true)} /> : null}
      <Text style={[text, { fontSize: 22, fontWeight: '700', color: colors.ink }]}>{copy.children}</Text>
      {children && children.length === 0 ? (
        <Card>
          <Body>{copy.noChildren}</Body>
        </Card>
      ) : null}
      {children?.map((child) => (
        <Pressable key={child.id} accessibilityRole="button" onPress={() => router.push(`/students/${child.id}`)} style={styles.hit}>
          <Card>
            <Text style={[text, { fontSize: 20, fontWeight: '700', color: colors.ink }]}>
              {child.firstName} {child.lastName}
            </Text>
            <Body>{child.className ?? copy.noClass}</Body>
            <Body>{child.center.name}</Body>
            {child.activePickup ? <StatusPill status={child.activePickup.status} /> : null}
          </Card>
        </Pressable>
      ))}
      <Text style={[text, { fontSize: 22, fontWeight: '700', color: colors.ink }]}>{copy.activeRequests}</Text>
      {requests && active.length === 0 ? (
        <Card>
          <Body>{copy.noActiveRequests}</Body>
        </Card>
      ) : null}
      {active.map((request) => (
        <Pressable key={request.id} accessibilityRole="button" onPress={() => router.push(`/pickups/${request.id}`)} style={styles.hit}>
          <Card>
            <Text style={[text, { fontSize: 18, fontWeight: '700', color: colors.ink }]}>{request.studentName}</Text>
            <Body>{request.className ?? copy.noClass}</Body>
            <StatusPill status={request.status} />
          </Card>
        </Pressable>
      ))}
      <Button label={copy.logout} onPress={() => void logout()} tone="quiet" />
    </Page>
  );
}

const styles = {
  hit: { minHeight: 48 },
};
