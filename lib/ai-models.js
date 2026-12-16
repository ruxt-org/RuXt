'use strict';
// When an AI says that the model it was asked to use (or its own default model) is not available for this account,
// RuXt first tries the next model that AI offers to the signed-in account, and only then moves on to another AI.
// Example (Codex with a ChatGPT account): "The 'gpt-5.4' model is not supported when using Codex with a ChatGPT account."
// Codex keeps the models of the signed-in account in ~/.codex/models_cache.json (CODEX_HOME if set), in its own order.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const MAX_TRIES = 3;  // other models tried after the first one fails
const TROUBLE = /\bmodel\b[^\n]{0,120}?(?:is not supported|not supported|isn['’]t supported|unsupported|does not exist|doesn['’]t exist|is not available|not available|not found|do(?:es)? not have access|no access)|model_not_found|unsupported[_ ]model|invalid[_ ]model/i;

// Does this error text say the model is the problem?
function modelTrouble(text) { return TROUBLE.test(String(text || '')); }

// The model the error names, e.g. gpt-5.4 in "The 'gpt-5.4' model is not supported".
function failedModel(text) {
  const t = String(text || '');
  const m = /['"`‘“]([\w.:/-]{2,80})['"`’”]\s+model/i.exec(t) || /\bmodel\s+['"`‘“]([\w.:/-]{2,80})['"`’”]/i.exec(t);
  return m ? m[1] : '';
}

function codexModels(env = process.env) {
  const home = env.CODEX_HOME || path.join(os.homedir(), '.codex');
  try {
    const data = JSON.parse(fs.readFileSync(path.join(home, 'models_cache.json'), 'utf8'));
    return (Array.isArray(data.models) ? data.models : [])
      .filter((m) => m && typeof m.slug === 'string' && /^[\w.:/-]{1,80}$/.test(m.slug) && m.visibility !== 'hide')
      .sort((a, b) => (Number(a.priority) || 999) - (Number(b.priority) || 999))
      .map((m) => m.slug);
  } catch (_) { return []; }
}

// Models of this AI that have not been tried yet, best first. Only Codex lists them today; for other AIs it is empty,
// so the work goes straight to the next AI.
function nextModels(id, tried = new Set(), env = process.env) {
  return String(id) === 'codex' ? codexModels(env).filter((slug) => !tried.has(slug)) : [];
}

// A model that worked after the default failed is used first next time (until RuXt restarts), so every task
// does not fail once before it works.
const working = new Map();
function remember(id, model) { if (model) working.set(String(id), String(model)); }
function preferred(id) { return working.get(String(id)) || ''; }
function forget(id, model) { if (working.get(String(id)) === model) working.delete(String(id)); }

module.exports = { MAX_TRIES, modelTrouble, failedModel, nextModels, codexModels, remember, preferred, forget };
