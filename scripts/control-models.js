const {execFile} = require("child_process");
const {promisify} = require("util");
const run = promisify(execFile);
const defaults = {
  openai:["https://api.openai.com/v1","OPENAI_API_KEY"], google:["https://generativelanguage.googleapis.com/v1beta/openai","GEMINI_API_KEY"],
  anthropic:["https://api.anthropic.com/v1","ANTHROPIC_API_KEY"], mistral:["https://api.mistral.ai/v1","MISTRAL_API_KEY"],
  groq:["https://api.groq.com/openai/v1","GROQ_API_KEY"], openrouter:["https://openrouter.ai/api/v1","OPENROUTER_API_KEY"],
  azure:["","AZURE_OPENAI_API_KEY"], bedrock:["",""], ollama:["http://127.0.0.1:11434/v1",""],
  lmstudio:["http://127.0.0.1:1234/v1",""], local:["",""], custom:["",""]
};
function validate(id, config) {
  if (!Object.hasOwn(defaults,id)) throw Error("Unknown model service.");
  const base = String(defaults[id][0] && !["lmstudio","ollama"].includes(id) ? defaults[id][0] : config.base || defaults[id][0]).replace(/\/+$/, "");
  if (id !== "bedrock") {
    const url = new URL(base);
    const local = ["localhost","127.0.0.1","[::1]"].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash || !(url.protocol === "https:" || local && url.protocol === "http:")) throw Error("Enter an HTTPS API address or a local HTTP server.");
    if (id === "azure" && !url.hostname.endsWith(".openai.azure.com")) throw Error("Use your Azure OpenAI resource URL.");
    if (["local","ollama","lmstudio"].includes(id) && !local) throw Error("Use a loopback address for a local model.");
    if (local && ["12345","54321"].includes(url.port)) throw Error("RuXt reserves ports 12345 and 54321. Choose another model-server port.");
  }
  return {base,model:String(config.model || "").trim().slice(0,256)};
}
async function request(id, config, secret, prompt) {
  const {base,model} = validate(id,config);
  if (prompt && !model) throw Error("Enter a model or deployment name.");
  if (id === "bedrock") {
    if (!prompt) throw Error("Enter the model ID enabled in your AWS account.");
    const {stdout} = await run("aws",["bedrock-runtime","converse","--model-id",model,"--messages",JSON.stringify([{role:"user",content:[{text:prompt}]}]),"--output","json"],{timeout:60000,maxBuffer:1024*1024});
    return JSON.parse(stdout).output.message.content.map(x=>x.text || "").join("");
  }
  const key = secret || process.env[defaults[id][1]];
  const headers = {"Content-Type":"application/json"};
  if (id === "anthropic") { headers["anthropic-version"]="2023-06-01"; if(key) headers["x-api-key"]=key; }
  else if (id === "azure" && key) headers["api-key"]=key;
  else if (key) headers.Authorization="Bearer "+key;
  const endpoint = prompt ? (id === "anthropic" ? "/messages" : "/chat/completions") : "/models";
  const body = prompt ? {model,messages:[{role:"user",content:prompt}],...(id === "anthropic" ? {max_tokens:2048} : {})} : null;
  const response = await fetch(base+endpoint,{method:body?"POST":"GET",headers,redirect:"error",signal:AbortSignal.timeout(60000),body:body?JSON.stringify(body):undefined});
  if (!response.ok) throw Error("Model service returned HTTP "+response.status+". Check the address, model and credentials.");
  const json=await response.json();
  return prompt ? (id === "anthropic" ? json.content?.find(x=>x.type==="text")?.text : json.choices?.[0]?.message?.content) : (json.data||[]).map(x=>x.id);
}
module.exports={defaults,validate,request};
