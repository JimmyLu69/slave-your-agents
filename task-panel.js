const $=s=>document.querySelector(s)
const active=t=>t.busy??['工作中','停止中'].includes(t.status)
const stageNames={think:'思考中',code:'编辑代码',image:'生成图片',review:'查看图片',test:'运行测试',read:'查阅资料',terminal:'执行命令',reply:'正在回复',work:'工作中',wait:'等待确认',error:'出错',done:'本轮结束',report:'本轮汇报',idle:'待命',stop:'已停止',stopping:'停止中',conflict:'多个来源'}
export function phaseOf(t){
 if(!t)return 'idle'
 const terminal={'等待确认':'wait','多个来源':'conflict','出错':'error','已完成':'done','已停止':'stop','停止中':'stopping'}
 if(Object.hasOwn(terminal,t.status))return terminal[t.status]
 if(!active(t))return 'idle'
 return ['think','code','image','review','test','read','terminal','reply'].includes(t.stage)?t.stage:t.stream?'reply':'work'
}
export function phaseName(t){return stageNames[t?.behavior||phaseOf(t)]}
// Status history follows the conversation, including when it changes seats.
// A loaded archive is not a new completion, and an idle/disconnected worker
// does not imply success. Keep reports readable beyond the brief gesture.
export function workHistory(){
 const seen=new Map(),alerts=new Map()
 function update(tasks,now){
  const current=new Set()
  for(const t of tasks){
   const phase=phaseOf(t),old=seen.get(t.id)
   current.add(t.id)
   if(!old||old.phase!==phase){
    alerts.delete(t.id)
    const done=phase==='done'&&old?.running
    if(done||phase==='wait'||phase==='error')alerts.set(t.id,{phase,until:done?now+24000:Infinity})
    seen.set(t.id,{phase,running:!!active(t)&&phase!=='stopping',report:done?now+8500:0})
   }
   t.behavior=seen.get(t.id).report>now?'report':phase
   if(alerts.get(t.id)?.until<=now)alerts.delete(t.id)
  }
  for(const id of seen.keys())if(!current.has(id)){seen.delete(id);alerts.delete(id)}
  return [...alerts].sort((a,b)=>Number(a[1].phase==='done')-Number(b[1].phase==='done')).map(([id])=>id)
 }
 return {update,dismiss:id=>alerts.delete(id)}
}
function iconFor(node,provider){
 const id=({Codex:'code',DeepSeek:'wave',Claude:'spark',Antigravity:'orbit'})[provider]||(provider?'code':'plus')
 if(node.dataset.symbol===id)return
 node.dataset.symbol=id
 const ns='http://www.w3.org/2000/svg'
 const svg=document.createElementNS(ns,'svg'),use=document.createElementNS(ns,'use')
 svg.setAttribute('class','ico')
 svg.setAttribute('aria-hidden','true')
 use.setAttribute('href','#i-'+id)
 svg.append(use);node.replaceChildren(svg)
}
export function taskPanel(change,seatName){
 const picker=$('#deskAgent'),workspace=$('#workspace'),input=$('aside textarea'),rows=$('#taskRows')
 const owned=new Map(),external=new Map(),projects=new Map(),drafts=new Map(),pending=new Set()
 let selected='',providers={},online=false,lead='',lastRows='',view='messages'
 const get=id=>owned.get(id)||external.get(id)
 const all=()=>[...owned.values(),...external.values()]
 const project=()=>get(selected)?.project||projects.get(workspace.value)?.project
 function select(id=''){
  if(selected!==id){
   drafts.set(selected,input.value)
   selected=id
   input.value=drafts.get(id)||''
   view='messages'
   $('#error').textContent=''
  }
  render()
  rows.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'})
 }
 const feedback=new Map()
 let filter='all',firstScan=true,transcriptKey='',lastSelection='',syncProblem=false
 const group=t=>['等待确认','出错','多个来源'].includes(t.status)?'issue':active(t)?'work':'idle'
 const shortTime=at=>at?new Date(at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}):''
 const who=t=>t.id===lead?'Alex':seatName(t.id)
 const brief=t=>t.current||t.title||t.messages?.findLast(m=>m.text)?.text||t.answer||'此会话未提供正文'
 const mode=t=>t.number?'#'+t.number:t.mode==='editor'?'编辑器':t.desktopStop?'桌面':t.mode==='queue'?'队列':t.mode==='background'?'后台':t.control?'联动':'只读'
 const element=(name,cls,value)=>{
  const el=document.createElement(name)
  if(cls)el.className=cls
  if(value!=null)el.textContent=value
  return el
 }
 function list(){
  const items=all(),groups=new Map(),counts={all:items.length,work:0,idle:0,issue:0}
  const query=$('#agentSearch').value.trim().toLowerCase()
  for(const t of items){
   const kind=group(t)
   counts[kind]++
   if(filter!=='all'&&kind!==filter)continue
   if(query&&![t.provider,t.project.name,t.model,t.ref,who(t),brief(t),t.answer,...(t.messages||[]).map(m=>m.text)].some(v=>v?.toLowerCase().includes(query)))continue
   if(!groups.has(t.project.key))groups.set(t.project.key,[])
   groups.get(t.project.key).push(t)
  }
  for(const b of document.querySelectorAll('#filters button')){
   const key=b.dataset.status
   b.textContent=({all:'全部',work:'工作中',idle:'空闲',issue:'需关注'})[key]+' '+counts[key]
   b.setAttribute('aria-pressed',String(key===filter))
  }
  $('#taskCount').textContent=!online?'服务离线':syncProblem?'外部会话同步失败':items.length+' 个会话　'+counts.work+' 工作中'+(counts.issue?'　'+counts.issue+' 需关注':'')
  const entries=[]
  for(const [key,tasks] of groups){
   const p=tasks[0].project
   const duplicate=[...groups.values()].filter(ts=>ts[0].project.name===p.name).length>1
   entries.push([null,p.name+(duplicate?' · '+key.slice(0,5):''),p.cwd,tasks.length])
   for(const t of tasks){
    const seat=who(t)
    const tag=[t.provider,mode(t),t.ref].filter(Boolean).join(' · ')
    entries.push([t.id,t.provider,brief(t).replace(/\s+/g,' ').slice(0,150),phaseName(t)+(t.queued?' +'+t.queued:''),tag,shortTime(t.updatedAt||t.startedAt),group(t),seat])
   }
  }
  const token=JSON.stringify(entries)+String(!!items.length)
  if(lastRows!==token){
   const top=rows.scrollTop
   lastRows=token
   rows.replaceChildren(...entries.map(([id,title,detail,status,tag,time,kind,seat])=>{
    if(!id){
     const label=element('small','projectTitle','')
     label.append(element('span','',title),element('em','',status))
     label.title=detail||title
     return label
    }
    const b=element('button',kind==='work'?'running':'')
    b.dataset.task=id;b.classList.toggle('problem',kind==='issue')
    const line=element('span','agentLine'),icon=element('span','agentIcon','')
    iconFor(icon,title)
    line.append(icon,element('strong','',seat||title),element('span','health',status))
    const meta=element('span','taskMeta')
    meta.append(element('span','',tag),element('time','',time))
    b.append(line,element('span','taskAbstract',detail),meta)
    b.title=detail;b.onclick=()=>select(id)
    return b
   }))
   if(!entries.length)rows.append(element('small','',items.length?'没有匹配的会话':'暂无会话'))
   rows.scrollTop=top
  }
  for(const b of rows.querySelectorAll('button'))b.setAttribute('aria-pressed',String(selected===b.dataset.task))
 }
 function transcript(task){
  const out=$('aside pre')
  out.hidden=$('#taskTabs').hidden=!task
  $('#emptyTask').hidden=!!task
  $('#log').hidden=$('#diff').hidden=$('#inspectAlex').hidden=!task?.number
  if(!task){transcriptKey='';lastSelection='';out.replaceChildren();return}
  for(const tab of ['messages','log','diff'])$('#'+tab).classList.toggle('active',view===tab)
  const messages=[...(task.messages||[])]
  if(task.stream)messages.push({role:'assistant',text:task.stream,at:task.updatedAt})
  if(!messages.length&&task.answer)messages.push({role:'assistant',text:task.answer})
  const content=view==='messages'?messages:task[view]||(view==='diff'?'任务结束后显示整个项目的 Git 改动。':'等待输出')
  const signature=JSON.stringify([task.id,view,content])
  if(signature===transcriptKey)return
  const reset=lastSelection!==selected+view
  const follow=reset||out.scrollHeight-out.scrollTop-out.clientHeight<75
  const scroll=out.scrollTop
  lastSelection=selected+view
  transcriptKey=signature
  out.classList.toggle('code',view!=='messages')
  if(view!=='messages')out.textContent=content
  else if(!messages.length)out.textContent=task.title||'当前连接只提供运行状态，未提供会话正文。'
  else out.replaceChildren(...messages.map(m=>{
   const user=m.role==='user'
   const line=element('span','bubble '+(user?'user':'assistant'))
   const byline=element('small','',user?'你':task.provider)
   byline.append(element('time','',shortTime(m.at)))
   line.append(byline)
   if(m.text)line.append(element('span','',m.text))
   if(m.image){
    const img=element('img')
    img.alt='会话图片';img.loading='lazy';img.src=m.image.url
    img.onclick=()=>showImage(m.image,m.text)
    img.onload=()=>{if(follow&&out.contains(img))out.scrollTop=out.scrollHeight}
    line.append(img)
   }
   return line
  }))
  out.scrollTop=follow&&view!=='diff'?out.scrollHeight:reset?0:scroll
 }
 function showImage(image,text){
  const img=$('#result')
  img.hidden=!image
  if(image)img.src=image.url
  else img.removeAttribute('src')
  $('#content').textContent=text||''
  $('#viewer').showModal()
 }
 function render(){
  list()
  const task=get(selected),newTask=!selected,readOnly=!newTask&&!task?.number&&!task?.control
  const working=task?.status==='工作中',busy=task&&active(task)
  const disabled=!online||pending.has(selected)
  const name=task?.provider||picker.value
  const available=providers[name]
  const queueOnly=task?.mode==='queue',background=task?.mode==='background'
  const queued=queueOnly||task?.mode==='editor'||task?.number&&name!=='Codex'
  $('#dispatch').hidden=!newTask
  $('#run').hidden=!newTask
  $('#run').disabled=disabled||!available||!workspace.value
  $('#steer').hidden=newTask||readOnly||!!task?.stopOnly
  $('#steer').disabled=disabled||busy&&(!working||task?.canSteer===false)
  $('#steer').textContent=(queueOnly||working&&queued)?'排队追加':background&&busy?'中断并追加':'发送消息'
  $('#stop').hidden=queueOnly&&!task?.desktopStop||readOnly||!(busy||task?.worker)
  $('#stop').textContent=task?.desktopStop&&pending.has(selected)?'处理中…':'中断'
  $('#openDesktop').hidden=!queueOnly||!task?.desktop||!busy||readOnly
  $('#openDesktop').disabled=disabled
  $('#stop').disabled=disabled||!working&&!task?.worker&&task?.status!=='等待确认'
  $('#resume').hidden=newTask||readOnly||busy
  $('#resume').textContent=queueOnly?'排队继续':'继续'
  $('#resume').disabled=disabled
  $('#closeTask').hidden=!task?.number||busy
  $('#closeTask').disabled=disabled
  input.hidden=readOnly||!!task?.stopOnly
  $('#urge').hidden=input.hidden||newTask
  input.placeholder=readOnly?'':newTask?'写下要交给 '+name+' 的任务…':working&&queued?'追加指令，将在本轮结束后发送…':'给 '+(who(task)||name)+' 发消息…'
  $('#taskTitle').textContent=task?who(task)||task.provider:newTask?'新任务':'会话已离线'
  const phase=$('#taskPhase')
  phase.hidden=!task
  phase.textContent=task?phaseName(task):''
  phase.dataset.kind=task?group(task):''
  iconFor($('#taskIcon'),task?.provider)
  $('#taskIcon').hidden=!task&&!newTask
  $('#emptyTask span').textContent=newTask?'选择项目和 Agent，在下方写下任务。':'请从左侧选择其他会话。'
  $('.sendHint').hidden=input.hidden
  $('.sendHint').textContent=(/Mac/.test(navigator.platform)?'⌘':'Ctrl')+' ↵'
  const path=task?[task.project.name,task.provider,task.model!==name?task.model:null,mode(task),task.ref].filter(Boolean).join('  /  '):newTask?project()?.cwd:''
  $('#path').textContent=path||''
  $('#path').title=task?.project.cwd||path||''
  $('#composer').hidden=readOnly
  const note=feedback.get(selected)
  if(note&&task?.messages){
   const i=task.messages.findLastIndex(m=>m.role==='user'&&m.at>=note.at-1500&&m.text?.trim()===note.text.trim())
   if(i>=0)note.label=task.messages.slice(i+1).some(m=>m.role==='assistant')?'收到回复 · '+shortTime(task.messages.at(-1).at):'原会话已收到 · '+shortTime(task.messages[i].at)
  }
  $('#receipt').textContent=note?.label||''
  $('#agentInfo').textContent=!task&&!newTask?'':readOnly?'只读会话，请在原客户端操作。':
   task?.desktopStop?'追加指令会排队。中断只针对当前轮次，收到中断记录后才会更新状态。':
   queueOnly&&task.desktop&&busy?'桌面端未开放中断接口。可排队追加，或打开原会话手动停止。':
   queueOnly?'发送到原线程的队列。若原客户端已关闭，需在 Codex 中重新打开该会话。':
   background?(task.canSteer===false?'请在原客户端处理权限确认。':'使用 Claude Code 后台会话。追加或继续会先停止原进程，再用同一会话 ID 接续，回复在 Claude 中。'):
   task?.mode==='editor'?'通过 ACP 操作编辑器的原会话。执行中追加会排队，中断会清空待执行指令。':
   task?.mode==='opencode'?'向本机 OpenCode 服务的原会话发送请求，执行进度和回复见原客户端。':
   task?.control?'消息会直接发到原 Codex 会话。':
   !available?'未检测到 '+name+'，请检查本机 CLI 或 API 配置。':
   ({Codex:'可在执行中追加指令，中断后可继续。',Claude:'使用本机 Claude 会话，执行中追加的指令将排队。',Antigravity:'使用本机 agy，按会话 ID 继续。没有 ID 时使用近期记录。',DeepSeek:'仅向 DeepSeek 发送此会话文字，按账户计费，无文件操作。'})[name]||'通过本机 ACP 会话执行。运行中追加将排队，需额外授权的工具请求会被取消。'
  transcript(task)
  const image=task?.image
  $('#output').hidden=!image
  $('#output').textContent=image?'查看会话图片 ↗':''
  $('#output').onclick=()=>showImage(image,task?.answer||'')
 }
 const history=workHistory(),inbox=$('#officeReports')
 let noticeKey=''
 function reports(ids){
  const items=ids.slice(0,3).map(id=>{
   const task=get(id),phase=phaseOf(task)
   const headline=(who(task)||task.provider)+' · '+task.project.name
   const last=task.messages?.at(-1)
   const detail=phase==='done'?task.answer||(last?.role==='assistant'&&last.text)||'查看本轮产出':
    phase==='wait'?'请在原客户端确认':'查看会话与错误信息'
   return [id,phase,headline,detail.replace(/\s+/g,' ').slice(0,98)]
  })
  const token=JSON.stringify([items,ids.length])
  if(token===noticeKey)return
  noticeKey=token
  inbox.replaceChildren()
  for(const [id,phase,headline,detail] of items){
   const card=element('div',phase),open=element('button','reportOpen',''),close=element('button','reportDismiss','×')
   open.append(element('b','',stageNames[phase]),element('strong','',headline),element('span','',detail))
   open.onclick=()=>{
    if(!get(id))return
    $('#agentSearch').value='';filter='all'
    $('#state').click();select(id)
    history.dismiss(id);sync()
   }
   if(!inbox.childElementCount)open.append(element('kbd','','J'))
   close.setAttribute('aria-label','收起提醒')
   close.onclick=()=>{history.dismiss(id);sync()}
   card.append(open,close);inbox.append(card)
  }
  if(ids.length>3)inbox.append(element('small','','另有 '+(ids.length-3)+' 条提醒'))
 }
 function sync(){
  const notices=history.update(all(),performance.now())
  const home=projects.values().next().value
  const tasks=[...owned.values()]
  const local=tasks.filter(t=>t.project.key===home?.project.key)
  const current=local.find(t=>t.id===lead&&active(t))||local.find(active)||local.at(-1)
  // The centre seat belongs to a real session even when all jobs are external.
  const fallback=!current?(all().find(t=>t.id===lead)||all().find(active)||all()[0]):null
  lead=current?.id||fallback?.id||''
  const state={status:'待命',...home,...(current||fallback),image:(current||fallback)?.image,source:(current||fallback)?.source,providers,conversation:lead,cwd:home?.project.cwd}
  change({online,state,workspaces:[...projects.values()],local:home?.project,
   agents:all().filter(t=>t.id!==lead).sort((a,b)=>Number(active(b))-Number(active(a)))
    .map(t=>({id:t.id,project:t.project,provider:t.provider,model:t.model,title:t.current||t.title,number:t.number,
     control:t.control&&!t.stopOnly,busy:active(t),status:t.status,reporting:t.behavior==='report'})),
   total:all().length,count:all().filter(t=>group(t)==='work').length,issues:all().filter(t=>group(t)==='issue').length})
  reports(notices)
  render()
 }
 let pollVersion=0,scanning=0
 async function scan(){
  scanning++
  const v=++pollVersion
  try{
   const r=await fetch('/activity',{cache:'no-store'})
   if(!r.ok)throw Error()
   const data=await r.json()
   if(v!==pollVersion)return
   syncProblem=false
   external.clear()
   for(const a of data.agents)external.set(a.id,a)
   if(firstScan&&!selected&&!input.value&&!owned.size&&data.agents.length)select((data.agents.find(active)||data.agents[0]).id)
   firstScan=false
   sync()
  }catch{
   if(v===pollVersion){syncProblem=true;external.clear();sync()}
  }finally{scanning--}
 }
 async function send(action,id=selected,text=''){
  const task=get(id),create=action==='run'
  if(!online||pending.has(id))throw Error('服务未连接或操作正在进行')
  if(!create&&(!task||!task.number&&!task.control))throw Error('此会话不可控制')
  let path=create?'/run/'+workspace.value+'/'+picker.value:'/'+action+'/'+id+'/'+(task.round||task.version)
  const sentAt=Date.now()
  pending.add(id);render()
  try{
   if(task?.turnKey&&action==='steer'&&active(task)){
    // An answer may have arrived since the last poll. Only follow the
    // busy -> idle transition of that exact turn, never a new turn.
    await scan()
    const current=get(id)
    if(current?.control&&current.turnKey===task.turnKey&&!active(current))path='/steer/'+id+'/'+current.version
   }
   const r=await fetch(path,{method:'POST',headers:{'Content-Type':'text/plain'},body:text})
   const result=await r.text()
   if(!r.ok){
    if(task?.control&&r.status===409)await scan()
    throw Error(result||'操作失败')
   }
   if(action==='open')return result
   if(!create){
    if(action==='steer'||action==='continue')feedback.set(id,{at:sentAt,text:action==='continue'?'继续干活':text,label:task.mode==='queue'?'已入队 · 等待原会话接收':active(task)&&task.number&&task.provider!=='Codex'?'已排队 · 本轮结束后发送':'已发送 · '+shortTime(sentAt)})
    else feedback.delete(id)
   }
   if(task?.control){
    await scan()
    if(task.mode!=='queue')for(const delay of [450,1400,2700])setTimeout(()=>{
     if(selected===id&&online&&!pending.has(id))scan()
    },delay)
   }
   return result
  }finally{pending.delete(id);render()}
 }
 $('#openDesktop').onclick=async()=>{
  const id=selected
  try{
   const url=await send('open',id)
   if(selected===id&&/^codex:\/\/threads\/[a-f0-9-]{36}$/i.test(url))location.href=url
  }catch(e){$('#error').textContent=e.message}
 }
 for(const action of ['run','steer','stop','resume','closeTask'])$('#'+action).onclick=async()=>{
  const id=selected,typed=input.value,needsText=['run','steer'].includes(action)
  if(needsText&&!typed.trim())return input.focus()
  $('#error').textContent=''
  try{
   const key=await send(({resume:'continue',closeTask:'close'})[action]||action,id,needsText?typed:'')
   if(needsText&&drafts.get(id)===typed)drafts.delete(id)
   if(needsText&&selected===id&&input.value===typed)input.value=''
   if(selected===id){
    if(action==='closeTask'){select();drafts.delete(id)}
    else if(action==='run')select(key)
    else{view='messages';render()}
   }
  }catch(e){$('#error').textContent=e.message}
 }
 $('#newTask').onclick=()=>{select();input.focus()}
 picker.onchange=workspace.onchange=render
 $('#agentSearch').oninput=list
 for(const b of document.querySelectorAll('#filters button'))b.onclick=()=>{filter=b.dataset.status;list()}
 $('#expandBoard').onclick=()=>{
  const full=$('aside').classList.toggle('full')
  $('#expandBoard').title=full?'还原工作台':'展开工作台'
  $('#expandBoard').setAttribute('aria-label',$('#expandBoard').title)
 }
 input.onkeydown=e=>{
  if((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&!e.isComposing){
   e.preventDefault()
   const b=selected?$('#steer'):$('#run')
   if(!b.hidden&&!b.disabled)b.click()
  }
 }
 for(const id of ['messages','log','diff'])$('#'+id).onclick=()=>{view=id;render()}
 const events=new EventSource('/events')
 events.onmessage=e=>{
  const packet=JSON.parse(e.data)
  online=true
  if(packet.tasks){
   projects.clear();owned.clear();providers=packet.providers
   for(const key of Object.keys(providers))if(![...picker.options].some(o=>o.value===key))picker.add(new Option(key,key))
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
 setInterval(()=>{if(!scanning)scan()},3000)
 render()
 return {select,project,get,send,all,lead:()=>lead,projects:()=>[...projects.values()].map(w=>w.project)}
}
