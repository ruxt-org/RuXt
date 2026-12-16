/* global ruxtCatalog */
"use strict";
const tabs=["Home","AI Tools","CLI Connections","Live Monitor","Reconnect RuXt"];
const toolbarItems = [
  ["Overview", "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z"],
  ["AI Tools", "m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4z"],
  ["CLI Connections", "M3 4h18v16H3z M6 8l4 4-4 4 M13 16h5"],
  ["Live Monitor", "M2 13h5l3-8 4 14 3-8 2 2h3"],
  ["Reconnect RuXt", "M4 10a8 8 0 1 1 1 7 M4 4v6h6"]
];
const categories=Object.keys(ruxtCatalog);
const $=selector=>document.querySelector(selector);
const escape=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dashboardPort=12345;
const url="http://localhost:"+dashboardPort+"/";
const httpPage=/^https?:$/.test(location.protocol);
const windows=/Win/i.test(navigator.platform);
let tab=tabs[0],group=categories[0],selected="codex",state=null,checked=false,checking=false,working=false,minutes=5;
let history=[],deferredInstall=null,lastView="";
const helperUrl="http://127.0.0.1:17432/";
let helperSeen=false;
const formValues=new Map();
let recoveryOS = null;
let lastRoot = "";
try { lastRoot = localStorage.getItem("ruxt.lastRoot") || ""; } catch (_) {}
const cliIds=ruxtCatalog["CLI agents"].map(row=>row[0]);
const active=()=>state?.settings.active;
const info=id=>state?.inventory[id]||{};
const dashTool=(id,preferCli=false)=>{
  const tools=state?.dashboardTools?.tools||[];
  if(preferCli && id==="codex") return tools.find(tool=>tool.id==="codex-cli")||tools.find(tool=>tool.id==="codex");
  return tools.find(tool=>tool.id===id);
};
const connectedNames=()=>(state?.dashboardTools?.tools||[]).filter(tool=>tool.connected).map(tool=>tool.name).join(", ");
const tested=id=>state?.settings.tested[id];
const disabled=id=>state?.settings.disabled.includes(id);
const isModel=()=>["Cloud AI","Local AI","Custom"].includes(group) && tab==="AI Tools";
const isWindows=()=>state?state.platform==="win32":windows;
const routes=()=>state?.platform==="darwin"||state?.platform==="win32";
function btn(text,action,off=false,primary=false,value=""){
  return '<button data-action="'+action+'" data-value="'+escape(value)+'" '+(off?'disabled ':'')+(primary?'class="primary"':'')+'>'+escape(text)+'</button>';
}
function flag(value,yes,no,unknown="Unchecked"){
  const cls=value==null?"wait":value?"good":"bad";
  return '<span class="'+cls+'">'+(value==null?'○ '+unknown:value?'✓ '+yes:'✕ '+no)+'</span>';
}
function goto(name){
  tab=name;
  lastView="";
  render(true);
  $("main").scrollTop=0;
}
function selectedEntry(){
  return (tab==="CLI Connections"?ruxtCatalog["CLI agents"]:ruxtCatalog[group]).find(row=>row[0]===selected);
}
function selectedName(){return selectedEntry()?.[1]||selected;}
function setupReason(id){
  if(!checked || checking && !state)return "Checking local services.";
  if(!state)return "Start the local helper using Reconnect RuXt.";
  if(state.dashboard&&state.bridge)return "RuXt is working. Setup is complete.";
  if(state.occupied)return "Port "+dashboardPort+" is occupied or unresponsive. Resolve the conflict first.";
  if(state.recovery?.running)return "A setup session is already running.";
  if(!state.pack)return "Locate the complete package containing RuXt Setup/agents.md.";
  if(!routes() || !["codex","cursor"].includes(id))return "Automatic project setup is unavailable for this tool.";
  if(!info(id).version)return "Install the tool’s CLI first.";
  return "";
}
function recoveryButton(id,name){
  const reason=setupReason(id);
  return '<div class="detail-section"><h3>Local server and bridge</h3><p>'+escape(reason||"Open the packaged project in a new CLI session and submit its setup request.")+'</p>'+btn("Set up RuXt with "+name+"…","recover",!!reason||working,false,id)+'</div>';
}
function recoveryGuide(){
  const win = recoveryOS ? recoveryOS === "windows" : isWindows();
  const command = win ? "node .\\scripts\\start-local.cjs" : "node ./scripts/start-local.cjs";
  const detectedRoot = state?.root || lastRoot;
  const pathLabel = state?.root ? "Detected RuXt folder" : detectedRoot ? "Last detected RuXt folder" : "RuXt folder";
  return '<section class="panel details"><h2>Start the helper and dashboard</h2>'+
    (detectedRoot?'<div class="detected-path"><span>'+pathLabel+'</span><code>'+escape(detectedRoot)+'</code><div class="actions">'+(state?btn("Open RuXt folder","folder"):'')+btn("Copy folder path","folder-path")+'</div></div>':'')+
    '<div class="groups" role="group" aria-label="Operating system">'+
    ['macOS','Windows'].map((name,i)=>'<button data-action="os" data-value="'+(i?'windows':'mac')+'" aria-pressed="'+(Boolean(i)===win)+'">'+name+'</button>').join("")+'</div>'+
    '<ol><li>'+(state?'Use <strong>Open RuXt folder</strong> above.':'Open your RuXt folder in '+(win?'File Explorer.':'Finder.'))+' It is the folder containing <code>scripts</code> and <code>server.js</code>.</li><li>'+
    (win?'In File Explorer, open that folder. Type <code>powershell</code> in the address bar and press Enter.':'In Finder, right-click that folder and choose <strong>Services → New Terminal at Folder</strong>.')+
    '</li><li>Paste this command and press Enter.</li></ol>'+
    '<div class="code"><code id="command">'+escape(command)+'</code></div><div class="actions">'+btn("Copy command","command",false,true)+
    (httpPage?btn("Check connection","refresh"):'<a href="http://127.0.0.1:17432/index.html" target="_blank" rel="noopener">Open Control Center ↗</a>')+
    '</div><p>When the terminal says both services are ready, you can close it. '+
    (httpPage?'This window checks the connection automatically.':'Open Control Center in your browser to see live status and install it.')+
    '</p><p>If your computer cannot find <code>node</code>, install <a href="https://nodejs.org/" target="_blank" rel="noopener">Node.js LTS</a>, then reopen the terminal in this folder. First-time setup needs an internet connection.</p></section>';
}
function home(){
  if(!state){
    if(!checked && httpPage)return '<section class="panel">Checking the local helper…</section>';
    if(helperSeen)return '<div class="stack"><section class="panel recovery-hero"><h2>RuXt is running</h2><p>This page was opened from a file. Continue in the live Control Center.</p><div class="actions recovery-actions"><a class="control primary" href="'+helperUrl+'">Open Control Center</a></div></section></div>';
    return '<div class="stack"><section class="panel"><h2>'+(httpPage?'Local helper offline':'RuXt setup')+'</h2><p>'+
      (httpPage?'Run the command below to restore your connection.':'Use this guide to start local services on this computer.')+'</p><div class="actions"><a class="control" href="./offline-recovery.html">Open offline recovery guide</a></div></section>'+recoveryGuide()+'</div>';
  }
  const testedActive=active()&&tested(active())?active():null;
  const connectedDash=state?.dashboardTools?.tools?.find(tool=>tool.connected);
  const id=testedActive||(connectedDash?connectedDash.id:null)||active()||"codex";
  const cli=info(id==="codex-cli"?"codex":id), dash=dashTool(id,true), model=state?.settings.configs[id];
  const connectedCount=state?.connectedToolCount??0;
  const verified=state?.controlCenterVerified;
  const primaryConnected=dash?.connected??cli.connected??connectedCount>0;
  const serverLabel=connectedNames()||(connectedCount?connectedCount+" ready":"");
  const checks=[
    ["Local dashboard",flag(state?.dashboard,"Online",state?.occupied?"Port occupied":"Offline"),"Reconnect RuXt"],
    ["Dashboard bridge",flag(state?.bridge,"Connected","Disconnected"),"Reconnect RuXt"],
    ["AI Servers",flag(connectedCount>0,serverLabel||connectedCount+" connected","None connected","Checking…"),"CLI Connections"],
    ["CLI · "+(dash?.name||selectedName()||id),flag(primaryConnected,dash?.label||cli.version||"Connected",dash?.detail||"Not connected","Checking…"),"CLI Connections"],
    ["Control Center test",flag(verified?true:(connectedCount>0?null:false),"Verified","Optional","Run in AI Tools"),"AI Tools"]
  ];
  return '<div class="stack"><div class="address bar"><div><h3>Dashboard address</h3><code>'+url+'</code></div><div class="push bar">'+btn("Copy URL","copy")+btn("Launch RuXt ↗","launch",!state?.ready,true)+'</div></div><div class="split"><section class="panel"><h2>Connection checklist</h2>'+checks.map(([name,status,view])=>'<div class="row"><strong>'+name+'</strong>'+status+btn("Manage","goto",false,false,view)+'</div>').join("")+'</section><section class="panel"><h2>Live connection</h2>'+graphs(2)+btn("View monitor","goto",false,false,"Live Monitor")+'</section></div></div>';
}
function graphs(range){
  return ["dashboardMs","bridgeMs"].map((key,i)=>'<div class="graph"><strong>'+["Dashboard","Bridge"][i]+'</strong><b>'+(state?.[key]!=null?state[key]+" ms":"Offline")+'</b><canvas aria-label="'+["Dashboard","Bridge"][i]+' latency graph" data-key="'+key+'" data-range="'+range+'"></canvas><div class="axis"><span>'+range+' min ago</span><span>Now</span></div></div>').join("");
}
function draw(){
  for(const canvas of document.querySelectorAll("canvas[data-key]")){
    const key=canvas.dataset.key,range=Number(canvas.dataset.range)*60000,now=Date.now();
    const points=history.filter(p=>now-p.t<=range);
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=window.devicePixelRatio||1;
    canvas.width=w*dpr;canvas.height=h*dpr;
    const ctx=canvas.getContext("2d");ctx.scale(dpr,dpr);
    const max=Math.max(10,...points.map(p=>p[key]||0));
    ctx.fillStyle="#bcc6e4";ctx.font="11px system-ui";ctx.fillText(max+" ms",6,13);
    let prev=null;
    for(const p of points){
      const x=w*(1-(now-p.t)/range), y=h-7-(h-27)*(p[key]||0)/max;
      if(p[key]==null){ctx.fillStyle="#b14945";ctx.fillRect(x,h-5,Math.max(2,w*4500/range),4);prev=null;continue;}
      ctx.strokeStyle=iColor(key);ctx.fillStyle=ctx.strokeStyle;ctx.lineWidth=2;
      if(prev && p.t-prev.t<10000){ctx.beginPath();ctx.moveTo(prev.x,prev.y);ctx.lineTo(x,y);ctx.stroke();}
      ctx.fillRect(x-1,y-1,2,2);prev={x,y,t:p.t};
    }
  }
}
function iColor(key){return key==="bridgeMs"?"#c1a1ff":"#80d8ff";}
function toolDetails(){
  const [id,name,website]=selectedEntry(), tool=info(id), conf=state?.settings.configs[id], test=tested(id);
  const link=website?'<a class="control" href="'+escape(website)+'" target="_blank" rel="noopener">'+(isModel()?"Provider account ↗":"Install / setup ↗")+'</a>':"";
  let content='<h2>'+escape(name)+'</h2><p>'+escape(tab==="CLI Connections"?"Command-line connection":group)+'</p>';
  if(isModel()){
    const d=formValues.get(id)||conf||{},local=["ollama","local","lmstudio"].includes(id),address=["azure","custom","ollama","local","lmstudio"].includes(id);
    content+='<p>Model connection for general chat. Packaged agents use their configured tools.</p><div class="form">'+
      (address?'<label>API base address<input id="base" placeholder="http://localhost:8080/v1" value="'+escape(d.base||(id==="ollama"?"http://127.0.0.1:11434/v1":""))+'"></label>':'')+
      '<label>Model or deployment ID<input id="model" list="models" value="'+escape(d.model||"")+'"></label><datalist id="models"></datalist>'+
      (!local&&id!=="bedrock"?'<label>API key · held for this helper session<input id="key" type="password" autocomplete="off"></label>':'')+
      (id==="bedrock"?'<p>Uses the AWS CLI account and region on this computer.</p>':'')+'</div><div class="actions">'+link+btn("Save configuration","configure",!state)+btn("Find models","models",!state||id==="bedrock")+'</div>';
  }else{
    const dash=dashTool(id,tab==="CLI Connections");
    content+='<div class="row"><span>Installation</span>'+flag(tool.installed??dash?.installed??null,tool.version||dash?.connectionType||"Detected","Missing","Check in tool")+'</div>';
    if(dash)content+='<div class="row"><span>Dashboard match</span>'+flag(dash.connected,dash.label||"Connected",dash.detail||"Not connected","Checking…")+'</div>';
    if(cliIds.includes(id))content+='<div class="row"><span>CLI sign-in</span>'+flag(tool.signedIn??(dash?.connected?true:null),"Signed in","Sign in needed","Not verified")+'</div>';
    content+='<div class="actions">'+link+(tool.bin||tool.installed?btn("Open "+name,"open",!state):"")+
      (["cursor","codex"].includes(id)?btn("Sign in","login",!tool.installed):"")+'</div>';
  }
  if(["codex","cursor"].includes(id)||isModel()){
    content+='<div class="row"><span>Last AI response</span>'+flag(test?true:null,test?new Date(test).toLocaleTimeString():"Verified","","Not tested")+'</div><div class="actions">'+
      btn(disabled(id)?"Connect to RuXt":"Disconnect from RuXt",disabled(id)?"connect":"disconnect",!state||!(tool.installed||conf))+
      btn("Test response & use","test",working||!state||disabled(id)||!(tool.version||conf),true)+'</div>';
  }
  if(!isModel())content+=recoveryButton(id,name);
  return content;
}
function catalogView(){
  const cli=tab==="CLI Connections",rows=cli?ruxtCatalog["CLI agents"]:ruxtCatalog[group];
  if(!rows.some(row=>row[0]===selected))selected=rows[0][0];
  const groups=cli?"":'<div class="groups" aria-label="Tool categories">'+categories.map(g=>'<button data-group="'+g+'" aria-pressed="'+(g===group)+'">'+g+'</button>').join("")+'</div>';
  return groups+'<div class="directory"><div class="panel choices">'+rows.map(([id,name])=>'<button class="choice" aria-pressed="'+(selected===id)+'" data-tool="'+id+'">'+escape(name)+'<span>'+ (active()===id&&tested(id)?"Active":info(id).installed?"Installed":state?.settings.configs[id]?"Configured":"")+'</span></button>').join("")+'</div><section class="panel details">'+toolDetails()+'</section></div>';
}
function reconnect(){
  if(!state) return home();
  const message=state.occupied?"Port "+dashboardPort+" is occupied or unresponsive. Check the app using it.":state.bridge?"The helper and dashboard are connected.":"The helper is connected. Start the dashboard bridge to reconnect.";
  return '<div class="stack"><section class="panel details"><h2>Local services</h2><p>'+message+'</p><div class="detected-path"><span>Active RuXt folder</span><code>'+escape(state.root||"")+'</code></div><div class="actions">'+btn("Start bridge","start",state.bridge||state.occupied||working)+btn("Open project folder","folder")+'</div>'+recoveryButton("codex","Codex")+recoveryButton("cursor","Cursor")+'</section>'+recoveryGuide()+'</div>';
}
function render(force=false){
  $("#title").textContent=toolbarItems[tabs.indexOf(tab)][0];
  if (!$("#tabs").childElementCount) {
    $("#tabs").innerHTML = toolbarItems.map(([label, path], i) =>
      '<button data-tab="'+tabs[i]+'"><span class="tab-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="'+path+'"/></svg></span>'+label+'</button>'
    ).join("");
  }
  for (const button of $("#tabs").children) button.setAttribute("aria-pressed", button.dataset.tab === tab);
  const badgeState=state?.ready?"ready":state?.bridge?"online":checked?"offline":"checking";
  $("#badge").dataset.state=badgeState;
  $("#badge").textContent=state?.ready?"Workspace ready":state?.bridge?"Bridge online":checked?(state?"Dashboard offline":httpPage?"Helper offline":helperSeen?"RuXt running":"Local setup"):"Checking connections…";
  const content=tab==="Home"?home():tab==="Reconnect RuXt"?reconnect():tab==="Live Monitor"?'<section class="panel details"><div class="bar"><h2>Server response times</h2><div class="push groups">'+[5,30,60].map(n=>btn(n+" min","range",minutes===n,false,n)).join("")+'</div></div>'+graphs(minutes)+'<p>Red marks indicate failed checks. Gaps indicate time without observations. Sampled every five seconds while this window is open.</p></section>':catalogView();
  // Polling must preserve unfinished credentials and keyboard focus.
  if(force || (content!==lastView && !$("#view input:focus") && !($("#key")?.value))) {
    $("#view").innerHTML=content;lastView=content;
  }
  draw();
}
function tell(text){$("#feedback").textContent=text;}
async function refresh(){
  if(checking)return;checking=true;
  const had=!!state;
  try{
    if(!httpPage){
      // A page opened from disk may only ask whether the helper is running.
      helperSeen=(await fetch(helperUrl+"status",{cache:"no-store",signal:AbortSignal.timeout(4000)}).catch(()=>null))?.ok===true;
      throw Error();
    }
    const res=await fetch("/control/status",{cache:"no-store",signal:AbortSignal.timeout(14000)});
    if(!res.ok)throw Error();state=await res.json();if(!state?.settings || typeof state.bridge!=="boolean" || typeof state.root!=="string")throw Error();
    lastRoot=state.root;
    try { localStorage.setItem("ruxt.lastRoot",lastRoot); } catch (_) {}
  }catch{state=null;}
  checked=true;checking=false;
  if(had&&!state)tell("Helper offline. Open Reconnect RuXt for setup instructions.");
  history.push({t:Date.now(),dashboardMs:state?.dashboardMs??null,bridgeMs:state?.bridgeMs??null});
  history=history.filter(p=>Date.now()-p.t<=3600000);
  if(state?.recovery?.running)tell(state.recovery.phase+" · "+state.recovery.tool);
  render();
}
async function perform(action,id){
  if(action==="refresh"){await refresh();tell(state?"Connections checked at "+new Date().toLocaleTimeString():"Helper offline. Open Reconnect RuXt for recovery.");return;}
  if(action==="goto"){goto(id);return;}
  if(action==="range"){minutes=Number(id);render();return;}
  if(action==="os"){recoveryOS=id;render();return;}
  if(action==="copy"||action==="command"){
    const source=action==="copy"?url:$("#command").textContent;
    try {await navigator.clipboard.writeText(source);tell("Copied to clipboard.");}
    catch {tell("Select the text and copy it with "+(isWindows()?"Ctrl+C.":"Command+C."));}
    return;
  }
  if(action==="folder-path"){
    if(!lastRoot){tell("The RuXt folder has not been detected yet.");return;}
    try { await navigator.clipboard.writeText(lastRoot);tell("RuXt folder path copied."); }
    catch { tell("Select the folder path and copy it manually."); }
    return;
  }
  if(action==="folder"&&!state){
    if(!lastRoot){tell("The RuXt folder has not been detected yet.");return;}
    const parts=lastRoot.replace(/\\/g,"/").split("/").filter(Boolean).map((part,index)=>index===0&&/^[A-Za-z]:$/.test(part)?part:encodeURIComponent(part));
    const target="file:///"+parts.join("/");
    const opened=window.open(target,"_blank","noopener");
    tell(opened?"RuXt folder opened. Continue in Finder or File Explorer.":"Copy the folder path and open it in Finder or File Explorer.");
    return;
  }
  if(working||!state)return;
  if(action==="recover"&&setupReason(id))return;
  if(action==="start"&&!confirm("Start the local RuXt bridge?"))return;
  const model=$("#model")?.value||"",base=$("#base")?.value||"",key=$("#key")?.value||"";
  working=true;
  tell(action==="test"?"Waiting for a real AI response…":"Working…");
  try{
    const res=await fetch("/control/action",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,id:id||selected,model,base,key})});
    const data=await res.json();if(!res.ok)throw Error(data.error||"Action failed.");
    if(action==="models"){$("#models").replaceChildren(...data.result.map(m=>new Option(m,m)));$("#model").focus();tell(data.result.length+" models available. Select a model and save.");}
    else {if(action==="configure"&&$("#key"))$("#key").value="";tell(data.result);await refresh();}
  }catch(error){tell(error.message);throw error;}finally{working=false;if(action!=="models")render();}
}
document.addEventListener("click",async event=>{
  const b=event.target.closest("button");if(!b||b.disabled)return;
  if(b.dataset.tab){goto(b.dataset.tab);return;}
  if(b.dataset.group){group=b.dataset.group;selected=ruxtCatalog[group][0][0];render(true);return;}
  if(b.dataset.tool){selected=b.dataset.tool;render(true);return;}
  if(b.dataset.action)try{await perform(b.dataset.action,b.dataset.value);}catch(e){tell(e.message);}
});
$("#tabs").addEventListener("keydown", event => {
  const current = tabs.indexOf(event.target.dataset.tab);
  if (current < 0) return;
  let index = current;
  switch (event.key) {
    case "ArrowRight": index = (current + 1) % tabs.length; break;
    case "ArrowLeft": index = (current + tabs.length - 1) % tabs.length; break;
    case "Home": index = 0; break;
    case "End": index = tabs.length - 1; break;
    default: return;
  }
  event.preventDefault();
  goto(tabs[index]);
  $("#tabs").children[index].focus();
});
document.addEventListener("input",()=>{if($("#model"))formValues.set(selected,{base:$("#base")?.value,model:$("#model").value});});
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferredInstall=e;$("#install").hidden=false;});
$("#install").onclick=async()=>{if(deferredInstall)await deferredInstall.prompt();deferredInstall=null;$("#install").hidden=true;};
if(httpPage && "serviceWorker" in navigator)navigator.serviceWorker.register("./sw.js").catch(()=>{});
window.addEventListener("resize",draw);
render();refresh().then(()=>tell(state?"Connected to the RuXt helper.":helperSeen?"The RuXt helper is running.":"Helper offline. Open Reconnect RuXt for setup instructions."));
setInterval(refresh,5000);
