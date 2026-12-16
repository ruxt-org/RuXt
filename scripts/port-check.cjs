#!/usr/bin/env node
'use strict';
// Who has the dashboard port? "Something answered" is not enough: it must be RuXt's own page.
// node scripts/port-check.cjs [port]   exit 0 = RuXt is running, 1 = port free, 2 = another app has it.
const http = require('http');

const MARK = /<meta name="application-name" content="RuXt"/i;

function look(host, port) {
  return new Promise((resolve) => {
    const req = http.get({ host, port, path: '/', timeout: 8000 }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { if (text.length < 200000) text += chunk; });
      res.on('end', () => resolve(res.statusCode < 400 && MARK.test(text) ? 'ruxt' : 'other'));
      res.on('error', () => resolve('other'));
    });
    req.on('timeout', () => { req.destroy(); resolve('other'); });
    // Nobody listening (or no IPv6 on this computer) means free; any other failure means something is there.
    req.on('error', (error) => resolve(['ECONNREFUSED', 'EADDRNOTAVAIL', 'EAFNOSUPPORT', 'ENETUNREACH'].includes(error.code) ? 'free' : 'other'));
  });
}

const portState = (port) => look('127.0.0.1', port);
const busyMessage = (port) => `Another app is using port ${port}, so RuXt cannot start. Close that app (or change its port) and start RuXt again.`;
// RuXt listens on 127.0.0.1. Another app on the IPv6 form of "localhost" can still take over that name in a browser.
const localhostWarning = async (port) => ((await look('::1', port)) === 'other'
  ? `Note: another app also uses port ${port}, so http://localhost:${port} may show it. Open http://127.0.0.1:${port} for RuXt.`
  : '');

module.exports = { portState, busyMessage, localhostWarning };

if (require.main === module) {
  const port = Number(process.argv[2] || process.env.RUXT_PORT || 1234);
  (async () => {
    const state = await portState(port);
    if (state === 'other') console.error(busyMessage(port));
    const warning = state === 'other' ? '' : await localhostWarning(port);
    if (warning) console.log(warning);
    process.exitCode = { ruxt: 0, free: 1, other: 2 }[state];
  })();
}
