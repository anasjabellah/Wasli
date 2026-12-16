const siteKeyPattern = /^[A-Za-z0-9_-]{8,200}$/;

export function acceptedBaseUrl(value: string | undefined): string | null {
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  const pathless = url.pathname === '/' || url.pathname === '';
  if (url.username || url.password || url.search || url.hash || !pathless) return null;
  if (url.protocol === 'https:') return url.origin;
  if (url.protocol === 'http:' && local) return url.origin;
  return null;
}

export function challengeHtml(siteKey: string): string {
  if (!siteKeyPattern.test(siteKey)) throw new Error('SITE_KEY');
  const key = JSON.stringify(siteKey);
  const action = JSON.stringify('mobile_login');
  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1" />
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"></script>
</head>
<body>
<div id="c"></div>
<script>
turnstile.ready(function () {
  turnstile.render('#c', {
    sitekey: ${key},
    action: ${action},
    callback: function (token) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'token', token: token }));
    },
    'expired-callback': function () {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'expired' }));
    },
    'error-callback': function () {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error' }));
    }
  });
});
</script>
</body>
</html>`;
}

export type ChallengeMessage =
  | { type: 'token'; token: string }
  | { type: 'expired' }
  | { type: 'error' }
  | { type: 'ignore' };

export function parseChallengeMessage(raw: string): ChallengeMessage {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { type: 'ignore' };
  }
  if (!parsed || typeof parsed !== 'object') return { type: 'ignore' };
  const record = parsed as Record<string, unknown>;
  if (record.captchaPassed === true) return { type: 'ignore' };
  if (record.type === 'expired') return { type: 'expired' };
  if (record.type === 'error') return { type: 'error' };
  if (
    record.type === 'token'
    && typeof record.token === 'string'
    && record.token.length >= 10
    && record.token.length <= 2048
    && !/[\s\r\n]/.test(record.token)
  ) {
    return { type: 'token', token: record.token };
  }
  return { type: 'ignore' };
}

export function loginMayProceed(token: string): boolean {
  return token.length >= 10 && token.length <= 2048 && !/[\s\r\n]/.test(token);
}

export function acceptedChallengeToken(message: ChallengeMessage): string {
  return message.type === 'token' ? message.token : '';
}

export function allowedChallengeRequest(url: string, baseUrl: string): boolean {
  if (url === 'about:blank') return true;
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return false;
  }
  if (target.origin === baseUrl) return true;
  return target.protocol === 'https:' && target.hostname === 'challenges.cloudflare.com';
}
