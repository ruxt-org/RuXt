'use strict';
// Chat-model AI Servers reached over HTTP: Ollama, LM Studio, and custom servers
// (OpenAI-compatible or Ollama type) from Settings → AI Servers.
// These run agent tasks as text answers only: they cannot run commands or edit files.
// Their status is checked in the background so task routing (which is synchronous) can read it.

const REFRESH_MS = 20 * 1000;
const PROBE_TIMEOUT_MS = 2500;

function trimSlash(value) { return String(value || '').trim().replace(/\/+$/, ''); }

const CLOUD_REFRESH_MS = 10 * 60 * 1000; // cloud services are checked rarely; a key change or "Test" checks at once
const CATALOG = require('./ai-catalog');
const LOCAL_IDS = new Set(CATALOG.LOCAL.map((item) => item.id));
const API_IDS = new Set(CATALOG.API.map((item) => item.id));

function authHeaders(server, key) {
  if (!key) return {};
  const headers = { Authorization: `Bearer ${key}`, 'x-api-key': key };
  // Anthropic native routes (including GET /v1/models) require anthropic-version.
  if (server?.anthropic) {
    headers['anthropic-version'] = server.anthropicVersion || '2026-10-21';
    if (server.workspaceId) headers['anthropic-workspace-id'] = server.workspaceId;
  }
  return headers;
}

function createHttpAi({ getToolSettings, getApiKey = () => '', log = null }) {
  const state = new Map(); // id -> { id, name, type, endpoint, local, connected, models, model, checkedAt, error }
  let refreshing = null;

  function configuredServers() {
    const tools = getToolSettings() || {};
    const endpoints = { ollama: tools.ollamaEndpoint, lmstudio: tools.lmStudioEndpoint, ...(tools.localEndpoints || {}) };
    const list = CATALOG.LOCAL.map((item) => ({ id: item.id, name: item.name, type: item.type, endpoint: trimSlash(endpoints[item.id] || item.endpoint), local: true, model: '' }));
    // Cloud services only once the user has added a key.
    const services = tools.apiServices || {};
    for (const item of CATALOG.API) {
      if (!getApiKey(item.id)) continue;
      const service = services[item.id] || {};
      list.push({
        id: item.id,
        name: item.name,
        type: 'openai',
        endpoint: trimSlash(item.endpoint),
        local: false,
        cloud: true,
        model: String(service.model || '').trim(),
        noModelList: Boolean(item.noModelList),
        knownModels: item.models || [],
        anthropic: Boolean(item.anthropic),
        anthropicVersion: item.anthropicVersion || '',
        workspaceId: String(service.workspaceId || '').trim(),
        omitTemperature: Boolean(item.anthropic || item.omitTemperature)
      });
    }
    for (const server of Array.isArray(tools.customServers) ? tools.customServers : []) {
      if (!server?.id || !server.endpoint) continue;
      list.push({ id: String(server.id), name: String(server.name || 'Custom server'), type: server.type === 'ollama' ? 'ollama' : 'openai', endpoint: trimSlash(server.endpoint), local: server.local === true, model: String(server.model || '').trim() });
    }
    return list.filter((server) => /^https?:\/\//i.test(server.endpoint));
  }

  async function requestJson(url, { method = 'GET', body, timeoutMs = PROBE_TIMEOUT_MS, signal, key = '', server = null } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('timed out')), timeoutMs);
    const abort = () => controller.abort(new Error('stopped'));
    signal?.addEventListener('abort', abort, { once: true });
    try {
      const response = await fetch(url, {
        method,
        signal: controller.signal,
        headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...authHeaders(server, key) },
        body: body ? JSON.stringify(body) : undefined
      });
      const text = await response.text();
      let json = null;
      try { json = text ? JSON.parse(text) : null; } catch (_) {}
      if (!response.ok) {
        const message = json?.error?.message || json?.error || text.slice(0, 200) || `HTTP ${response.status}`;
        throw new Error(`${typeof message === 'string' ? message : JSON.stringify(message)} (HTTP ${response.status})`);
      }
      return json || {};
    } catch (error) {
      if (controller.signal.aborted) throw new Error(signal?.aborted ? 'stopped' : 'timed out');
      if (/fetch failed|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH/i.test(`${error.message} ${error.cause?.code || ''}`)) throw new Error(`not reachable at ${new URL(url).origin}`);
      if (/HTTP 401|HTTP 403/.test(error.message)) throw new Error('the API key was refused. Check it and add it again');
      throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }

  async function probe(server) {
    const startedAt = Date.now();
    if (server.noModelList) return { ...server, connected: true, models: server.knownModels, latencyMs: null, checkedAt: Date.now(), error: '', keyUnchecked: true };
    try {
      const data = await requestJson(server.type === 'ollama' ? `${server.endpoint}/api/tags` : `${server.endpoint}/models`, {
        key: server.cloud ? getApiKey(server.id) : '',
        server,
        timeoutMs: server.cloud ? 8000 : PROBE_TIMEOUT_MS
      });
      // OpenAI shape is { data: [...] }; some providers (e.g. Together) may return a bare array.
      const openaiModels = Array.isArray(data?.data) ? data.data : (Array.isArray(data) ? data : []);
      const models = server.type === 'ollama'
        ? (Array.isArray(data.models) ? data.models.map((model) => String(model.name || model.model || '')).filter(Boolean) : [])
        : openaiModels.map((model) => String(model.id || model.name || '')).filter(Boolean);
      return { ...server, connected: true, models, latencyMs: Date.now() - startedAt, checkedAt: Date.now(), error: '' };
    } catch (error) {
      return { ...server, connected: false, models: [], checkedAt: Date.now(), error: error.message || 'unreachable' };
    }
  }

  function refresh({ cloud = false } = {}) {
    if (refreshing) return refreshing;
    refreshing = (async () => {
      const servers = configuredServers();
      // Cloud services: check when asked, when new, or every 10 minutes; reuse the last result otherwise.
      const results = await Promise.all(servers.map((server) => {
        const before = state.get(server.id);
        if (server.cloud && !cloud && before && before.endpoint === server.endpoint && Date.now() - before.checkedAt < CLOUD_REFRESH_MS) return { ...before, model: server.model };
        return probe(server);
      }));
      const seen = new Set();
      for (const result of results) {
        const before = state.get(result.id);
        if (before && before.connected !== result.connected) {
          try { log?.info?.('ai-server', `${result.name} ${result.connected ? 'is reachable' : 'went offline'}`, { endpoint: result.endpoint, models: result.models.length }); } catch (_) {}
        }
        state.set(result.id, result);
        seen.add(result.id);
      }
      for (const id of [...state.keys()]) if (!seen.has(id)) state.delete(id);
      return list();
    })().finally(() => { refreshing = null; });
    return refreshing;
  }

  function list() { return [...state.values()].map((server) => ({ ...server })); }
  function get(id) { return state.get(String(id || '')) || null; }
  function isHttpServer(id) { const key = String(id || ''); return LOCAL_IDS.has(key) || API_IDS.has(key) || key.startsWith('custom_'); }

  // Model order: a model asked for by the task or agent → the Settings chat/coding model for this server →
  // the custom server's own model → the first model the server lists.
  function pickModel(server, { mode = 'run', requested = '' } = {}) {
    if (!server) return '';
    const tools = getToolSettings() || {};
    const setting = String(mode === 'ask' ? (tools.chatModel || tools.codingModel || '') : (tools.codingModel || tools.chatModel || ''));
    const fromSetting = setting.startsWith(`${server.id}:`) ? setting.slice(server.id.length + 1) : '';
    const candidates = [requested, fromSetting, server.model].map((item) => String(item || '').trim()).filter(Boolean);
    for (const name of candidates) if (!server.models?.length || server.models.includes(name)) return name;
    if (candidates[0] && server.type === 'openai') return candidates[0];
    return server.models?.[0] || candidates[0] || '';
  }

  function cleanReply(text) {
    return String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^\s*<think>[\s\S]*$/i, '').trim();
  }

  async function chat({ server, model, messages, timeoutMs = 10 * 60 * 1000, signal }) {
    if (!server) throw new Error('This AI Server is not configured.');
    if (!model) throw new Error(`${server.name} has no model to use. Download or load a model first.`);
    if (server.type === 'ollama') {
      const data = await requestJson(`${server.endpoint}/api/chat`, { method: 'POST', timeoutMs, signal, body: { model, messages, stream: false } });
      return {
        text: cleanReply(data.message?.content || data.response || ''),
        totalTokens: Number(data.prompt_eval_count || 0) + Number(data.eval_count || 0)
      };
    }
    // Anthropic's OpenAI-compat layer rejects temperature < 1 on newer Claude models; omit it there.
    const body = { model, messages, stream: false };
    if (!server.omitTemperature) body.temperature = 0.4;
    const data = await requestJson(`${server.endpoint}/chat/completions`, {
      method: 'POST',
      timeoutMs,
      signal,
      key: server.cloud ? getApiKey(server.id) : '',
      server,
      body
    });
    return {
      text: cleanReply(data.choices?.[0]?.message?.content || data.choices?.[0]?.text || ''),
      totalTokens: Number(data.usage?.total_tokens || 0)
    };
  }

  const timer = setInterval(() => { refresh().catch(() => {}); }, REFRESH_MS);
  timer.unref?.();
  setTimeout(() => refresh().catch(() => {}), 500).unref?.();

  return { refresh, list, get, isHttpServer, pickModel, chat, configuredServers };
}

module.exports = { createHttpAi };
