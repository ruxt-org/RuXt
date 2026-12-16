#!/usr/bin/env node

// Validate the small selection envelope returned by a developer tool window.
// The envelope is context for the current chat, not long-term UAM memory.

let raw = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) raw += chunk;

let input;
try {
  input = JSON.parse(raw);
} catch {
  console.error('Expected a JSON tool selection on stdin.');
  process.exit(2);
}

const required = ['projectId', 'toolId', 'selectionId', 'selectedData'];
const missing = required.filter((key) => input[key] === undefined || input[key] === null || input[key] === '');
if (missing.length) {
  console.error(`Missing tool selection fields: ${missing.join(', ')}`);
  process.exit(2);
}

const selectedData = typeof input.selectedData === 'object' ? input.selectedData : { value: input.selectedData };
const output = {
  format: 'ruxt-tool-selection/v1',
  projectId: String(input.projectId),
  toolId: String(input.toolId),
  selectionId: String(input.selectionId),
  selectedData,
  verifiedAt: Number.isFinite(Number(input.verifiedAt)) ? Number(input.verifiedAt) : Date.now()
};

console.log(JSON.stringify(output));
