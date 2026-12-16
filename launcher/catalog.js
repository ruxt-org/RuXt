// A category is a view. Related app and CLI entries share a connection ID.
const ruxtCatalog = {
  "Coding apps": [
    ["codex","Codex","https://openai.com/codex/"],
    ["cursor","Cursor","https://cursor.com/download"],
    ["antigravity","Antigravity","https://antigravity.google/"],
    ["claude","Claude Code","https://claude.com/product/claude-code"],
    ["copilot","GitHub Copilot","https://github.com/features/copilot"],
    ["windsurf","Windsurf","https://windsurf.com/download"],
    ["cline","Cline","https://cline.bot/"],
    ["roo","Roo Code","https://roocode.com/"],
    ["continue","Continue","https://www.continue.dev/"]
  ],
  "CLI agents": [
    ["codex","Codex CLI","https://developers.openai.com/codex/cli/"],
    ["claude","Claude Code","https://claude.com/product/claude-code"],
    ["gemini","Gemini CLI","https://geminicli.com/"],
    ["antigravity","Antigravity","https://antigravity.google/"],
    ["cursor","Cursor Agent","https://cursor.com/cli"],
    ["aider","Aider","https://aider.chat/"],
    ["opencode","OpenCode","https://opencode.ai/"]
  ],
  "Cloud AI": [
    ["openai","OpenAI","https://platform.openai.com/"],
    ["anthropic","Anthropic","https://console.anthropic.com/"],
    ["google","Google Gemini","https://aistudio.google.com/"],
    ["mistral","Mistral","https://console.mistral.ai/"],
    ["groq","Groq","https://console.groq.com/"],
    ["openrouter","OpenRouter","https://openrouter.ai/"],
    ["azure","Azure OpenAI","https://portal.azure.com/"],
    ["bedrock","Amazon Bedrock","https://console.aws.amazon.com/bedrock/"]
  ],
  "Local AI": [["ollama","Ollama","https://ollama.com/"],["lmstudio","LM Studio","https://lmstudio.ai/"],["local","Local model server",""]],
  "Custom": [["custom","Compatible endpoint",""]]
};
if (typeof module !== "undefined") module.exports = ruxtCatalog;
