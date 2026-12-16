#!/usr/bin/env node

import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const template = join(root, 'templates', 'ruxt-agent');
const require = createRequire(import.meta.url);
const { loadWorkflow, publicWorkflow } = require('../lib/agent-workflows');
const requiredFiles = [
  'manifest.json', 'agent.md', 'AGENTS.md', 'CLAUDE.md', 'workflow.rwxb',
  'scripts/run-task.mjs', 'scripts/attach-context.mjs', 'scripts/README.md',
  'workspace/README.md', 'workspace/starter-project/README.md',
  'data/schema.sql', 'data/README.md', 'skills/README.md',
  'ui/index.html', 'ui/windows/developer-tool.html'
];
const failures = [];
const checks = [];
const pass = (message) => checks.push(`PASS ${message}`);
const fail = (message) => failures.push(`FAIL ${message}`);

for (const file of requiredFiles) {
  const full = join(template, file);
  if (!existsSync(full) || !statSync(full).isFile()) fail(`missing template file: ${file}`);
  else pass(`template file: ${file}`);
}

try {
  const manifest = JSON.parse(readFileSync(join(template, 'manifest.json'), 'utf8'));
  if (manifest.format !== 'ruxt-agent-package/v1') fail('manifest format');
  if (manifest.runtime?.workflow !== 'workflow.rwxb') fail('manifest workflow entry');
  else if (manifest.project?.sourceDirectory !== 'workspace/starter-project') fail('manifest project source entry');
  else if (manifest.ui?.windows?.[0]?.dataHandoff !== true) fail('manifest tool window entry');
  else pass('manifest contract');
} catch (error) {
  fail(`manifest JSON: ${error.message}`);
}

try {
  const workflow = loadWorkflow(join(root, 'templates'), 'ruxt-agent');
  const publicSpec = publicWorkflow(workflow);
  if (publicSpec.format !== 'ruxt-workflow-bundle/v1') fail('workflow bundle format');
  if (publicSpec.actions.length !== 8) fail('workflow action count');
  else pass(`workflow bundle: ${publicSpec.actions.length} actions`);
  if (publicSpec.project?.sourceDirectory !== 'workspace/starter-project') fail('project source contract');
  else if (!publicSpec.ui?.windows?.some((item) => item.id === 'developer-tool' && item.dataHandoff)) fail('tool window contract');
  else if (publicSpec.memory?.feedback?.afterAction !== 'verify') fail('feedback memory contract');
  else pass('project, tool window, and feedback contracts');
  const resources = publicSpec.resources || {};
  if (!resources.scripts?.some((item) => item.id === 'run-task')) fail('workflow script resource');
  else if (!resources.scripts?.some((item) => item.id === 'attach-context')) fail('context handoff script resource');
  else if ((resources.databases || []).length) fail('starter workflow should not require a database');
  else pass('workflow resources');
} catch (error) {
  fail(`workflow bundle: ${error.message}`);
}

try {
  const agentUi = readFileSync(join(template, 'ui', 'agent-ui.js'), 'utf8');
  const shell = readFileSync(join(template, 'ui', 'shell.js'), 'utf8');
  const toolWindow = readFileSync(join(template, 'ui', 'windows', 'developer-tool.html'), 'utf8');
  const starter = readFileSync(join(template, 'scripts', 'run-task.mjs'), 'utf8');
  if (!agentUi.includes('/workflow') || !agentUi.includes('workflow.rwxb')) fail('UI workflow loading');
  else if (/Describe your project|Open developer tool/.test(agentUi)) fail('hard-coded starter actions remain');
  else if (shell.includes('taskTokens += 19') || shell.includes('setInterval(() =>')) fail('synthetic token timer remains');
  else if (!shell.includes('executionTokenEstimate') && !shell.includes('usage')) fail('UI does not consume task usage');
  else if (/\},\s*['"]\*['"]/.test(toolWindow)) fail('wildcard tool message origin');
  else if (!toolWindow.includes('location.origin')) fail('tool message origin is not explicit');
  else if (!starter.includes("status: 'not_implemented'") || !starter.includes('process.exit(3)') || starter.includes('ok: true')) fail('starter script does not fail closed');
  else pass('workflow UI, task usage, messaging, and fail-closed starter checks');
} catch (error) {
  fail(`template runtime checks: ${error.message}`);
}

console.log([...checks, ...failures].join('\n'));
if (failures.length) {
  console.error(`Agent template validation failed (${failures.length} issue${failures.length === 1 ? '' : 's'}).`);
  process.exit(1);
}
console.log(`Agent template validation passed (${checks.length} checks).`);
