export function contentSecurityPolicy(input: {
  nonce: string;
  development: boolean;
  apiOrigin: string;
  https: boolean;
}): string {
  let apiOrigin = '';
  try {
    apiOrigin = new URL(input.apiOrigin).origin;
  } catch {
    apiOrigin = '';
  }
  const script = [`'nonce-${input.nonce}'`, "'strict-dynamic'"];
  if (input.development) script.push("'unsafe-eval'");
  const connect = ["'self'", apiOrigin, 'https://accounts.google.com', 'https://challenges.cloudflare.com'].filter((value, index, all) => value.length > 0 && all.indexOf(value) === index);
  const directives = [
    "default-src 'self'",
    `script-src ${script.join(' ')}`,
    `style-src 'self' 'nonce-${input.nonce}' https://accounts.google.com`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src ${connect.join(' ')}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    'frame-src https://accounts.google.com https://challenges.cloudflare.com',
  ];
  if (input.https) directives.push('upgrade-insecure-requests');
  return directives.join('; ');
}
