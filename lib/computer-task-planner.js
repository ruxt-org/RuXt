const { execFile } = require('child_process');
const { troubleIn, creditMessage } = require('./ai-trouble');

async function planWithServer({ settings, tools, requested, prompt, signal, allowCodex = false, documentChat = false, cwd = null, writableDir = null, artifactMode = false, extraEnv = {}, allowServer = null, onResult = () => {} }) {
  const selected = requested && requested !== 'auto' ? requested : settings.defaultProvider;
  // Computer-use planning must come from an enabled planning server. Codex
  // is intentionally excluded unless a caller explicitly opts into Codex
  // planning; it remains the separate computer-use executor in RuXt.
  const discovered = (tools || [])
    .filter(tool => tool?.id && (tool.taskCapable || tool.id === 'ollama' || tool.id === 'lmstudio'))
    .map(tool => tool.id);
  const customIds = (settings.customServers || []).map(server => server?.id).filter(Boolean);
  const ids = [...new Set([selected, ...(settings.providerPriority || []), ...discovered, ...customIds]
    .filter(id => id && id !== 'auto' && (!allowServer || allowServer(id))))];
  if (allowServer && !ids.length) throw Error('Local-only mode is on, and no AI on this computer is set up.');
  const cliIds = new Set((tools || []).filter(tool => tool?.id && tool.taskCapable && tool.path).map(tool => tool.id));
  const providerIds = artifactMode ? ids.filter(id => cliIds.has(id)) : ids;
  const errors = [];
  const noCredit = [];
  for (const id of providerIds) {
    if (documentChat && selected && selected !== 'auto' && id !== selected && settings.missingBehavior !== 'fallback') continue;
    if ((!allowCodex && id === 'codex') || settings.providerEnabled?.[id] === false) continue;
    const custom = (settings.customServers || []).find(server => server.id === id);
    const tool = tools.find(item => item.id === id);
    try {
      let text;
      let tokenCount;
      if (custom || id === 'ollama' || id === 'lmstudio') {
        const ollama = id === 'ollama' || custom?.type === 'ollama';
        const endpoint = String(custom?.endpoint || (ollama ? settings.ollamaEndpoint : settings.lmStudioEndpoint) || '').replace(/\/$/, '');
        if (!endpoint) throw Error('Endpoint is missing');
        const headers = { 'Content-Type': 'application/json' };
        if (custom?.apiKey) headers.Authorization = `Bearer ${custom.apiKey}`;
        let model = custom?.model || settings.chatModel || settings.codingModel;
        if (model?.startsWith(`${id}:`)) model = model.slice(id.length + 1);
        if (!model) {
          const response = await fetch(endpoint + (ollama ? '/api/tags' : '/models'), { headers, signal });
          if (!response.ok) throw Error(`Model discovery HTTP ${response.status}`);
          const data = await response.json();
          model = ollama ? data.models?.[0]?.name : data.data?.[0]?.id;
        }
        if (!model) throw Error('No model available');
        const response = await fetch(endpoint + (ollama ? '/api/chat' : '/chat/completions'), {
          method: 'POST', headers, signal,
          body: JSON.stringify({ model, stream: false, messages: [{ role: 'user', content: prompt }] })
        });
        if (!response.ok) throw Error(`Planning HTTP ${response.status}`);
        const data = await response.json();
        tokenCount = ollama && Number.isFinite(data.eval_count) ? (data.prompt_eval_count || 0) + data.eval_count : data.usage?.total_tokens;
        text = ollama ? data.message?.content : data.choices?.[0]?.message?.content;
      } else {
        if (!tool?.taskCapable || !tool.path) throw Error('No runnable planning connection');
        const args = id === 'cursor' ? ['-p', prompt, '--output-format', 'text', ...(documentChat && !writableDir ? ['--mode', 'ask'] : ['--trust'])]
          : id === 'claude' ? ['-p', prompt, '--output-format', 'text', '--tools', writableDir ? 'Read,Write,Bash' : '']
          : id === 'gemini' ? ['-p', prompt, '--output-format', 'text']
          : id === 'codex' ? ['exec', '--json', '--ephemeral', '--skip-git-repo-check', '--sandbox', writableDir ? 'workspace-write' : 'read-only', prompt] : null;
        if (!args) throw Error('This tool has no supported prompt execution adapter; opening its app is insufficient');
        text = await new Promise((resolve, reject) => {
          const env = { ...process.env, ...extraEnv };
          if (documentChat) {
            for (const key of ['CODEX_THREAD_ID', 'CODEX_SESSION_ID', 'CODEX_TOOL_CALL_ID', 'CODEX_APP_TOOLS_PIPE_PATH', 'BROWSER_USE_ACCESS_PIPE_PATH']) delete env[key];
          }
          // Document creation can require a full provider turn plus JSON
          // serialization. Keep the connected Codex server from being killed
          // while it is still producing the requested document draft.
          const providerTimeout = artifactMode ? 180000 : 90000;
          const worker = execFile(tool.path, args, { cwd: cwd || undefined, timeout: providerTimeout, maxBuffer: 4 * 1024 * 1024, signal, env }, (error, stdout, stderr) => {
            if (error && documentChat) {
              const diagnostic = (stdout + '\n' + stderr).match(/(?:401 Unauthorized|403 Forbidden|429 Too Many Requests|out of usage|usage limit|permission denied|not logged in|authentication required|rate limit|unknown option|model is not supported|no space left on device)/i);
              error.providerReason = diagnostic?.[0] || String(error.code || error.signal || 'execution failed');
              error.providerDetail = String(stderr || stdout || '').trim().slice(-2000);
            }
            if (error) { error.said = `${stdout}\n${stderr}`.slice(-2000); reject(error); } else resolve(stdout);
          });
          worker.stdin?.end();
        });
        if (id === 'codex') {
          const messages = text.split('\n').flatMap(line => { try { const e = JSON.parse(line); if (e.usage) tokenCount = Number(e.usage.input_tokens || 0) + Number(e.usage.output_tokens || 0); return e.type === 'item.completed' && e.item?.type === 'agent_message' ? [e.item.text] : []; } catch (_) { return []; } });
          text = messages.join('\n');
        }
      }
      if (!String(text || '').trim()) throw Error('Empty planning response');
      if (troubleIn(text, { failed: false }) === 'credit') throw Object.assign(Error('no credit'), { said: text });
      onResult(id, 'ok');
      return { provider: custom?.name || tool?.name || id, providerId: id, plan: documentChat ? String(text).trim() : String(text).trim().slice(0, 6000), ...(documentChat && Number.isFinite(tokenCount) ? {tokenCount} : {}) };
    } catch (error) {
      if (signal?.aborted) throw error;
      // A refusal for credit or sign-in says what to do; the command line RuXt ran is never shown.
      const why = error.killed ? '' : troubleIn(error.said ?? error.message);
      onResult(id, why);
      if (why === 'credit') { noCredit.push(custom?.name || tool?.name || id); errors.push(`${id}: no credit left or usage limit reached`); continue; }
      const lastLine = error.said === undefined ? error.message : error.said.trim().split('\n').pop().slice(0, 200) || (error.killed ? 'it took too long' : 'it stopped without an answer');
      const reason = error.providerReason || (error.message.startsWith('Empty planning') ? 'empty reply' : 'connection unavailable');
      const detail = error.providerDetail ? `: ${error.providerDetail.replace(/\s+/g, ' ').slice(-400)}` : '';
      errors.push(documentChat ? `${id} (${reason}${detail})` : `${tool?.name || custom?.name || id}: ${why === 'signin' ? 'not signed in' : lastLine}`);
    }
  }
  if (noCredit.length && noCredit.length === errors.length) throw Error(creditMessage(noCredit[0]));
  if (artifactMode && !providerIds.length) throw Error(`The selected AI Server cannot create files through its CLI. Choose a connected Codex, Cursor, Claude, or Gemini CLI.`);
  if (documentChat) throw Error(`No reply from ${errors.join(', ') || selected || 'the configured AI server'}. Check its connection in RuXt Settings and retry.`);
  throw Error(`No enabled AI Server could plan this task. ${errors.join('; ')}`);
}
module.exports = { planWithServer };
