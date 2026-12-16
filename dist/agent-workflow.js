/* Optional, package-driven action UI. Load from /agent-workflow.js. */
(() => {
  const element = (tag, text) => { const el=document.createElement(tag); if(text)el.textContent=text; return el; };
  async function request(url, body) {
    const response=await fetch(url, body===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const value=await response.json(); if(!response.ok)throw Error(value.error || 'Request failed'); return value;
  }
  window.RuxtWorkflow = class {
    constructor({agentId, projectId, container, onComplete=()=>{}, onStatus=()=>{}}) {
      this.agent=agentId; this.project=projectId; this.container=container; this.onComplete=onComplete; this.onStatus=onStatus;
      this.api=`/api/agent/${encodeURIComponent(agentId)}/workflow`; this.task=null; this.busy=false; this.disposed=false;
    }
    async init() {
      this.spec=await request(this.api);
      const history=await request(`/api/tasks?agent=${encodeURIComponent(this.agent)}&project=${encodeURIComponent(this.project||'')}&limit=20`);
      const latest=history.filter(t=>t.agent===this.agent && t.projectId===this.project).sort((a,b)=>b.createdAt-a.createdAt)[0];
      if(latest){this.task=latest;this.busy=!latest.done && !['completed','failed','cancelled','interrupted'].includes(latest.status);}
      this.render();if(this.busy)this.watch(latest.id);return this;
    }
    setTask(task) {
      if(task && (task.agent!==this.agent || task.projectId!==this.project))throw Error('Task belongs to a different project');
      this.task=task;this.render();
    }
    render() {
      this.container.replaceChildren();
      const task=this.task; const completed=task?.status==='completed';
      const origin=this.spec?.actions.find(a=>a.id===(task?.workflowActionId || task?.prompt?.match(/^Package workflow action: ([a-z][a-z0-9_-]*)\./)?.[1]));
      for(const action of this.spec?.actions || []) {
        if(this.busy || action.when !== (completed?'completed':'initial') || (completed && origin?.next && !origin.next.includes(action.id)))continue;
        const button=element('button',action.label);button.type='button';button.className='ruxt-workflow-action';
        button.onclick=()=>this.open(action);this.container.append(button);
      }
      if(this.busy && task?.id) {
        const stop=element('button','Stop');stop.type='button';stop.onclick=async()=>{try{await request(`/api/tasks/${encodeURIComponent(task.id)}/cancel`,{});}catch(e){this.onStatus(e.message);}};
        this.container.append(stop);
      }
      if(completed && !this.busy) {
        const label=element('label','Rate this result '), select=element('select');select.append(new Option('Choose rating',''));
        for(let i=1;i<=5;i++)select.append(new Option('★'.repeat(i),String(i)));
        select.setAttribute('aria-label','Rate this result from 1 to 5');
        select.onchange=async()=>{if(!select.value)return;try{await request(`/api/agents/${encodeURIComponent(this.agent)}/feedback`,{taskId:task.id,projectId:this.project,rating:Number(select.value),reviewerType:'user',comment:'User rated workflow delivery'});this.onStatus('Rating saved');}catch(e){this.onStatus(e.message);}};
        label.append(select);this.container.append(label);
      }
    }
    open(action) {
      if(this.busy)return;
      const dialog=element('dialog'),form=element('form'),fields={};form.append(element('h2',action.label));
      if(action.description)form.append(element('p',action.description));
      for(const f of action.inputs || []) {
        const label=element('label',f.label || f.id),input=element(f.type==='textarea'?'textarea':'input');
        if(input.tagName==='INPUT')input.type=f.type==='secret'?'password':'text';
        input.required=Boolean(f.required);input.autocomplete='off';label.style.display='block';input.style.display='block';fields[f.id]=input;label.append(input);form.append(label);
      }
      if((action.inputs || []).some(f=>f.type==='secret'))form.append(element('p','Connection details are saved in a private local environment file. They are not added to chat or memory; local execution tools can access that file.'));
      const error=element('p');error.setAttribute('role','alert');form.append(error);
      const submit=element('button','Continue');submit.type='submit';const cancel=element('button','Cancel');cancel.type='button';cancel.onclick=()=>dialog.close();form.append(submit,cancel);
      dialog.append(form);document.body.append(dialog);dialog.onclose=()=>dialog.remove();
      form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;try{
        const task=await request(this.api+'/run',{actionId:action.id,projectId:this.project,previousTaskId:this.task?.status==='completed'?this.task.id:null,inputs:Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value]))});
        for(const field of Object.values(fields))field.value='';dialog.close();this.task=task;this.busy=true;this.render();this.watch(task.id);
      }catch(e){error.textContent=e.message;submit.disabled=false;}};
      dialog.showModal();
    }
    async watch(id) {
      while(!this.disposed && this.task?.id===id) {
        try {
          const tasks=await request(`/api/tasks?id=${encodeURIComponent(id)}`);const task=tasks.find(t=>t.id===id);
          if(task) {
            this.task=task;this.onStatus(task.lastStatus || task.status);
            if(task.done || ['completed','failed','cancelled','interrupted'].includes(task.status)) {this.busy=false;this.render();await this.onComplete(task);return;}
          }
        }catch(e){this.onStatus('Reconnecting: '+e.message);}
        await new Promise(resolve=>setTimeout(resolve,2000));
      }
    }
    dispose(){this.disposed=true;}
  };
})();
