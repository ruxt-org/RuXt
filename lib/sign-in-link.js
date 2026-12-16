'use strict';
// Runs inside the sign-in window: "<tool login> 2>&1 | node sign-in-link.js <file>".
// Shows everything the tool prints, and saves the sign-in link it shows, so RuXt can offer it as a button.
const fs = require('fs');
const file = process.argv[2];
let seen = '';
function keep(end) {
  const links = [...seen.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').matchAll(end ? /https:\/\/[^\s"'<>]+/g : /https:\/\/[^\s"'<>]+(?=\s)/g)].map((match) => match[0]);
  const link = links.reverse().find((url) => /log-?in|sign-?in|oauth|authorize|\bauth\b|device/i.test(url));
  if (!link || !file) return;
  try { fs.writeFileSync(`${file}.new`, link, { mode: 0o600 }); fs.renameSync(`${file}.new`, file); } catch (_) {}
}
process.stdin.on('data', (chunk) => { process.stdout.write(chunk); seen = (seen + chunk).slice(-16000); keep(false); });
process.stdin.on('end', () => keep(true));
// Ctrl+C is for the sign-in itself; this ends when it ends.
process.on('SIGINT', () => {});
