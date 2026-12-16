'use strict';
// Only this computer's own pages may talk to RuXt's local services (the dashboard and the keeper).
// A web page that points its own name at 127.0.0.1 (DNS rebinding) is refused by the Host check;
// a page from another site is refused by the Origin check.
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

// The origins of the local services on these ports.
const originsFor = (...ports) => new Set(ports.flatMap((port) => LOOPBACK.map((host) => `http://${host}:${port}`)));

// Returns '' when the request is allowed, otherwise a short reason.
function refusal(req, allowedOrigins = new Set()) {
  const host = String(req.headers.host || '').toLowerCase();
  if (!LOCAL_HOST.test(host)) return 'Use http://localhost to reach RuXt.';
  const origin = String(req.headers.origin || '').toLowerCase();
  if (origin) return origin === `http://${host}` || allowedOrigins.has(origin) ? '' : 'This web page may not use RuXt.';
  // No Origin: a program, a same-page request, or e.g. an <img> on another site. Only links may cross sites.
  const crossSite = req.headers['sec-fetch-site'] === 'cross-site';
  if (crossSite && !(req.method === 'GET' && req.headers['sec-fetch-mode'] === 'navigate')) return 'This web page may not use RuXt.';
  return '';
}

const isLoopbackAddress = (address) => ['localhost', '127.0.0.1', '::1'].includes(String(address).toLowerCase());

module.exports = { refusal, originsFor, isLoopbackAddress };
