import { loadMobileEnv } from '@wasli/config';
import type { ConfigContext, ExpoConfig } from 'expo/config';

export default function appConfig({ config }: ConfigContext): ExpoConfig {
  loadMobileEnv(process.env);
  return {
    ...config,
    name: config.name ?? 'Wasli',
    slug: config.slug ?? 'wasli',
  };
}
