import { describe, expect, it } from 'vitest';
import { clientIp } from './client-ip.js';

function request(socket: string, forwarded?: string) {
  return {
    socket: { remoteAddress: socket },
    header(name: string) {
      return name.toLowerCase() === 'x-forwarded-for' ? forwarded : undefined;
    },
  };
}

describe('client IP', () => {
  it('ignores a client-supplied forwarding header unless proxy hops are trusted', () => {
    expect(clientIp(request('10.0.0.8', '203.0.113.5'), 0)).toBe('10.0.0.8');
    expect(clientIp(request('::ffff:10.0.0.8', '1.2.3.4, 203.0.113.9'), 1)).toBe('203.0.113.9');
    expect(clientIp(request('10.0.0.1', '8.8.8.8, 203.0.113.5, 10.1.1.1'), 2)).toBe('203.0.113.5');
  });

  it('keeps the socket address when the forwarding header is incomplete or malformed', () => {
    expect(clientIp(request('10.0.0.8', '203.0.113.5'), 2)).toBe('10.0.0.8');
    expect(clientIp(request('10.0.0.8', '203.0.113.5\n10.0.0.9'), 1)).toBe('10.0.0.8');
    expect(clientIp(request('10.0.0.8', 'not an address'), 1)).toBe('10.0.0.8');
  });
});
