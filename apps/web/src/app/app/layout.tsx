import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { AppFrame } from '@/components/app/frame';
import { localeStorageKey, parseDashLocale } from '@/components/app/locale-preference';

export default async function OperationsLayout({ children }: { children: ReactNode }) {
  const jar = await cookies();
  const preference = parseDashLocale(jar.get(localeStorageKey)?.value);
  return <AppFrame preference={preference}>{children}</AppFrame>;
}
