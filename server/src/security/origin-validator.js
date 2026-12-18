'use strict';

function isPrivateIpv4(hostname) {
  const octets = hostname.split('.').map(Number);
  if (octets.length !== 4 || octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [first, second] = octets;
  return first === 10 || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168) || (first === 169 && second === 254);
}

function isAllowedOrigin(origin, allowed = []) {
  if (!origin) return true;
  if (origin === 'file://' || origin === 'file:') return true;
  if (allowed.includes(origin)) return true;

  try {
    const url = new URL(origin);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return false;
    const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (['localhost', '127.0.0.1', '::1'].includes(hostname)) return true;
    if (isPrivateIpv4(hostname)) return true;
    // IPv6 local addresses (unique-local fc00::/7 and link-local fe80::/10).
    return /^f[cd][0-9a-f:]*$/i.test(hostname) || /^fe[89ab][0-9a-f:]*$/i.test(hostname);
  } catch {
    return false;
  }
}

module.exports = { isAllowedOrigin, isPrivateIpv4 };
