const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const {execFile, spawn} = require("child_process");
const run = require("util").promisify(execFile);
const models = require("./control-models");
const catalog = require("../launcher/catalog");
const root = path.resolve(__dirname,"..");
const pack = path.join(root,"RuXt Setup");
const data = name => path.join(root,"data",name);
const configFile = data("control-center.json");
function read(file, fallback) { try { return JSON.parse(fs.readFileSync(file)); } catch { return fallback; } }
const settings = read(configFile,{active:"codex",configs:{},disabled:[],tested:{}});
const secrets = new Map();
function save() {
  fs.writeFileSync(configFile+".tmp",JSON.stringify(settings),{mode:0o600});
  fs.renameSync(configFile+".tmp",configFile);
}
const toolNames = Object.fromEntries(Object.values(catalog).flat().map(([id,name])=>[id,name]));
const shellQuote = value => "'"+value.replace(/'/g,"'\\''")+"'";
const psQuote = value => "'"+value.replace(/'/g,"''")+"'";
const packageReady = () => ["RuXt Setup/agents.md","server.js","scripts/ruxt-keeper.js","package.json"].every(name=>fs.existsSync(path.join(root,name)));
function cliSpawnTarget(bin) {
  if (process.platform !== 'win32' || !/\.(cmd|bat)$/i.test(String(bin || ''))) return { cmd: bin, pre: [] };
  try {
    const text = fs.readFileSync(bin, 'utf8');
    const match = text.match(/"%~?dp0%?\\?([^"]+?\.(?:c?js|mjs))"/i);
    if (match) return { cmd: process.execPath, pre: [path.join(path.dirname(bin), match[1].replace(/^\\/, ''))] };
    const exe = text.match(/"%~?dp0%?\\?((?![\\/]?node\.exe")[^"]+?\.exe)"/i);
    if (exe) return { cmd: path.join(path.dirname(bin), exe[1].replace(/^\\/, '')), pre: [] };
  } catch (_) {}
  return { cmd: bin, pre: [], unsupported: true };
}
function runCli(bin,args,options={}) {
  return new Promise((resolve,reject)=>{
    const target=cliSpawnTarget(bin);
    if(target.unsupported) return reject(Error(`RuXt can't start ${path.basename(bin)} safely on Windows. Reinstall it with npm or use its .exe.`));
    const child=spawn(target.cmd,[...target.pre,...args],{cwd:options.cwd,env:options.env||process.env,windowsHide:true,stdio:["ignore","pipe","pipe"]});
    let stdout="",stderr="",done=false;
    const timer=setTimeout(()=>{if(done)return;done=true;child.kill("SIGTERM");reject(Error("The AI response test timed out."));},options.timeout||90000);
    child.stdout.on("data",chunk=>{stdout+=chunk;});child.stderr.on("data",chunk=>{stderr+=chunk;});
    child.on("error",error=>{if(done)return;done=true;clearTimeout(timer);reject(error);});
    child.on("close",code=>{if(done)return;done=true;clearTimeout(timer);if(code===0)resolve({stdout,stderr});else reject(Object.assign(Error(stderr||`CLI exited with code ${code}`),{code}));});
  });
}

async function measure(url, check) {
  const start=performance.now();
  try {
    const res=await fetch(url,{redirect:"manual",signal:AbortSignal.timeout(2500)});
    const ok=res.ok && check(await res.text());
    return {ok,occupied:true,ms:ok?Math.round(performance.now()-start):null};
  } catch(e) { return {ok:false,occupied:e.cause?.code !== "ECONNREFUSED",ms:null}; }
}
async function health(port) {
  const base="http://127.0.0.1:"+port;
  const [page,api]=await Promise.all([
    measure(base+"/",text=>/<meta name="application-name" content="RuXt"/i.test(text)),
    measure(base+"/api/tools",text=>{try{return Array.isArray(JSON.parse(text).tools)}catch{return false}})
  ]);
  return {dashboard:page.ok,bridge:page.ok && api.ok,occupied:page.occupied && !page.ok,dashboardMs:page.ms,bridgeMs:api.ms};
}

async function dashboardToolsSnapshot(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/tools`, {
      redirect: "manual",
      signal: AbortSignal.timeout(4000),
      headers: { Accept: "application/json" }
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (_) {
    return null;
  }
}

function mergeInventoryWithDashboard(inv, snapshot) {
  if (!snapshot?.tools?.length) return inv;
  const merged = { ...inv };
  for (const tool of snapshot.tools) {
    const targetId = tool.id === "codex-cli" ? "codex" : tool.id;
    if (tool.id === "codex" && snapshot.tools.some((t) => t.id === "codex-cli" && (t.installed || t.connected))) continue;
    const prior = merged[targetId] || {};
    const connected = Boolean(tool.connected);
    const installed = Boolean(tool.installed);
    merged[targetId] = {
      ...prior,
      installed: installed || prior.installed,
      connected,
      version: connected
        ? String(tool.connectionType || tool.label || "Connected")
        : (installed ? prior.version || "Installed" : prior.version),
      signedIn: connected ? true : (installed ? (prior.signedIn ?? null) : false),
      label: tool.label,
      detail: tool.detail,
      connectionType: tool.connectionType,
      state: tool.state
    };
  }
  return merged;
}

function workspaceReady(state, snapshot) {
  if (!state.dashboard || !state.bridge) return false;
  const count = Number(snapshot?.connectedCount);
  if (Number.isFinite(count) && count > 0) return true;
  return Array.isArray(snapshot?.tools) && snapshot.tools.some((tool) => tool.connected);
}

module.exports=function controlCenter({port,keeperPort,detectCodingTools,commandPath,startBridge}) {
  const jobPointer=data("control-recovery.json");
  let locking=false, inventoryCache=null, inventoryPromise=null, stamp=0;
  function recovery() {
    const ticket=read(jobPointer,"");
    if (!/^[0-9a-f-]{36}$/.test(ticket)) return null;
    const job=read(data("control-session-"+ticket+".json"),null);
    if(!job) return null;
    let running=job.phase==="Opening project" && Date.now()-job.created<60000;
    if(job.phase==="Setup request submitted" && job.pid) { try{process.kill(job.pid,0);running=true;}catch{} }
    return {tool:job.id,phase:job.phase,running};
  }
  async function inventory() {
    if(inventoryCache && Date.now()-stamp<20000) return inventoryCache;
    if(inventoryPromise) return inventoryPromise;
    inventoryPromise=(async()=>{
      const detected=detectCodingTools(), all={};
      const binaries={codex:detected.codex?.path,cursor:detected.cursor?.agentBin,claude:commandPath("claude"),gemini:commandPath("gemini"),opencode:commandPath("opencode"),aider:commandPath("aider"),antigravity:commandPath("agy"),windsurf:commandPath("windsurf")};
      // Home refreshes must stay fast. CLI version and sign-in checks run only
      // when the user opens or tests a specific tool.
      for(const [id,bin] of Object.entries(binaries)) all[id]=bin?{installed:true,bin,version:"Available"}:{installed:false};
      inventoryCache=all;stamp=Date.now();return all;
    })().finally(()=>{inventoryPromise=null});
    return inventoryPromise;
  }
  async function terminal(id,action,bin,args,cwd) {
    const ticket=crypto.randomUUID(), file=data("control-session-"+ticket+".json");
    fs.writeFileSync(file,JSON.stringify({id,action,bin,args,cwd,created:Date.now(),phase:"Opening project"}),{mode:0o600});
    if(action==="recover") fs.writeFileSync(jobPointer,JSON.stringify(ticket));
    const runner=path.join(__dirname,"control-session.js"), command=[process.execPath,runner,ticket];
    try{
      if(process.platform==="darwin") {
        await run("osascript",["-e","on run argv","-e",'tell application "Terminal" to do script (item 1 of argv)',"-e",'tell application "Terminal" to activate',"-e","end run",command.map(shellQuote).join(" ")]);
      } else if(process.platform==="win32") {
        const encoded=Buffer.from("& "+command.map(psQuote).join(" "),"utf16le").toString("base64");
        const child=spawn("powershell.exe",["-NoProfile","-EncodedCommand",encoded],{detached:true,stdio:"ignore"});
        await new Promise((resolve,reject)=>child.once("spawn",resolve).once("error",reject));child.unref();
      } else throw Error("Use the manual setup guide on this platform.");
    }catch(e){fs.unlinkSync(file);throw e;}
  }
  let pendingTest=false;
  async function action(body) {
    const {id,action}=body;
    if (!Object.hasOwn(toolNames,id) && id!=="services") throw Error("Unknown tool.");
    if(action==="start" || action==="recover"){
      if(locking || recovery()?.running) throw Error("A setup is already running.");
      locking=true;
      try{
        const state=await health(port);
        if(state.bridge) throw Error("RuXt is already connected.");
        if(state.occupied) throw Error("Port occupied or unresponsive. Check the application using the port.");
        if(action==="start"){await startBridge();return "Local bridge started.";}
        const tool=(await inventory())[id];
        if(!["codex","cursor"].includes(id)||!tool?.version||!packageReady()) throw Error("Install the supported CLI and locate the complete RuXt package.");
        const prompt="Set up RuXt with "+toolNames[id]+". Read agents.md in this project. Preserve existing data, start or repair the packaged dashboard and bridge, verify both and stop.";
        const args=id==="codex"?["-C",pack,prompt]:["--workspace",pack,prompt];
        await terminal(id,"recover",tool.bin,args,pack);
        return "Opening the packaged project in a new "+toolNames[id]+" session.";
      }finally{locking=false;}
    }
    if(action==="launch") {
      const live = await health(port);
      const snapshot = live.bridge ? await dashboardToolsSnapshot(port) : null;
      if (!workspaceReady(live, snapshot)) throw Error("Start the dashboard bridge and connect at least one AI Server first.");
      await openExternal("http://localhost:"+port+"/");return "Dashboard opened in your default browser.";
    }
    if(action==="folder"){await openExternal(root);return "Project folder opened.";}
    if(action==="terminal"){
      if(process.platform==="darwin") await run("osascript",["-e","on run argv","-e",'tell application "Terminal" to do script ("cd " & quoted form of item 1 of argv)',"-e",'tell application "Terminal" to activate',"-e","end run",root]);
      else if(process.platform==="win32") {const child=spawn("powershell.exe",["-NoExit","-NoProfile"],{cwd:root,detached:true,stdio:"ignore"});await new Promise((r,j)=>child.once("spawn",r).once("error",j));child.unref();}
      else throw Error("Open a terminal in "+root);
      return "Terminal opened in the RuXt folder.";
    }
    if(action==="configure") {
      if (!String(body.model || "").trim()) throw Error("Enter a model or deployment ID before saving.");
      if (!body.key && !process.env[models.defaults[id]?.[1]] && id !== "bedrock" && !["ollama","lmstudio","local"].includes(id)) {
        throw Error("Enter an API key before saving this provider.");
      }
      const config=models.validate(id,body);
      settings.configs[id]=config;
      if(body.key) secrets.set(id,String(body.key));
      else secrets.delete(id);
      delete settings.tested[id];save();return "Configuration saved. Test the connection.";
    }
    if(action==="disconnect") {
      settings.disabled=[...new Set([...settings.disabled,id])];delete settings.tested[id];secrets.delete(id);
      if(settings.active===id) settings.active=null;
      save();return "Disconnected from RuXt.";
    }
    const tool=(await inventory())[id];
    if(action==="connect") {
      if(!tool?.version && !settings.configs[id]) throw Error("Install or configure this tool first.");
      settings.disabled=settings.disabled.filter(item=>item!==id);save();return "Connection enabled.";
    }
    if(action==="login" || action==="open") {
      if(!tool?.bin) throw Error("Install the tool first.");
      if(action==="login" && !["codex","cursor"].includes(id))throw Error("Use the provider’s sign-in instructions.");
      await terminal(id,action,tool.bin,action==="login"?["login"]:[],root);stamp=0;return "Tool session opened.";
    }
    if(action==="models")return await models.request(id,models.validate(id,body),body.key || secrets.get(id));
    if(action==="test") {
      if(pendingTest) throw Error("A response test is running.");
      if(settings.disabled.includes(id))throw Error("Connect this tool before testing.");
      pendingTest=true;
      delete settings.tested[id];save();
      try{
        const token="RUXT_"+crypto.randomBytes(5).toString("hex");
        const prompt="Reply with exactly this text: "+token;
        let answer;
        if(tool?.bin && ["codex","cursor"].includes(id)) {
          const args=id==="codex"?["exec","--ephemeral","--skip-git-repo-check","--sandbox","read-only",prompt]:["--print","--mode","ask","--trust","--workspace",pack,prompt];
          const result=await runCli(tool.bin,args,{cwd:pack,timeout:90000});answer=result.stdout+"\n"+result.stderr;
        }else if(settings.configs[id])answer=await models.request(id,settings.configs[id],secrets.get(id),prompt);
        if(!answer || !String(answer).includes(token))throw Error("A verified AI response was not received.");
        settings.tested[id]=Date.now();settings.active=id;save();return "Response verified. "+toolNames[id]+" is active.";
      }finally{pendingTest=false;}
    }
    throw Error("Unsupported action.");
  }
  function controlCenterVerified(inv) {
    const id=settings.active;
    return !!(id && !settings.disabled.includes(id) && settings.tested[id] && (inv[id]?.version && inv[id].signedIn!==false || settings.configs[id]));
  }
  async function openExternal(target) {
    if(process.platform==="win32") await run("rundll32.exe",["url.dll,FileProtocolHandler",target]);
    else await run(process.platform==="darwin"?"open":"xdg-open",[target]);
  }
  return async function handle(req,res,url) {
    const reply=(code,body)=>{res.writeHead(code,{"Content-Type":"application/json","Cache-Control":"no-store"});res.end(JSON.stringify(body));};
    const host=req.headers.host;
    if(!["127.0.0.1:"+keeperPort,"localhost:"+keeperPort].includes(host) || req.headers.origin && req.headers.origin!=="http://"+host || req.headers["sec-fetch-site"]==="cross-site")return reply(403,{error:"Use the local RuXt launcher."});
    try{
      if(url.pathname==="/control/status" && req.method==="GET") {
        const [state,inv]=await Promise.all([health(port),inventory()]);
        const snapshot = state.bridge ? await dashboardToolsSnapshot(port) : null;
        const merged = mergeInventoryWithDashboard(inv, snapshot);
        const connectedToolCount = snapshot?.connectedCount ?? (snapshot?.tools || []).filter((tool) => tool.connected).length;
        const codingToolsConnection = read(data("ruxt-tool-connection.json"), null);
        return reply(200,{
          ...state,
          inventory:Object.fromEntries(Object.entries(merged).map(([id,{bin,...info}])=>[id,info])),
          ready:workspaceReady(state, snapshot),
          controlCenterVerified:controlCenterVerified(merged),
          dashboardTools:snapshot,
          connectedToolCount,
          codingToolsConnection,
          settings,
          platform:process.platform,
          root,
          pack:packageReady(),
          recovery:recovery(),
          now:Date.now()
        });
      }
      if(req.method!=="POST" || !req.headers["content-type"]?.startsWith("application/json"))return reply(405,{error:"JSON POST required."});
      let raw="";for await(const chunk of req){raw+=chunk;if(raw.length>32768)throw Error("Request too large.");}
      const body=JSON.parse(raw);
      if(url.pathname==="/control/action") return reply(200,{result:await action(body)});
      if(url.pathname==="/control/chat" && !req.headers.origin && req.headers["x-ruxt-client"]==="dashboard") {
        const id=settings.active;
        if(!id || !settings.configs[id] || settings.disabled.includes(id)) throw Error("Select and test a model connection.");
        return reply(200,{result:await models.request(id,settings.configs[id],secrets.get(id),String(body.prompt))});
      }
      reply(404,{error:"Unknown request."});
    }catch(e){reply(409,{error:e.cmd?"Tool did not complete. Check its sign-in and try again.":e.message});}
  };
};
