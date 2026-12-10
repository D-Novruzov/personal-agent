import { describe, expect, it } from 'vitest';
import { isLoopbackRequest } from './admin.controller';

describe('admin endpoints: localhost (inside the agent container) only', () => {
  it('accepts the loopback interface, IPv4 and IPv6', () => {
    for (const ip of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) {
      expect(isLoopbackRequest(ip, {})).toBe(true);
    }
  });

  it('rejects the Docker gateway (published port, Tailscale) and anything else', () => {
    for (const ip of ['172.18.0.1', '100.101.102.103', '10.0.0.4', undefined]) {
      expect(isLoopbackRequest(ip, {})).toBe(false);
    }
  });

  it('rejects a loopback peer that relays for someone else (proxy headers)', () => {
    expect(isLoopbackRequest('127.0.0.1', { 'x-forwarded-for': '100.64.0.2' })).toBe(false);
    expect(isLoopbackRequest('127.0.0.1', { forwarded: 'for=100.64.0.2' })).toBe(false);
  });
});
