import { loadWebEnv, publicWebEnv } from '@wasli/config';
import type { NextConfig } from 'next';

loadWebEnv(process.env);
const published = publicWebEnv(process.env);

const nextConfig: NextConfig = {
  transpilePackages: ['@wasli/shared', '@wasli/validation'],
  ...(Object.keys(published).length > 0 ? { env: published } : {}),
};

export default nextConfig;
