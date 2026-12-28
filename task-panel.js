const $=s=>document.querySelector(s)
const active=t=>t.busy??['工作中','停止中'].includes(t.status)
export function taskPanel(change,seatName){
 const picker=$('#deskAgent'),workspace=$('#workspace'),input=$('aside textarea'),rows=$('#taskRows')
 const owned=new Map(),external=new Map(),projects=new Map(),drafts=new Map(),pending=new Set()
 let selected='',providers={},online=false,lead='',lastRows='',view='log'
 const get=id=>owned.get(id)||external.get(id)
 const all=()=>[...owned.values(),...external.values()]
 const project=()=>get(selected)?.project||projects.get(workspace.value)?.project
 function select(id=''){
  if(selected!==id){
   drafts.set(selected,input.value)
   selected=id
   input.value=drafts.get(id)||''
   view='log'
   $('#error').textContent=''
  }
  render()
  rows.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'})
 }
 function list(){
  const groups=new Map()
  for(const t of all()){
   const key=t.project.key
   if(!groups.has(key))groups.set(key,[])
   groups.get(key).push(t)
  }
  const entries=[]
  for(const [key,tasks] of groups){
   const p=tasks[0].project
   const duplicate=[...groups.values()].filter(ts=>ts[0].project.name===p.name).length>1
   entries.push([null,p.name+(duplicate?' · '+key.slice(0,5):'')+'　 /　'+tasks.filter(active).length+' 运行中',p.cwd])
   for(const t of tasks){
    const origin=t.number?'#'+t.number:t.control?'联动':'只读'
    const label=t.title||t.model||'本机外部会话'
    const seat=t.id===lead?'Alex':seatName(t.id)
    entries.push([t.id,origin+' '+t.provider,(seat?seat+' · ':'')+label,t.status+(t.queued?' +'+t.queued:''),active(t)])
   }
  }
  const token=JSON.stringify(entries)
  if(lastRows!==token){
   const top=rows.scrollTop
   lastRows=token
   rows.replaceChildren(...entries.map(([id,title,detail,status,busy])=>{
    if(!id){
     const label=document.createElement('small')
     label.textContent=title;label.title=detail||title
     return label
    }
    const b=document.createElement('button')
    b.dataset.task=id;b.classList.toggle('running',busy)
    for(const text of [title,detail,status]){
     const span=document.createElement('span');span.textContent=text;b.append(span)
    }
    b.title=detail;b.onclick=()=>select(id)
    return b
   }))
   rows.scrollTop=top
  }
  for(const b of rows.querySelectorAll('button'))b.setAttribute('aria-pressed',String(selected===b.dataset.task))
 }
 function render(){
  list()
  const task=get(selected),newTask=!selected,readOnly=!newTask&&!task?.number&&!task?.control
  const working=task?.status==='工作中',busy=task&&active(task)
  const disabled=!online||pending.has(selected)
  const name=task?.provider||picker.value
  const available=providers[name]
  const queued=task?.number&&name!=='Codex'
  $('#taskCount').textContent=all().filter(active).length+' 运行中'
  $('#dispatch').hidden=!newTask
  $('#run').hidden=!newTask
  $('#run').disabled=disabled||!available||!workspace.value
  $('#steer').hidden=newTask||readOnly
  $('#steer').disabled=disabled||busy&&!working||working&&task?.canSteer===false
  $('#steer').textContent=working&&queued?'排队追加':'追加指令'
  $('#stop').hidden=!busy||readOnly
  $('#stop').disabled=disabled||!working
  $('#resume').hidden=newTask||readOnly||busy
  $('#resume').disabled=disabled
  $('#closeTask').hidden=!task?.number||busy
  $('#closeTask').disabled=disabled
  input.hidden=$('#urge').hidden=readOnly
  input.placeholder=newTask?'输入新任务。可并行派发给多名 Agent。':working&&queued?'当前轮结束后，按顺序处理补充要求。':'补充当前会话的要求，或点继续发送「继续干活」。'
  $('#taskTitle').textContent=newTask?'':task?(task.provider+'　/　'+(task.title||'外部会话')+' · '+task.status):'会话已离线，请重新选择'
  $('#path').textContent=project()?.cwd||task?.project.name||''
  $('#agentInfo').textContent=readOnly?'仅同步本机状态，原客户端未提供控制连接。':
   task?.control?'通过本机 Codex 控制连接操作原会话。对话内容保留在原客户端。':
   !available?'未检测到 '+name+'，请检查本机 CLI 或 API 配置。':
   ({Codex:'可在执行中追加指令，中断后可继续。',Claude:'使用本机 Claude 会话，执行中追加的指令将排队。',Antigravity:'使用本机 agy，按会话 ID 继续。没有 ID 时使用近期记录。',DeepSeek:'仅向 DeepSeek 发送此会话文字，按账户计费，无文件操作。'})[name]
  $('#taskTabs').hidden=$('aside pre').hidden=!task?.number
  $('#log').classList.toggle('active',view==='log')
  $('#diff').classList.toggle('active',view==='diff')
  const out=$('aside pre')
  const content=task?.[view]||(view==='diff'?'任务结束后显示整个项目的 Git 改动。':'等待输出')
  if(out.textContent!==content){
   out.textContent=content
   if(view==='log')out.scrollTop=out.scrollHeight
  }
  const ws=projects.get(task?.project.key)
  const image=ws?.image,source=ws?.source
  $('#output').hidden=!task?.number||(!image&&!source&&!task?.answer)
  $('#output').textContent=image||source?'项目文件 · '+(image||source).name:'本轮回复'
  $('#result').hidden=!image
  if(image&&$('#result').getAttribute('src')!==image.url)$('#result').src=image.url
  if(!image)$('#result').removeAttribute('src')
  $('#content').textContent=source?.body||task?.answer||''
 }
 function sync(){
  const home=projects.values().next().value
  const tasks=[...owned.values()]
  const local=tasks.filter(t=>t.project.key===home?.project.key)
  const current=local.find(t=>t.id===lead&&active(t))||local.find(active)||local.at(-1)
  lead=current?.id||''
  const state={status:'待命',...home,...current,providers,conversation:lead,cwd:home?.project.cwd}
  change({online,state,workspaces:[...projects.values()],local:home?.project,
   agents:all().filter(t=>active(t)&&t.id!==lead).map(({id,project,provider,model,title,number,control})=>({id,project,provider,model,title,number,control})),
   count:all().filter(active).length})
  render()
 }
 let pollVersion=0
 async function scan(){
  const v=++pollVersion
  try{
   const r=await fetch('/activity',{cache:'no-store'})
   if(!r.ok)throw Error()
   const data=await r.json()
   if(v!==pollVersion)return
   external.clear()
   for(const a of data.agents)external.set(a.id,a)
   sync()
  }catch{
   if(v===pollVersion){external.clear();sync()}
  }
 }
 async function send(action,id=selected,text=''){
  const task=get(id),create=action==='run'
  if(!online||pending.has(id))throw Error('服务未连接或操作正在进行')
  if(!create&&(!task||!task.number&&!task.control))throw Error('此会话不可控制')
  const path=create?'/run/'+workspace.value+'/'+picker.value:'/'+action+'/'+id+'/'+(task.round||task.version)
  pending.add(id);render()
  try{
   const r=await fetch(path,{method:'POST',headers:{'Content-Type':'text/plain'},body:text})
   const result=await r.text()
   if(!r.ok)throw Error(result||'操作失败')
   if(task?.control)await scan()
   return result
  }finally{pending.delete(id);render()}
 }
 for(const action of ['run','steer','stop','resume','closeTask'])$('#'+action).onclick=async()=>{
  const id=selected,typed=input.value,needsText=['run','steer'].includes(action)
  if(needsText&&!typed.trim())return input.focus()
  $('#error').textContent=''
  try{
   const key=await send(({resume:'continue',closeTask:'close'})[action]||action,id,needsText?typed:'')
   if(needsText&&selected===id&&input.value===typed)input.value=''
   if(selected===id){
    if(action==='closeTask'){select();drafts.delete(id)}
    else if(action==='run')select(key)
    else{view='log';render()}
   }
  }catch(e){$('#error').textContent=e.message}
 }
 $('#newTask').onclick=()=>{select();input.focus()}
 picker.onchange=workspace.onchange=render
 for(const id of ['log','diff'])$('#'+id).onclick=()=>{view=id;render()}
 const events=new EventSource('/events')
 events.onmessage=e=>{
  const packet=JSON.parse(e.data)
  online=true
  if(packet.tasks){
   projects.clear();owned.clear();providers=packet.providers
   for(const t of packet.tasks)owned.set(t.id,t)
   for(const w of packet.workspaces)projects.set(w.project.key,w)
   const old=workspace.value
   workspace.replaceChildren(...packet.workspaces.map(({project:p})=>{
    const opt=new Option(p.name+(packet.workspaces.filter(w=>w.project.name===p.name).length>1?' · '+p.key.slice(0,5):''),p.key)
    opt.title=p.cwd;return opt
   }))
   if(projects.has(old))workspace.value=old
   if(!providers[picker.value])picker.value=Object.keys(providers).find(k=>providers[k])||'Codex'
   for(const o of picker.options)o.textContent=(o.value==='DeepSeek'?'DS · DeepSeek':o.value)+(providers[o.value]?'':' · 未检测到')
   if(!selected&&!input.value&&packet.tasks.length)select((packet.tasks.find(active)||packet.tasks.at(-1)).id)
   scan()
  }
  if(packet.workspace)projects.set(packet.workspace.project.key,packet.workspace)
  if(packet.task)owned.set(packet.task.id,packet.task)
  if(packet.removed){owned.delete(packet.removed);drafts.delete(packet.removed)}
  sync()
 }
 events.onerror=()=>{online=false;sync()}
 setInterval(scan,5000)
 render()
 return {select,project,get,send,lead:()=>lead,projects:()=>[...projects.values()].map(w=>w.project)}
}
