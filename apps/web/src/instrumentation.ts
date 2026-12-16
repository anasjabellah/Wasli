export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'edge') return;
  const { loadWebEnv } = await import('@wasli/config');
  loadWebEnv(process.env);
}
