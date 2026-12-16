process.env.INVITATION_DELIVERY_KEY = Buffer.alloc(32, 11).toString('base64');
process.env.TURNSTILE_SECRET_KEY = 'turnstile-integration-test';
process.env.TURNSTILE_ALLOWED_HOSTNAMES = 'localhost';
process.env.REGISTRATION_TIMING_FLOOR_MS = '0';

const realFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (url === 'https://challenges.cloudflare.com/turnstile/v0/siteverify') {
    const raw = typeof init?.body === 'string'
      ? init.body
      : init?.body instanceof URLSearchParams
        ? init.body.toString()
        : '';
    const token = new URLSearchParams(raw).get('response');
    if (token === 'test-outage') return new Response('unavailable', { status: 503 });
    const action = token === 'test-mobile'
      ? 'mobile_login'
      : token === 'test-register'
        ? 'register'
        : token === 'test-pass' || token === 'test-wrong-host' || token === 'test-stale'
          ? 'login'
          : '';
    const hostname = token === 'test-wrong-host' ? 'evil.example' : 'localhost';
    const challengeTs = token === 'test-stale'
      ? new Date(Date.now() - 10 * 60 * 1000).toISOString()
      : new Date().toISOString();
    return new Response(JSON.stringify({
      success: action.length > 0,
      ...(action
        ? { action, hostname, challenge_ts: challengeTs }
        : { 'error-codes': token === 'test-replay' ? ['timeout-or-duplicate'] : ['invalid-input-response'] }),
    }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }
  return realFetch(input, init);
};
