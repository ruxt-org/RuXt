#!/usr/bin/env node

// Deliberately fail closed until the Builder supplies the specialist implementation.
// A scaffold must never look like successful agent work.

let raw = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) raw += chunk;

let input = {};
if (raw.trim()) {
  try {
    input = JSON.parse(raw);
  } catch {
    console.error('Expected JSON on stdin.');
    process.exit(2);
  }
}

const request = String(input.request || '').trim();
if (!request) {
  console.error('Missing request.');
  process.exit(2);
}

console.error(JSON.stringify({
  ok: false,
  status: 'not_implemented',
  message: 'This starter script has no specialist implementation. Replace it before packaging the agent.',
  request
}));
process.exit(3);
