import { loadMobileEnv } from '@wasli/config';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { LocaleProvider, useLocale } from '../i18n';
import { SessionProvider, useSession } from '../session/session';
import { colors } from '../theme';

loadMobileEnv(process.env);

function AccountLocale() {
  const { user } = useSession();
  const { adoptAccountLocale } = useLocale();
  useEffect(() => {
    if (user) {
      adoptAccountLocale(user.locale);
    }
  }, [user, adoptAccountLocale]);
  return null;
}

export default function RootLayout() {
  return (
    <LocaleProvider>
      <SessionProvider>
        <AccountLocale />
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
      </SessionProvider>
    </LocaleProvider>
  );
}
