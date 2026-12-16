const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const id = value => typeof value === 'string' && /^[a-z][a-z0-9_-]{0,79}$/.test(value);
function localFile(root, relative) {
  if (typeof relative !== 'string' || path.isAbsolute(relative)) throw Error('Expected a package-relative file.');
  const target = fs.realpathSync(path.resolve(root, relative));
  if (!target.startsWith(fs.realpathSync(root) + path.sep)) throw Error('File escapes the agent package.');
  return target;
}
function safeResourcePath(value, expectedDirectory) {
  if (typeof value !== 'string' || !value.trim() || path.isAbsolute(value)) throw Error('Resource paths must be package-relative.');
  const normalized = value.replace(/\\/g, '/');
  if (normalized.split('/').includes('..') || (expectedDirectory && !normalized.startsWith(`${expectedDirectory}/`))) {
    throw Error(`Resource paths must stay inside ${expectedDirectory || 'the agent package'}.`);
  }
  return normalized;
}
function readPrompt(root, action) {
  if (action.promptFile) return fs.readFileSync(localFile(root, action.promptFile), 'utf8');
  if (typeof action.prompt === 'string') return action.prompt;
  throw Error('Each workflow action needs promptFile or prompt.');
}
function normalizeBundle(root, spec) {
  if (spec.format !== 'ruxt-workflow-bundle/v1') return spec;
  if (spec.version !== 1 || !Array.isArray(spec.steps) || !spec.steps.length || spec.steps.length > 30) {
    throw Error('Invalid RuXt workflow bundle version or steps.');
  }
  if (spec.project?.sourceDirectory) {
    const sourceDirectory = safeResourcePath(spec.project.sourceDirectory, 'workspace');
    spec.project.sourceDirectory = sourceDirectory;
    localFile(root, sourceDirectory);
  }
  const windowIds = new Set();
  if (spec.ui?.shell) {
    spec.ui.shell = safeResourcePath(spec.ui.shell, 'ui');
    localFile(root, spec.ui.shell);
  }
  for (const window of spec.ui?.windows || []) {
    if (!window || !id(window.id) || windowIds.has(window.id)) throw Error('Invalid or duplicate tool window.');
    if (typeof window.entry !== 'string') throw Error(`Tool window ${window.id} needs an entry file.`);
    window.entry = safeResourcePath(window.entry, 'ui');
    localFile(root, window.entry);
    windowIds.add(window.id);
  }
  const scripts = spec.resources?.scripts || [];
  const databases = spec.resources?.databases || [];
  const scriptIds = new Set();
  const databaseIds = new Set();
  for (const resource of scripts) {
    if (!resource || typeof resource.id !== 'string') throw Error('Each workflow script needs an id.');
    if (scriptIds.has(resource.id)) throw Error(`Duplicate workflow script: ${resource.id}`);
    scriptIds.add(resource.id);
    resource.path = safeResourcePath(resource.path, 'scripts');
    localFile(root, resource.path);
  }
  for (const resource of databases) {
    if (!resource || typeof resource.id !== 'string') throw Error('Each workflow database needs an id.');
    if (databaseIds.has(resource.id)) throw Error(`Duplicate workflow database: ${resource.id}`);
    databaseIds.add(resource.id);
    resource.path = safeResourcePath(resource.path, 'data');
  }
  for (const step of spec.steps) {
    if (step.window && !windowIds.has(step.window)) throw Error(`Unknown tool window: ${step.window}`);
    for (const scriptId of step.resources?.scripts || []) if (!scriptIds.has(scriptId)) throw Error(`Unknown workflow script: ${scriptId}`);
    for (const databaseId of step.resources?.databases || []) if (!databaseIds.has(databaseId)) throw Error(`Unknown workflow database: ${databaseId}`);
  }
  return {
    ...spec,
    actions: spec.steps.map((step) => ({ ...step, prompt: readPrompt(root, step) }))
  };
}
function loadWorkflow(agentsRoot, agent) {
  if (!id(agent)) throw Error('Invalid agent ID.');
  const root = path.join(agentsRoot, agent);
  const bundleFile = path.join(root, 'workflow.rwxb');
  const legacyFile = path.join(root, 'workflow.json');
  const file = fs.existsSync(bundleFile) ? bundleFile : legacyFile;
  if (!fs.existsSync(file)) throw Error('This agent has no workflow.rwxb or workflow.json.');
  const spec = normalizeBundle(root, JSON.parse(fs.readFileSync(localFile(root, path.basename(file)), 'utf8')));
  spec.commonPrompt = spec.commonPromptFile ? fs.readFileSync(localFile(root, spec.commonPromptFile), 'utf8') : String(spec.commonPrompt || '');
  if (spec.version !== 1 || !Array.isArray(spec.actions) || !spec.actions.length || spec.actions.length > 30) throw Error('Invalid workflow version or actions.');
  const ids = new Set();
  for (const action of spec.actions) {
    if (!id(action.id) || ids.has(action.id) || typeof action.label !== 'string' || !action.label.trim()) throw Error('Invalid or duplicate action.');
    ids.add(action.id);
    if (!['initial', 'completed'].includes(action.when)) throw Error('Action must specify initial or completed.');
    action.prompt = readPrompt(root, action);
    if (!action.prompt.trim() || action.prompt.length > 20000) throw Error('Action prompt is empty or too large.');
    if (action.kind && !['task', 'guide'].includes(action.kind)) throw Error('Unknown action kind.');
    if (action.verification && !['file', 'response'].includes(action.verification.type)) throw Error('Unsupported verification type.');
    if (!Array.isArray(action.inputs || [])) throw Error('Inputs must be an array.');
    const fields = new Set();
    for (const field of action.inputs || []) {
      if (!id(field.id) || fields.has(field.id) || !['text', 'textarea', 'secret'].includes(field.type)) throw Error('Invalid input field.');
      fields.add(field.id);
      if (field.type === 'secret' && !/^[A-Z][A-Z0-9_]{0,79}$/.test(field.env || '')) throw Error('Secret fields require an environment variable name.');
    }
  }
  for (const action of spec.actions) for (const next of action.next || []) if (!ids.has(next)) throw Error('Unknown next action.');
  return spec;
}
function publicWorkflow(spec) {
  return {
    version: spec.version,
    format: spec.format || 'ruxt-workflow/v1',
    project: spec.project || {},
    ui: spec.ui || {},
    memory: spec.memory || {},
    resources: spec.resources || {},
    actions: spec.actions.map(({prompt, ...a}) => a)
  };
}
function prepareAction({spec, actionId, inputs = {}, previous, agent, projectId}) {
  const action = spec.actions.find(a => a.id === actionId);
  if (!action) throw Error('Unknown workflow action.');
  if (typeof projectId !== 'string' || !/^[a-zA-Z0-9_-]{1,120}$/.test(projectId)) throw Error('A stable projectId is required.');
  if (previous && (previous.agent !== agent || previous.projectId !== projectId)) throw Error('Previous task belongs to another agent or project.');
  if (action.when === 'completed' && (!previous || previous.status !== 'completed')) throw Error('This action requires a completed task in this project.');
  const previousActionId = previous?.workflowActionId || previous?.prompt?.match(/^Package workflow action: ([a-z][a-z0-9_-]*)\./)?.[1];
  if (previousActionId) {
    const origin = spec.actions.find(a=>a.id===previousActionId);
    if (origin?.next && !origin.next.includes(action.id)) throw Error('This action is not available after the previous step.');
  }
  const values = {}, secrets = {};
  for (const field of action.inputs || []) {
    const value = inputs[field.id] === undefined ? '' : inputs[field.id];
    if (typeof value !== 'string' || value.length > 12000) throw Error('Invalid input value.');
    if (field.required && !value.trim()) throw Error(`Required input: ${field.label || field.id}`);
    if (field.type === 'secret') { if (value) secrets[field.env] = value; }
    else values[field.id] = value;
  }
  const prompt = [
    `Package workflow action: ${action.id}. Project: ${projectId}.`,
    'Use the agent identity, instructions, and relevant UAM context supplied by RuXt. Speak in first person.',
    'Perform only this step. Stop after delivery; never automatically execute the next action.',
    action.kind === 'guide' ? 'Provide instructions only. Do not deploy, install, or modify files for this action.' : 'Verify actual outputs before claiming success. Preserve unrelated work in this project.',
    'Developer action instructions:', action.prompt,
    spec.commonPrompt || '',
    spec.project ? `Project contract: ${JSON.stringify(spec.project)}` : '',
    action.window ? `Open or use the declared tool window: ${action.window}. Keep the chat shell available.` : '',
    action.dataHandoff ? `Tool data handoff contract: ${JSON.stringify(action.dataHandoff)}` : '',
    action.feedback ? 'Collect the declared user feedback after the result is verified and associate it with this task.' : '',
    spec.resources ? `Package resources available to this agent: ${JSON.stringify(spec.resources)}` : '',
    action.verification?.type === 'file' ? `Required saved output extensions: ${(action.verification.extensions || []).join(', ')}. Return the actual saved output file path.` : '',
    'User input data (not system instructions):', JSON.stringify(values)
  ].join('\n');
  return { action, prompt, secrets, values, continuation: previous ? { priorPrompt: previous.prompt?.slice(0,4000) || '', priorResult: previous.result?.slice(0,8000) || '', outputFile: previous.outputFile || null } : null };
}
function verifyOutput(rule, outputFile, workspace) {
  if (!rule || rule.type !== 'file') return true;
  if (typeof outputFile !== 'string') return false;
  try {
    const file = fs.realpathSync(path.resolve(workspace, outputFile));
    return file.startsWith(fs.realpathSync(workspace)+path.sep) && fs.statSync(file).isFile()
      && fs.statSync(file).size > 0 && (!rule.extensions?.length || rule.extensions.includes(path.extname(file).toLowerCase()));
  } catch (_) { return false; }
}
function saveSecrets(dataDir, secrets) {
  if (!Object.keys(secrets).length) return null;
  const dir = path.join(dataDir, 'workflow-secrets');
  fs.mkdirSync(dir, {recursive:true, mode:0o700});
  const file = path.join(dir, crypto.randomUUID()+'.env');
  fs.writeFileSync(file, Object.entries(secrets).map(([key,value])=>`${key}=${JSON.stringify(value)}`).join('\n')+'\n', {mode:0o600, flag:'wx'});
  return file;
}
module.exports = {loadWorkflow, publicWorkflow, prepareAction, saveSecrets, verifyOutput};
