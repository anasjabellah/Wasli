import path from 'node:path';
import dotenv from 'dotenv';
import { defineConfig, type Plugin } from 'vitest/config';

dotenv.config({ override: true });
// Integration tests read the queued invitation from its encrypted delivery job. The key is process-only.
process.env.INVITATION_DELIVERY_KEY = Buffer.alloc(32, 11).toString('base64');
process.env.TURNSTILE_SECRET_KEY = 'turnstile-integration-test';

function keepCompiledApi(): Plugin {
  const dist = path.resolve(import.meta.dirname, 'dist').replaceAll('\\', '/').toLowerCase();
  return {
    name: 'keep-compiled-api',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!importer || !source.startsWith('.')) {
        return null;
      }
      const importerPath = importer.split('?')[0]?.replaceAll('\\', '/').toLowerCase() ?? '';
      if (!importerPath.startsWith(dist)) {
        return null;
      }
      return path.resolve(path.dirname(importer.split('?')[0] ?? importer), source);
    },
  };
}

export default defineConfig({
  plugins: [keepCompiledApi()],
  test: {
    include: ['src/**/*.integration.test.ts'],
    setupFiles: ['./vitest.integration.setup.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
