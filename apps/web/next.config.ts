import type { NextConfig } from 'next';

const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID;

const nextConfig: NextConfig = {
  transpilePackages: ['@wasli/shared', '@wasli/validation'],
  ...(googleClientId ? { env: { NEXT_PUBLIC_GOOGLE_CLIENT_ID: googleClientId } } : {}),
};

export default nextConfig;
