import { type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { PickupStatus } from '@wasli/shared';
import { useCopy, useDirection } from './i18n';
import { colors } from './theme';
import type { ApiError } from './lib/api';

export function Screen({ children }: { children: ReactNode }) {
  const { screen } = useDirection();
  return <View style={[styles.screen, screen]}>{children}</View>;
}

export function Page({ children }: { children: ReactNode }) {
  const { screen } = useDirection();
  return (
    <SafeAreaView style={[styles.screen, screen]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={[styles.page, screen]} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Eyebrow({ children }: { children: string }) {
  const { text } = useDirection();
  return <Text style={[styles.eyebrow, text]}>{children}</Text>;
}

export function Title({ children }: { children: string }) {
  const { text } = useDirection();
  return <Text style={[styles.title, text]}>{children}</Text>;
}

export function Body({ children }: { children: string }) {
  const { text } = useDirection();
  return <Text style={[styles.body, text]}>{children}</Text>;
}

export function Card({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function Field({ style, ...props }: TextInputProps) {
  const { text } = useDirection();
  return <TextInput placeholderTextColor={colors.muted} style={[styles.input, text, style]} {...props} />;
}

export function Button({
  label,
  onPress,
  disabled,
  tone = 'primary',
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  tone?: 'primary' | 'quiet' | 'danger';
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        tone === 'quiet' && styles.quiet,
        tone === 'danger' && styles.danger,
        (pressed || disabled) && styles.pressed,
      ]}
    >
      <Text
        style={[
          styles.buttonLabel,
          tone === 'primary' && styles.primaryLabel,
          tone === 'quiet' && styles.quietLabel,
          tone === 'danger' && styles.dangerLabel,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function StatusPill({ status }: { status: PickupStatus }) {
  const copy = useCopy();
  const tone = statusTone(status);
  return (
    <View style={[styles.pill, tone.box]}>
      <Text style={[styles.pillLabel, tone.label]}>{copy.statuses[status]}</Text>
    </View>
  );
}

export function Skeleton({ height = 14, width = '100%' }: { height?: number; width?: number | `${number}%` }) {
  return <View style={[styles.skeleton, { height, width }]} />;
}

export function SkeletonCard() {
  return (
    <Card>
      <Skeleton width="42%" />
      <Skeleton height={22} width="72%" />
      <Skeleton width="56%" />
    </Card>
  );
}

export function LoadingBlock() {
  const copy = useCopy();
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={copy.loading} style={styles.stack}>
      <SkeletonCard />
      <SkeletonCard />
    </View>
  );
}

export function Failure({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const copy = useCopy();
  const { text } = useDirection();
  const code = (error as ApiError | undefined)?.failure?.code;
  const message = code && code in copy.errors ? copy.errors[code as keyof typeof copy.errors] : copy.errors.UNKNOWN;
  return (
    <Card>
      <Text style={[styles.error, text]}>{message}</Text>
      <Button label={copy.retry} onPress={onRetry} />
    </Card>
  );
}

function statusTone(status: PickupStatus): { box: object; label: object } {
  if (status === 'READY') {
    return { box: { backgroundColor: colors.lime }, label: { color: colors.navy } };
  }
  if (status === 'PREPARING' || status === 'NOTIFIED') {
    return { box: { backgroundColor: colors.accent }, label: { color: colors.card } };
  }
  if (status === 'HANDED_OVER') {
    return { box: { backgroundColor: colors.navy }, label: { color: colors.card } };
  }
  if (status === 'CANCELLED' || status === 'REJECTED' || status === 'EXPIRED') {
    return { box: { backgroundColor: '#fde8eb' }, label: { color: colors.clay } };
  }
  return { box: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line }, label: { color: colors.accent } };
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  page: { flexGrow: 1, backgroundColor: colors.background, paddingHorizontal: 24, paddingTop: 16, paddingBottom: 40, gap: 16 },
  eyebrow: { color: colors.accent, fontWeight: '700', letterSpacing: 1 },
  title: { fontSize: 32, fontWeight: '600', letterSpacing: -0.6, color: colors.ink },
  body: { fontSize: 16, lineHeight: 24, color: colors.ink },
  card: { backgroundColor: colors.card, borderRadius: 20, borderWidth: 1, borderColor: colors.line, padding: 18, gap: 12 },
  input: {
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    paddingHorizontal: 16,
    fontSize: 16,
    color: colors.ink,
  },
  button: { minHeight: 52, borderRadius: 14, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  quiet: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  danger: { backgroundColor: colors.clay },
  pressed: { opacity: 0.7 },
  buttonLabel: { fontSize: 16, fontWeight: '700' },
  primaryLabel: { color: colors.navy },
  quietLabel: { color: colors.navy },
  dangerLabel: { color: colors.card },
  pill: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  pillLabel: { fontSize: 13, fontWeight: '700' },
  skeleton: { borderRadius: 10, backgroundColor: colors.lavender },
  stack: { gap: 16 },
  error: { color: colors.clay, fontSize: 16, lineHeight: 24 },
});
