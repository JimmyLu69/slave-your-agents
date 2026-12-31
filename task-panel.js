import {conflicts} from './social.js'
import {activity,dispatchLedger,verdict,retest,confirmReview,queuedSend} from './work-rules.js'
import {composerFiles} from './attachment.js'
import {voiceInput} from './voice-input.js'
import {recordingMode,recordingPacket,publicDemo} from './focus.js'
import {tr,currentLanguage,preserveName,ask as confirm} from './language.js'
import {diagnose,isRunning as active,labels,sessionState} from './session-state.js'
const $=s=>document.querySelector(s)
const stageNames={think:'思考中',code:'编辑代码',image:'生成图片',review:'查看图片',test:'运行测试',read:'查阅资料',terminal:'执行命令',reply:'正在回复',work:'工作中',wait:'等待确认',error:'出错',done:'本轮结束',report:'本轮汇报',idle:'待命',stop:'已停止',stopping:'停止中',conflict:'多个来源'}
export function phaseOf(t){
 if(!t)return 'idle'
 if(t.approvals?.length)return 'wait'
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
 const seen=new Map(),alerts=new Map(),priority={wait:0,error:1,done:2}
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
  return [...alerts].sort((a,b)=>priority[a[1].phase]-priority[b[1].phase]).map(([id])=>id)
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
 const files=composerFiles($('#composer'),input),providerByProject=new Map()
 const backButton=$('#boardBack')
 let restore=null,bound=''
 function setBack(label,fn){
  restore=fn
  backButton.hidden=!fn
  backButton.querySelector('span').textContent=label||''
 }
 function back(){
  if(!restore)return false
  const fn=restore
  setBack()
  fn()
  return true
 }
 backButton.onclick=()=>{$('#close').click();back()}
 // Escape goes back synchronously. Closing the window otherwise ends this route.
 new MutationObserver(()=>{if($('aside').hidden&&restore)setBack()}).observe($('aside'),{attributeFilter:['hidden']})
 for(const b of document.querySelectorAll('aside [data-office-brief],aside [data-office-journal],#openDeliveries'))b.hidden=recordingMode
 const owned=new Map(),external=new Map(),projects=new Map(),drafts=new Map(),pending=new Set()
 const past=new Map(),hidden=new Set(),observed=new Map(),jobs=new Map()
 function remember(job){
  const before=jobs.get(job.id)
  if(before&&(!before.running||before.updatedAt>job.updatedAt))return
  jobs.set(job.id,job)
  const history=[...jobs.values()].filter(j=>!j.running).sort((a,b)=>b.endedAt-a.endedAt)
  for(const j of history.slice(24))jobs.delete(j.id)
 }
 async function workflow(action,payload){
  if(recordingMode)throw Error('录屏模式 · 只读')
  if(!online)throw Error('办公室服务未连接')
  const r=await fetch('/workflow/'+action,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify(payload)})
  if(!r.ok)throw Error(await r.text()||'后台请求失败')
  const job=await r.json()
  remember(job);sync()
  return job.id
 }
 const store='office-detached-v1'
 try{for(const id of JSON.parse(localStorage.getItem(store)||'[]'))hidden.add(id)}catch{}
 const record=t=>{
  if(t.metrics)return t.metrics
  if(!observed.has(t.id))observed.set(t.id,{done:0,stopped:0,failed:0,rework:0,seen:new Set()})
  const data=observed.get(t.id)
  const category=({'已完成':'done','出错':'failed','已停止':'stopped'})[t.status]
  const turn=t.turnKey||t.delivery?.round||t.startedAt||t.version||t.messages?.findLast(m=>m.role==='user')?.at
  if(category&&turn&&!data.seen.has(turn)){
   data.seen.add(turn);data[category]++
  }
  return data
 }
 function detach(id,remove){
  if(remove&&!external.has(id))throw Error('原会话已离线')
  if(pending.has(id))throw Error('操作处理中')
  if(remove){hidden.add(id);window.dispatchEvent(new CustomEvent('office-depart',{detail:id}))}
  else hidden.delete(id)
  try{localStorage.setItem(store,JSON.stringify([...hidden]))}catch{}
  if(remove&&selected===id)select()
  sync()
 }
 async function hire(project,provider,name,model,task){
  if(recordingMode)throw Error('录屏模式 · 只读')
  if(!online||!projects.has(project)||!providers[provider])throw Error('请确认项目和本机 Agent 可用')
  const r=await fetch('/hire/'+project+'/'+encodeURIComponent(provider),{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify({name,model,task})})
  const id=await r.text()
  if(!r.ok)throw Error(id||'招聘失败')
  return id
 }
 let selected='',draftRequested=false,providers={},online=false,lead='',lastRows='',view='messages'
 const get=id=>owned.get(id)||(!hidden.has(id)?external.get(id):undefined)
 const all=()=>[...owned.values(),...[...external.values()].filter(t=>!hidden.has(t.id))]
 const project=()=>get(selected)?.project||projects.get(workspace.value)?.project
 function bindDraft(){
  const key=selected?'reply:'+selected:'new:'+workspace.value+':'+picker.value
  if(key===bound)return
  if(bound){
   if(input.value)drafts.set(bound,input.value)
   else drafts.delete(bound)
   input.value=drafts.get(key)||''
  }
  bound=key
  $('#error').textContent=''
  if(!selected&&workspace.value)providerByProject.set(workspace.value,picker.value)
 }
 function canAssign(id){
  const t=get(id)
  return !!(!recordingMode&&online&&t&&projects.has(t.project.key)&&providers[t.provider])
 }
 function assign(id){
  if(!canAssign(id))return false
  const t=get(id)
  workspace.value=t.project.key
  picker.value=t.provider
  select();input.focus()
  return true
 }
 function select(id=''){
  // A late discovery result must not turn a new draft into a reply.
  draftRequested=!id
  if(selected!==id){
   selected=id
   view='messages'
   $('#error').textContent=''
  }
  render()
  revealSelected()
  // On short screens the roster sits below the session. Show the selected
  // request first even after the user has scrolled down to choose a row.
  $('#boardBody').scrollTop=0
  $('#taskDetail').scrollTop=0
 }
 function revealSelected(){
  const row=rows.querySelector('[aria-pressed=true]')
  if(!row)return
  row.closest('details').open=true
  const area=rows.getBoundingClientRect(),item=row.getBoundingClientRect()
  if(item.top<area.top)rows.scrollTop+=item.top-area.top
  else if(item.bottom>area.bottom)rows.scrollTop+=item.bottom-area.bottom
 }
 const feedback=dispatchLedger(),folded=new Set()
 let clashes=[]
 let filter='all',firstScan=true,transcriptKey='',lastSelection='',syncProblem=false
 let reviewNeeded,refreshPending,signalQueued=false
 const group=t=>sessionState(t,!recordingMode&&t?.status==='已完成'?reviewNeeded?.(t):undefined)
 const label=t=>activity(t,labels[group(t)])
 const writable=t=>!!(!recordingMode&&t&&online&&!pending.has(t.id)&&(t.number||t.control))
 const canSteer=t=>writable(t)&&!t.stopOnly&&!t.tempJob&&group(t)!=='wait'&&(!active(t)||t.status==='工作中'&&t.canSteer!==false)
 const voice=voiceInput('taskMic',input,{
  changed:active=>{$('#steer').disabled=active||!canSteer(get(selected))}
 })
 $('#receiver').append(voice.mic)
 input.before(voice.status)
 const canStop=t=>writable(t)&&(t.mode!=='queue'||!!t.desktopStop)&&(active(t)||!!t.worker)&&!!(t.worker||t.status==='工作中'||t.status==='等待确认')
 function flag(t,reason){
  const changed=(t.officeSignal||'')!==reason
  t.officeSignal=reason
  // A single watch pass can flag an entire team at once.
  if(!changed||signalQueued)return
  signalQueued=true
  queueMicrotask(()=>{signalQueued=false;render();refreshPending?.()})
 }
 const shortTime=at=>at?new Date(at).toLocaleTimeString(currentLanguage(),{hour:'2-digit',minute:'2-digit',hour12:false}):''
 const who=t=>seatName(t.id)||t.hireName||(t.id===lead?'Alex':null)
 const brief=t=>t.current||t.title||t.messages?.findLast(m=>m.text)?.text||t.answer||'此会话未提供正文'
 const mode=t=>t.number?'#'+t.number:t.mode==='editor'?'编辑器':t.desktopStop?'桌面':t.mode==='queue'?'队列':t.mode==='background'?'后台':t.control?'联动':'只读'
 const element=(name,cls,value)=>{
  const el=document.createElement(name)
  if(cls)el.className=cls
  if(value!=null)el.textContent=value
  return el
 }
 function list(){
  const items=all(),groups=new Map(),counts={all:0,work:0,idle:0,issue:0,wait:0,review:0}
  const query=$('#agentSearch').value.trim().toLowerCase()
  $('#agentList').hidden=!items.length&&!query&&filter==='all'
  $('#boardStaff').disabled=recordingMode
  for(const t of items){
   const kind=group(t)
   if(query&&![t.provider,t.project.name,t.model,t.ref,who(t),brief(t),t.answer,...(t.messages||[]).map(m=>m.text)].some(v=>v?.toLowerCase().includes(query)))continue
   counts.all++
   counts[kind]++
   if(filter!=='all'&&kind!==filter)continue
   if(!groups.has(t.project.key))groups.set(t.project.key,[])
   groups.get(t.project.key).push(t)
  }
  for(const b of document.querySelectorAll('#filters button')){
   const key=b.dataset.status
   if(!b.firstElementChild)b.replaceChildren(({all:'全部',...labels})[key],element('span',''))
   const total=counts[key]+' 人'
   if(b.lastChild.textContent!==tr(total))b.lastChild.textContent=total
   b.hidden=key!=='all'&&key!==filter&&!counts[key]
   b.setAttribute('aria-pressed',String(key===filter))
  }
  $('#taskCount').textContent=!online?'服务离线':syncProblem?'外部会话同步失败':''
  const entries=[]
  for(const [key,tasks] of groups){
   const p=tasks[0].project
   const duplicate=[...groups.values()].filter(ts=>ts[0].project.name===p.name).length>1
   entries.push([null,p.name+(duplicate?' · '+key.slice(0,5):''),p.cwd,tasks.length,key])
   for(const t of tasks){
    const seat=who(t)
    const tag=[t.provider,mode(t),t.ref].filter(Boolean).join(' · ')
    entries.push([t.id,t.provider,brief(t).replace(/\s+/g,' ').slice(0,150),label(t)+(t.approvals?.length>1?' ×'+t.approvals.length:''),tag,shortTime(t.updatedAt||t.startedAt),group(t),seat])
   }
  }
  $('#revealSession').hidden=!get(selected)||entries.some(([id])=>id===selected)
  const reveal=!!query||filter!=='all'
  const token=JSON.stringify(entries)+String(!!items.length)+reveal
  if(lastRows!==token){
   const top=rows.scrollTop
   lastRows=token
   const fragment=document.createDocumentFragment()
   let section
   for(const [id,title,detail,status,tag,time,kind,seat] of entries){
    if(!id){
     const group=element('details','sessionGroup')
     group.open=reveal||!folded.has(tag)
     group.ontoggle=()=>{
      if(!group.isConnected||reveal)return
      if(group.open)folded.delete(tag)
      else folded.add(tag)
     }
     const label=element('summary','')
     label.append(element('strong','',title),element('em','',status))
     label.title=detail||title
     group.append(label)
     fragment.append(group)
     section=group
     continue
    }
    const b=element('button',kind==='work'?'running':'')
    b.dataset.task=id;b.dataset.state=kind
    b.classList.toggle('problem',kind==='issue'||kind==='wait')
    if(kind==='issue'||kind==='wait')b.dataset.issue=kind==='wait'?'wait':'error'
    const line=element('span','agentLine'),icon=element('span','agentIcon','')
    iconFor(icon,title)
    line.append(icon,element('strong','',seat||title),element('span','health',status))
    b.append(line,element('span','taskAbstract',detail))
    b.title=[detail,tag,time].filter(Boolean).join('\n')
    b.onclick=()=>select(id)
    section.append(b)
   }
   rows.replaceChildren(fragment)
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
  if(view!=='messages')out.textContent=task[view]||tr(content)
  else if(!messages.length)out.textContent=task.title||'当前连接只提供运行状态，未提供会话正文。'
  else out.replaceChildren(...messages.map(m=>{
   const user=m.role==='user'
   const line=element('span','bubble '+(user?'user':'assistant'))
   const byline=element('small','',user?tr('你'):task.provider)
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
  bindDraft()
  list()
  const task=get(selected),newTask=!selected,readOnly=!newTask&&!task?.number&&!task?.control
  const working=task?.status==='工作中',busy=task&&active(task)
  const disabled=!online||pending.has(selected)
  const name=task?.provider||picker.value
  const available=providers[name]
  const queueOnly=task?.mode==='queue',background=task?.mode==='background'
  const queued=queuedSend(task)
  $('#newTask').hidden=newTask
  $('#dispatch').hidden=!newTask
  $('#run').hidden=!newTask
  $('#run').disabled=disabled||!available||!projects.has(workspace.value)
  const target=$('#run bdi'),workspaceLabel=workspace.selectedOptions[0]?.textContent||''
  if(target.textContent!==workspaceLabel){
   target.textContent=workspaceLabel
   target.title=workspaceLabel
  }
  const waiting=group(task)==='wait',problem=group(task)==='issue'&&diagnose(task)
  $('#steer').hidden=newTask||readOnly||!!task?.stopOnly||waiting||!!task?.tempJob
  voice.bind(canSteer(task)?JSON.stringify([task.id,task.project.key,task.round??task.turnKey??task.version,task.status]):'')
  voice.mic.hidden=newTask||recordingMode||!canSteer(task)
  $('#steer').disabled=voice.busy||!canSteer(task)
  $('#steer').textContent=(queueOnly||working&&queued)?'排队追加':background&&busy?'中断并追加':'发送消息'
  $('#stop').hidden=queueOnly&&!task?.desktopStop||readOnly||!(busy||task?.worker)
  $('#stop').textContent=task?.desktopStop&&pending.has(selected)?'处理中…':'中断'
  $('#openDesktop').hidden=!queueOnly||!task?.desktop||!busy||readOnly
  $('#openDesktop').disabled=disabled
  $('#stop').disabled=!canStop(task)
  $('#resume').hidden=newTask||readOnly||busy
  $('#resume').textContent=queueOnly?'排队继续':'继续'
  $('#resume').disabled=disabled
  $('#closeTask').hidden=!task?.number||busy
  $('#closeTask').disabled=disabled
  input.hidden=readOnly||!!task?.stopOnly||waiting||!!task?.tempJob
  files.select(bound,{provider:name,project:project()?.key,local:!task||!!task.number,enabled:!input.hidden&&!recordingMode,disabled})
  const recipient=$('#receiver')
  recipient.hidden=input.hidden
  const labelParts=newTask?[workspaceLabel,name]:task?[who(task),task.provider,task.number?'#'+task.number:task.ref,task.project.name]:[]
  const identity=labelParts.filter(Boolean).join('  /  ')
  const address=recipient.querySelector('bdi')
  if(address.textContent!==identity)address.textContent=identity
  recipient.title=task?.project.cwd||project()?.cwd||''
  $('#urge').hidden=input.hidden||newTask
  input.placeholder=readOnly?'':newTask?'写下要交给 '+name+' 的任务…':working&&queued?'追加指令，将在本轮结束后发送…':'给 '+(who(task)||name)+' 发消息…'
  $('#taskTitle').toggleAttribute('data-empty',!task)
  $('#taskTitle').textContent=task?who(task)||task.provider:newTask?'新任务':'会话已离线'
  $('#watchDesk').hidden=!task
  const phase=$('#taskPhase')
  phase.hidden=!task
  phase.textContent=task?label(task):''
  phase.title=task?phaseName(task):''
  phase.dataset.kind=task?group(task):''
  iconFor($('#taskIcon'),task?.provider)
  $('#taskIcon').hidden=!task&&!newTask
  $('#emptyTask span').hidden=newTask
  $('#planTeam').hidden=!newTask
  const next=$('#taskNext')
  next.hidden=true
  $('#inlineRequest').hidden=true
  function hint(title,text,action,fn,tone,identity=false){
   next.hidden=false;next.dataset.tone=tone
   next.querySelector('strong').textContent=title
   const description=next.querySelector('span')
   description.translate=!identity
   description.textContent=text
   const b=next.querySelector('button')
   b.hidden=!action;b.textContent=action||'';b.onclick=fn
  }
  if(waiting){
   const requests=task.approvals||[]
   if(!requests.length)hint('等待你的授权','请在原客户端处理这次请求。','',null,'wait')
   else if(requests.length>1||!task.number){
    hint('等待你的授权',requests[0].title+' · 确认后才能继续',requests.length>1?'查看全部请求':'查看并审批',
     ()=>$('#openOps').dispatchEvent(new CustomEvent('approval',{detail:task.id})),'wait')
   }else{
    const [request]=requests
    const title=request.title==='运行命令'&&request.allow?'允许运行这条命令？':request.title
    hint(title,task.project.name+'  /  '+task.provider+' #'+task.number,'',null,'wait',true)
    const block=$('#inlineRequest')
    block.hidden=false
    const code=block.querySelector('code')
    const detail=request.detail||tr('客户端未提供请求内容')
    if(code.textContent!==detail){code.textContent=detail;code.scrollTop=0}
    const deny=$('#inlineDeny'),allow=$('#inlineAllow')
    deny.disabled=allow.disabled=disabled
    allow.hidden=!request.allow
    const decide=async action=>{
     if(!window.confirm(tr(action==='allow'?'仅允许一次':'拒绝请求')+' · '+task.project.name+' / '+(who(task)||task.provider)+'\n'+detail))return
     const live=get(task.id)
     if(!live||live.round!==task.round||!live.approvals?.some(a=>a.key===request.key&&(action!=='allow'||a.allow)))return render()
     try{await send('decision',task.id,JSON.stringify({key:request.key,action}))}
     catch(e){$('#error').textContent=e.message}
    }
    deny.onclick=()=>decide('deny')
    allow.onclick=()=>decide('allow')
   }
  }else if(problem)hint(problem.title,problem.advice,task.number?'查看日志':'',()=>$('#log').click(),'error')
  else if(task?.number&&task.status==='已完成'){
   const awaiting=group(task)==='review'
   hint(awaiting?'待验收':'本轮已交付',awaiting?'查看执行结果和代码差异，可接受或返工。':'查看本轮产出','查看交付',()=>showProjects({ref:task.id+'/'+task.round}),'done')
  }
  else if(task&&clashes.some(c=>c.ids.includes(task.id))){
   const conflict=clashes.find(c=>c.ids.includes(task.id))
   const peers=conflict.ids.filter(id=>id!==selected).map(id=>get(id)).filter(Boolean)
   hint('多人修改同一文件',conflict.file+' · '+peers.map(t=>who(t)||t.provider).join(' / '),'核对分工',()=>showProjects({tab:0}),'error',true)
  }
  else if(task?.tempJob)hint('临时团队执行中','本阶段完成后会自动释放会话。','查看团队',()=>showProjects({tab:2}),'done')
  $('.sendHint').hidden=input.hidden
  $('.sendHint').textContent=(/Mac/.test(navigator.platform)?'⌘':'Ctrl')+' ↵'
  const inline=!$('#inlineRequest').hidden
  const path=task?[!inline&&task.project.name,!inline&&task.provider,task.model!==name?task.model:null,!inline&&tr(mode(task)),task.ref].filter(Boolean).join('  /  '):''
  $('#path').textContent=path||''
  $('#path').title=task?.project.cwd||path||''
  $('#composer').hidden=readOnly
  const notes=feedback.read(task),receipt=$('#receipt')
  const stamp=JSON.stringify([selected,...notes.map(n=>[n.at,n.label])])
  if(receipt.dataset.stamp!==stamp){
   receipt.dataset.stamp=stamp
   const expanded=receipt.querySelector('details')?.open
   receipt.replaceChildren()
   if(notes.length){
    const list=element('details')
    list.open=!!expanded
    list.append(element('summary','',notes[0].label+' · '+shortTime(notes[0].at)))
    for(const n of notes){
     const line=element('p','',shortTime(n.at)+' · '+n.label+'　'+n.text.slice(0,100))
     line.translate=false;list.append(line)
    }
    receipt.append(list)
   }
  }
  $('#agentInfo').textContent=!task&&!newTask?'':readOnly?'只读会话，请在原客户端操作。':
   task?.desktopStop?'追加指令会排队。中断只针对当前轮次，收到中断记录后才会更新状态。':
   queueOnly&&task.desktop&&busy?'桌面端未开放中断接口。可排队追加，或打开原会话手动停止。':
   queueOnly?'发送到原线程的队列。若原客户端已关闭，需在 Codex 中重新打开该会话。':
   background?(task.canSteer===false?'请在原客户端处理权限确认。':'使用 Claude Code 后台会话。追加或继续会先停止原进程，再用同一会话 ID 接续，回复在 Claude 中。'):
   task?.mode==='editor'?'通过 ACP 操作编辑器的原会话。执行中追加会排队，中断会清空待执行指令。':
   task?.mode==='opencode'?'向本机 OpenCode 服务的原会话发送请求，执行进度和回复见原客户端。':
   task?.control?'消息会直接发到原 Codex 会话。':
   !available?'未检测到 '+name+'，请检查本机 CLI 或 API 配置。':
   name==='Codex'?'':
   ({Claude:'使用本机 Claude 会话，执行中追加的指令将排队。',Antigravity:'使用本机 agy，按会话 ID 继续。没有 ID 时使用近期记录。',DeepSeek:'仅向 DeepSeek 发送此会话文字，按账户计费，无文件操作。'})[name]||'通过本机 ACP 会话执行。运行中追加会排队，授权请求请前往「待处理」。'
  if(waiting||task?.tempJob)$('#agentInfo').textContent=''
  transcript(task)
  const image=task?.image
  $('#output').hidden=!image
  $('#output').textContent=image?'查看会话图片 ↗':''
  $('#output').onclick=()=>showImage(image,task?.answer||'')
 }
 const history=workHistory(),inbox=$('#officeReports')
 let noticeKey='',expandedAlerts=false
 function reports(ids){
  if(ids.length<2)expandedAlerts=false
  const items=(expandedAlerts?ids:ids.slice(0,1)).map(id=>{
   const task=get(id),phase=phaseOf(task)
   const headline=(who(task)||task.provider)+' · '+task.project.name
   const last=task.messages?.at(-1)
   const detail=phase==='done'?task.answer||(last?.role==='assistant'&&last.text)||'查看本轮产出':
   phase==='wait'?(task.approvals?.[0]?.title||'请在原客户端确认'):'查看会话与错误信息'
   return [id,phase,headline,detail.replace(/\s+/g,' ').slice(0,98)]
  })
  const token=JSON.stringify([items,ids.length,items.map(([id])=>group(get(id)))])
  if(token===noticeKey)return
  noticeKey=token
  inbox.replaceChildren()
  for(const [id,phase,headline,detail] of items){
   const card=element('div',phase),open=element('button','reportOpen',''),close=element('button','reportDismiss','×')
   open.append(element('b','',label(get(id))),element('strong','',headline),element('span','',detail))
   open.querySelector('strong').translate=false
   if(phase==='done'&&detail!=='查看本轮产出')open.querySelector('span').translate=false
   open.onclick=()=>{
    if(!get(id))return
    $('#agentSearch').value='';filter='all'
    if(phase==='wait'&&get(id)?.approvals?.length)$('#openOps').dispatchEvent(new CustomEvent('approval',{detail:id}))
    else{$('#state').click();select(id)}
    expandedAlerts=false;history.dismiss(id);sync()
   }
   if(!inbox.childElementCount)open.append(element('kbd','','J'))
   close.setAttribute('aria-label','收起提醒')
   close.onclick=()=>{history.dismiss(id);sync()}
   card.append(open,close);inbox.append(card)
  }
  if(ids.length>1){
   const more=element('button','reportMore',expandedAlerts?'收起提醒':ids.length+' 条提醒')
   more.setAttribute('aria-expanded',String(expandedAlerts))
   more.onclick=()=>{
    expandedAlerts=!expandedAlerts
    // Same count, different IDs: read the current queue when expanding.
    reports(history.update(all(),performance.now()))
    inbox.scrollTop=0
    inbox.querySelector('.reportMore')?.focus({preventScroll:true})
   }
   inbox.append(more)
  }
 }
 let floorKey='',suiteOwner=''
 function sync(snapshot=false,externalFresh=false){
  for(const t of all()){preserveName(t.project?.name);preserveName(who(t));record(t)}
  clashes=recordingMode?[]:conflicts(all())
  const notices=history.update(all(),performance.now())
  for(const {project} of projects.values())preserveName(project.name)
  const home=projects.get(floorKey)||projects.values().next().value
  const here=all().filter(t=>suiteOwner?t.id===suiteOwner:!floorKey||t.project.key===floorKey)
  const tasks=here.filter(t=>t.number)
  const local=tasks.filter(t=>t.project.key===home?.project.key)
  const current=local.find(t=>t.id===lead)||local.find(active)||local.at(-1)
  // The centre seat belongs to a real session even when all jobs are external.
  const fallback=!current?(here.find(t=>t.id===lead)||here.find(active)||here[0]):null
  lead=current?.id||fallback?.id||''
  const state={status:'待命',...home,...(current||fallback),image:(current||fallback)?.image,source:(current||fallback)?.source,providers,conversation:lead,cwd:home?.project.cwd}
  change({online,state,snapshot,externalFresh,externalUnavailable:syncProblem,workspaces:[...projects.values()],local:home?.project,
   agents:here.filter(t=>t.id!==lead).sort((a,b)=>Number(active(b))-Number(active(a)))
    .map(t=>({id:t.id,project:t.project,provider:t.provider,model:t.model,title:t.current||t.title,number:t.number,
     control:t.control&&!t.stopOnly,busy:active(t),status:t.status,reporting:t.behavior==='report'})),
   total:all().length,count:all().filter(t=>group(t)==='work').length,issues:all().filter(t=>group(t)==='issue').length})
  reports(notices)
  render()
 }
 let pollVersion=0,scanning=0
 async function scan(){
  if(recordingMode)return
  scanning++
  const v=++pollVersion
  try{
   const r=await fetch('/activity',{cache:'no-store'})
   if(!r.ok)throw Error()
   const data=await r.json()
   if(v!==pollVersion)return
   if(!Array.isArray(data.agents)||data.agents.some(t=>!t?.id))throw Error()
   // Only successful discovery snapshots can signal that a seat went away.
   // The scene still needs the old seat to animate the walk to the lift.
   const incoming=new Map(data.agents.map(t=>[t.id,t]))
   for(const id of external.keys())if(!incoming.has(id)&&!hidden.has(id)&&!owned.has(id))
    window.dispatchEvent(new CustomEvent('office-external-left',{detail:id}))
   syncProblem=false
   external.clear()
   for(const [id,t] of incoming)external.set(id,t)
   if(firstScan&&!draftRequested&&!selected&&!input.value&&!files.has()&&!owned.size&&all().length)select((all().find(active)||all()[0]).id)
   firstScan=false
   sync(false,true)
  }catch{
   if(v===pollVersion){syncProblem=true;external.clear();sync()}
  }finally{scanning--}
 }
 async function send(action,id=selected,text='',bundle){
  if(recordingMode)throw Error('录屏模式 · 只读')
  const task=get(id),create=action==='run'
  const externalRevision=action==='rework'&&!task?.number
  if(externalRevision)action='steer'
  if(!online||pending.has(id))throw Error('服务未连接或操作正在进行')
  if(!create&&(!task||!task.number&&!task.control))throw Error('此会话不可控制')
  if(create&&(!projects.has(workspace.value)||!providers[picker.value]))throw Error('请确认项目和本机 Agent 可用')
  const project=create?workspace.value:task.project.key,provider=create?picker.value:task.provider
  let ref=task?.round||task?.version
  const sentAt=Date.now()
  pending.add(id);render()
  try{
   if(task?.turnKey&&action==='steer'&&active(task)){
    // An answer may have arrived since the last poll. Only follow the
    // busy -> idle transition of that exact turn, never a new turn.
    await scan()
    const current=get(id)
    if(current?.control&&current.turnKey===task.turnKey&&!active(current))ref=current.version
   }
   const path=create?'/run/'+project+'/'+provider:'/'+action+'/'+id+'/'+ref
   const r=bundle?.length?await files.post({action,id,ref,text,project,provider},bundle):
    await fetch(path,{method:'POST',headers:{'Content-Type':'text/plain'},body:text})
   const result=await r.text()
   if(!r.ok){
    if(task?.control&&r.status===409)await scan()
    throw Error(result||'操作失败')
   }
   if(bundle?.length)files.clear(bundle)
   if(action==='open')return result
   if(externalRevision)record(task).rework++
   if(create||['steer','continue','rework'].includes(action))
    feedback.sent(create?result:id,task,action==='continue'?'继续干活':text,sentAt,null,!create&&queuedSend(task))
   if(task?.control){
    await scan()
    if(task.mode!=='queue')for(const delay of [450,1400,2700])setTimeout(()=>{
     if(selected===id&&online&&!pending.has(id))scan()
    },delay)
   }
   return result
  }catch(e){
   if(!create&&['steer','continue','rework'].includes(action))feedback.sent(id,task,action==='continue'?'继续干活':text,sentAt,e.message)
   throw e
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
  if(action==='steer'&&voice.busy)return
  const id=selected,target=bound,typed=input.value,needsText=['run','steer'].includes(action)
  if(needsText&&!typed.trim()){
   if(files.has())$('#error').textContent='请写明如何处理附件。'
   return input.focus()
  }
  $('#error').textContent=''
  try{
   const key=await send(({resume:'continue',closeTask:'close'})[action]||action,id,needsText?typed:'',needsText?files.payload():undefined)
   if(needsText&&drafts.get(target)===typed)drafts.delete(target)
   // A reply can finish after a switch of project, provider or conversation.
   if(bound!==target||needsText&&input.value!==typed)return
   if(needsText)input.value=''
   if(action==='closeTask'){select();drafts.delete(target)}
   else if(action==='run')select(key)
   else{view='messages';render()}
  }catch(e){if(bound===target)$('#error').textContent=e.message}
 }
 function showProjects(extra={}){
  window.dispatchEvent(new CustomEvent('office-projects',{detail:{key:project()?.key,...extra}}))
 }
 $('#boardProjects').onclick=()=>showProjects()
 $('#planTeam').onclick=()=>{
  if(files.has())return $('#error').textContent='多人协作不支持附件。请先单独发送附件。'
  showProjects({tab:2,draft:input.value})
 }
 $('#boardStaff').onclick=()=>{
  if($('#agentList').hidden)return $('#openPeople').click()
  $('#agentSearch').focus()
  $('#agentSearch').select()
  $('#agentList').scrollIntoView({block:'start'})
 }
 function chooseProvider(){
  if(providerByProject.has(workspace.value))picker.value=providerByProject.get(workspace.value)
 }
 $('#newTask').onclick=()=>{
  const key=project()?.key
  if(key)workspace.value=projects.has(key)?key:''
  chooseProvider();select();input.focus()
 }
 picker.onchange=()=>{draftRequested=true;render()}
 workspace.onchange=()=>{chooseProvider();draftRequested=true;render()}
 input.oninput=()=>{if(!selected)draftRequested=true}
 $('#revealSession').onclick=()=>{
  $('#agentSearch').value='';filter='all';list()
  revealSelected()
 }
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
 const events=recordingMode?{}:new EventSource('/events')
 events.onmessage=e=>{
  const packet=JSON.parse(e.data)
  online=true
  if(packet.providers){
   providers=packet.providers
   for(const key of Object.keys(providers))if(![...picker.options].some(o=>o.value===key))picker.add(new Option(key,key))
   if(!workspace.value&&!draftRequested&&!providers[picker.value])picker.value=Object.keys(providers).find(k=>providers[k])||'Codex'
   for(const o of picker.options)o.textContent=(o.value==='DeepSeek'?'DS · DeepSeek':o.value)+(providers[o.value]?'':' · 未检测到')
   if(!packet.tasks){render();return}
  }
  if(packet.tasks){
   jobs.clear();for(const job of packet.flows||[])remember(job)
   projects.clear();owned.clear();past.clear()
   for(const d of packet.departures||[])past.set(d.id,d)
   for(const t of packet.tasks)owned.set(t.id,t)
   for(const w of packet.workspaces)projects.set(w.project.key,w)
   const old=workspace.value
   workspace.replaceChildren(...packet.workspaces.map(({project:p})=>{
    const opt=new Option(p.name+(packet.workspaces.filter(w=>w.project.name===p.name).length>1?' · '+p.key.slice(0,5):''),p.key)
    opt.title=p.cwd;return opt
   }))
   if(old)workspace.value=projects.has(old)?old:''
   if(!draftRequested&&!selected&&!input.value&&!files.has()&&packet.tasks.length)select((packet.tasks.find(active)||packet.tasks.at(-1)).id)
   scan()
  }
  if(packet.flow)remember(packet.flow)
  if(packet.workspace)projects.set(packet.workspace.project.key,packet.workspace)
  if(packet.task)owned.set(packet.task.id,packet.task)
  if(packet.removed){
   const d=packet.departure
   if(d){
    if(d.dismissed&&owned.has(d.id))window.dispatchEvent(new CustomEvent('office-depart',{detail:d.id}))
    past.set(d.id,d)
    window.dispatchEvent(new CustomEvent('office-closed',{detail:d}))
    if(past.size>120)past.delete([...past.values()].sort((a,b)=>a.endedAt-b.endedAt)[0].id)
   }
   owned.delete(packet.removed)
   // A remote close must not turn an unsent message into a new assignment.
   if(selected===packet.removed&&!input.value&&!files.has()&&!pending.has(selected))select()
   drafts.delete('reply:'+packet.removed)
  }
  sync(!!packet.tasks)
 }
 events.onerror=()=>{online=false;sync()}
 // The server keeps running workflows and streaming changes while the tab sleeps.
 const pollActivity=async()=>{
  if(document.hidden||scanning)return
  if(!recordingMode)return scan()
  scanning++
  try{events.onmessage({data:JSON.stringify(await recordingPacket())})}
  catch{events.onerror()}
  finally{scanning--}
 }
 if(publicDemo)window.addEventListener('demo-change',pollActivity)
 if(recordingMode)queueMicrotask(pollActivity)
 setInterval(pollActivity,3000)
 document.addEventListener('visibilitychange',pollActivity)
 render()
 return {redraw:render,select,assign,canAssign,setBack,back,project,get,send,all,hire,detach,record,workflow,
  canSteer,canStop,state:group,label,flag,connectInbox(review,refresh){reviewNeeded=review;refreshPending=refresh},
  jobs:()=>[...jobs.values()].sort((a,b)=>Number(b.running)-Number(a.running)||b.startedAt-a.startedAt),scope(key,owner){floorKey=key;suiteOwner=owner;sync()},
  sources:()=>providers,departures:()=>[...past.values()].sort((a,b)=>b.endedAt-a.endedAt),
  detached:()=>[...external.values()].filter(t=>hidden.has(t.id)),lead:()=>lead,projects:()=>[...projects.values()].map(w=>w.project),
  clashes:()=>clashes,receipts:id=>feedback.read(get(id)),selected:()=>selected,who,connected:()=>online,workspace:key=>projects.get(key)}
}

// This panel never requests new permissions. It displays callbacks held by
// office-owned transports, plus status-only notices from external clients.
export function management(board,tools,scene){
 const dialog=$('#ops'),scope=$('#opsProject'),list=$('#opsList'),detail=$('#opsDetail')
 let view='issues',selected='',renderedKey='',signature='',initialized=false
 const last=new Map(),deliveries=new Map(),updating=new Set()
 const node=(tag,value,cls)=>{
  const el=document.createElement(tag)
  if(value!=null)el.textContent=value
  if(cls)el.className=cls
  return el
 }
 const btn=(text,click,cls)=>{
  const b=node('button',text,cls)
  b.onclick=click
  return b
 }
 const note=text=>$('#opsNote').textContent=text
 const identify=t=>[board.who(t),t.provider,t.ref||t.number&&'#'+t.number].filter(Boolean).join(' · ')
 const round=t=>t.round||t.turnKey||t.endedAt||t.version||t.messages?.findLast(m=>m.role==='user')?.at||t.startedAt||t.updatedAt
 const request=t=>t.messages?.findLast(m=>m.role==='user')?.text||t.current||t.title
 const current=(t,r)=>!!t&&t.project.key===r.project.key&&round(t)===r.ref&&t.status==='已完成'&&!active(t)
 const reviewable=(t,r)=>current(t,r)&&tools.reviewable(t)
 const recordKey=(t,ref)=>JSON.stringify([t.project.key,t.id,ref])
 const newest=(a,b)=>(b.at||0)-(a.at||0)
 const oldest=(a,b)=>newest(b,a)
 // Deferral belongs to this view only. It never acknowledges a request.
 const deferred=new Map()
 const next=btn('下一项',()=>{
  if(view!=='issues'||!selected)return
  deferred.set(selected,(Math.max(0,...deferred.values())+1))
  selected='';note('');render()
 })
 next.id='opsNext';next.hidden=true
 $('#opsApprovals').after(next)
 function collect(t,fresh){
  const d=t.delivery
  if(!d&&t.status!=='已完成')return
  const ref=d?.round??round(t)
  if(!ref)return
  const key=recordKey(t,ref),previous=deliveries.get(key)
  if(previous){
   if(ref===round(t)&&t.diff)previous.diff=t.diff
   return
  }
  const reply=t.messages?.findLast(m=>m.role==='assistant')
  const at=d?.at||t.endedAt||t.updatedAt
  const record={kind:'delivery',key,id:t.id,ref,project:t.project,name:identify(t),at,
   request:d?d.request:request(t),answer:d?d.answer:t.answer||reply?.text,
   image:d?d.image:reply?.image,sharedImage:d?.sharedImage,
   testRuns:d?d.testRuns:t.testRuns,terminal:d?d.terminal:t.terminal,
   patch:d?d.patch:t.patch,diff:ref===round(t)?t.diff:'',fresh}
  deliveries.set(key,record)
  if(fresh)scene.notify(t.id)
 }
 // Keep the history tab and the action queue separate. An archived report
 // remains readable, but never becomes an action against the next turn.
 function pending(tasks){
  const approvals=[],exceptions=[],reviews=[]
  for(const t of tasks){
   const state=board.state(t),ref=round(t),base={id:t.id,t,ref,project:t.project,at:t.updatedAt||t.endedAt}
   if(t.approvals?.length){
    for(const a of t.approvals)approvals.push({...base,a,kind:'approval',key:JSON.stringify(['approval',t.id,ref,a.key]),title:'待审批'})
   }else if(state==='wait'||state==='issue'){
    const wait=state==='wait',target=wait?approvals:exceptions
    const diagnostic=diagnose(t)
    target.push({...base,kind:wait?'approval':'issue',key:JSON.stringify(['status',t.id,ref,t.status,diagnostic?.kind]),title:labels[state]})
   }else if(t.status==='已完成'){
    const r=deliveries.get(recordKey(t,ref))
    if(!r)continue
    r.accepted=tools.accepted(t)
    if(!r.accepted&&reviewable(t,r))reviews.push(r)
   }
  }
  // Oldest actionable prompts first, then failures and deliveries. A manual
  // stop can wait behind actual errors. Keep the active record while it lives.
  approvals.sort((a,b)=>Number(!!b.a)-Number(!!a.a)||oldest(a,b))
  exceptions.sort((a,b)=>Number(a.t.status==='已停止')-Number(b.t.status==='已停止')||oldest(a,b))
  const queue=[...approvals,...exceptions,...reviews.sort(newest)]
  for(const key of deferred.keys())if(!queue.some(r=>r.key===key))deferred.delete(key)
  if(deferred.size)queue.sort((a,b)=>(deferred.get(a.key)||0)-(deferred.get(b.key)||0))
  return queue
 }
 function updateInbox(){
  const queue=pending(board.all())
  const n=publicDemo?board.all().filter(t=>t.demoReview).length:recordingMode?board.all().filter(t=>['issue','wait','review'].includes(board.state(t))).length:queue.length
  const top=$('#attention'),button=$('#openOps')
  top.hidden=!board.connected()||!n
  top.textContent=n?n+' 项待处理':''
  button.dataset.attention=String(!!n)
  button.textContent=n?n+' 项待处理':'待处理'
  if(dialog.open)render(queue)
 }
 const count=n=>n==null?'—':n.toLocaleString(currentLanguage())
 const price=n=>n==null?'—':n===0?'$0':n<.0001?'<$0.0001':'$'+n.toFixed(4)
 function time(t){
  const a=t.startedAt,b=active(t)?Date.now():t.endedAt
  const delta=a&&b&&b>=a?b-a:null
  const ms=t.number&&t.elapsed!=null?t.elapsed+(active(t)?delta||0:0):delta
  if(ms==null)return null
  return Math.round(ms/1000)
 }
 function duration(v){
  if(v==null)return '—'
  const pad=n=>String(n).padStart(2,'0')
  return pad(Math.floor(v/3600))+':'+pad(Math.floor(v/60)%60)+':'+pad(v%60)
 }
 function usage(tasks){
  const table=node('table'),head=node('thead'),body=node('tbody')
  const row=(values,kind)=>{
   const tr=node('tr',null,kind)
   for(const value of values)tr.append(node(kind==='head'?'th':'td',value))
   return tr
  }
  head.append(row(['项目 / 员工','输入','输出','Token 总计','运行时长','费用 USD'],'head'))
  const groups=new Map()
  for(const t of tasks){
   if(!groups.has(t.project.key))groups.set(t.project.key,[])
   groups.get(t.project.key).push(t)
  }
  const metrics=t=>[t.usage?.input,t.usage?.output,t.usage?.total,time(t),t.usage?.cost]
  const format=[count,count,count,duration,price]
  function totals(set){
   return format.map((fmt,i)=>{
    const known=set.map(t=>metrics(t)[i]).filter(x=>x!=null)
    return known.length?fmt(known.reduce((a,b)=>a+b,0))+(known.length===set.length?'':' *'):'—'
   })
  }
  for(const [key,group] of groups){
   const project=group[0].project.name
   body.append(row([project+([...groups.values()].filter(g=>g[0].project.name===project).length>1?' · '+key.slice(0,5):''),...totals(group)],'subtotal'))
   for(const t of group){
    const tr=row(['',...metrics(t).map((x,i)=>format[i](x))])
    tr.firstChild.append(btn(identify(t),()=>go(t.id)),node('small',phaseName(t)+(t.number?'　累计时长':'　最近一轮')))
    body.append(tr)
   }
  }
  table.append(head,body)
  if(tasks.length){
   const foot=node('tfoot')
   foot.append(row(['合计',...totals(tasks)],'subtotal'));table.append(foot)
  }
  const hint=node('p','只统计当前接入会话。Token 为客户端报告的会话累计值。时长含等待审批的时间，并行任务分别累计。费用仅显示客户端上报的美元值。— 表示未提供，* 表示只汇总有数据的会话。')
  detail.replaceChildren(table,hint)
 }
 function go(id){
  if(!board.get(id))return note('会话已离线')
  const from={view,selected,project:scope.value,scroll:detail.scrollTop,left:list.scrollTop,main:$('#opsMain').scrollTop}
  const restore=()=>{
   scene.prepare()
   view=from.view;selected=from.selected;scope.value=from.project;signature=''
   if(!dialog.open)dialog.showModal()
   render()
   if(selected===from.selected){
    detail.scrollTop=from.scroll;list.scrollTop=from.left;$('#opsMain').scrollTop=from.main
   }
   const focus=list.querySelector('[aria-pressed=true]')||dialog.querySelector('[data-ops="'+view+'"]')
   focus.focus({preventScroll:true})
  }
  dialog.close();scene.showSession(id)
  board.setBack(({issues:'待处理',deliveries:'交付汇报',usage:'用量统计'})[view],restore)
 }
 function section(title,body){
  if(!body)return
  const box=node('div',null,'opsBlock')
  box.append(node('small',title),node('pre',body))
  detail.append(box)
 }
 function showIssue({t,a,ref}){
  const actions=node('div',null,'ticketActions')
  const problem=diagnose(t)
  if(problem){
   const hint=node('div',null,'opsDiagnosis')
   hint.dataset.cause=problem.kind
   hint.append(node('strong',problem.title),node('p',problem.advice))
   detail.append(hint)
  }
  if(a){
   section(a.title,a.detail||'客户端未提供请求内容')
   if(!a.allow)detail.append(node('p','请求没有足够信息，或需要持续授权。这里仅可拒绝。'))
   const respond=async(action,event)=>{
    // A new request can appear under the pointer before the second click.
    if(event.detail>1||event.currentTarget.disabled||!event.currentTarget.isConnected)return
    if(!window.confirm(tr(action==='allow'?'允许这一次操作？':'拒绝请求')+'\n'+identify(t)+' / '+t.project.name+'\n'+[a.title,a.detail].filter(Boolean).join('\n')))return
    const live=board.get(t.id)
    if(!live||round(live)!==ref||!live.approvals?.some(item=>item.key===a.key&&(action!=='allow'||item.allow)))return note('会话轮次已更新')
    for(const b of actions.children)b.disabled=true
    try{
     await board.send('decision',t.id,JSON.stringify({key:a.key,action}))
     note(action==='allow'?'已允许本次请求':'已拒绝本次请求')
    }catch(e){note(e.message);signature='';render()}
   }
   actions.append(btn('拒绝',e=>respond('deny',e)))
   if(a.allow)actions.append(btn('允许一次',e=>respond('allow',e),'ink'))
  }else{
   section('当前状态',t.problem||t.officeSignal||(t.status==='出错'?t.log?.slice(-1200):''))
   if(t.desktop&&t.mode==='queue'&&t.busy)actions.append(btn('打开原会话',()=>{go(t.id);$('#openDesktop').click()}))
  }
  actions.append(btn('查看会话',()=>go(t.id)))
  detail.append(actions)
  section('任务',request(t))
 }
 function showDelivery(r){
  const t=board.get(r.id),available=reviewable(t,r)
  const outcome=verdict(r.testRuns)
  const evidence=node('strong',outcome.label,'prEvidence')
  evidence.dataset.verdict=outcome.key
  detail.append(evidence)
  const actions=node('div',null,'ticketActions')
  if(available){
   const accept=!r.accepted
   const button=btn(accept?'验收通过':'撤销验收',async()=>{
    if(updating.has(r.key))return
    const latest=board.get(r.id)
    if(!reviewable(latest,r)||tools.accepted(latest)===accept)return note('会话轮次已更新')
    if(accept&&!confirmReview(r.testRuns,confirm))return
    updating.add(r.key)
    for(const b of actions.children)b.disabled=true
    try{
     if(latest.number){
      const response=await fetch('/desk/project',{method:'POST',headers:{'Content-Type':'text/plain'},
       body:JSON.stringify({action:'accept',key:r.project.key,ref:r.id+'/'+r.ref,accepted:accept,acknowledgeFailure:accept&&outcome.key==='fail'||undefined}),signal:AbortSignal.timeout(15000)})
      const result=await response.json()
      if(!response.ok||!result.ok)throw Error(result.error||'操作失败')
     }
     // Keep this exact turn even if another one started during the request.
     tools.reviewDelivery(latest,accept)
     r.accepted=accept
     if(current(board.get(r.id),r))scene.dismiss(r.id)
     note(accept?'已验收':'已撤回验收')
    }catch(e){note(e.message)}
    finally{updating.delete(r.key);signature='';updateInbox()}
   },outcome.key==='fail'&&accept?'':'ink')
   actions.append(button)
   if(accept&&outcome.key!=='pass'&&board.canSteer(t))actions.prepend(btn('补测',async()=>{
    if(!reviewable(board.get(r.id),r)||updating.has(r.key)||!confirm('请原员工补测并回传结果？'))return
    updating.add(r.key)
    try{
     if(t.number){
      const res=await fetch('/desk/project',{method:'POST',headers:{'Content-Type':'text/plain'},
       body:JSON.stringify({action:'rework',key:r.project.key,ref:r.id+'/'+r.ref,text:retest,newSession:false}),signal:AbortSignal.timeout(15000)})
      const result=await res.json()
      if(!res.ok||!result.ok)throw Error(result.error||'操作失败')
     }else await board.send('rework',r.id,retest)
     note('已提交补测')
    }
    catch(e){note(e.message)}
    finally{updating.delete(r.key);signature='';updateInbox()}
   },outcome.key==='fail'?'ink':''))
   if((t.number||t.control)&&!t.stopOnly&&!t.worker&&accept)actions.append(btn('打回返工',()=>{
    const latest=board.get(r.id)
    if(!reviewable(latest,r)||tools.accepted(latest))return note('会话轮次已更新')
    tools.rework(latest,'请根据以下验收意见返工：\n')
   }))
  }
  if(t)actions.append(btn('查看会话',()=>go(t.id)))
  if(!current(t,r))actions.append(node('small','历史交付 · 原会话已离线或已进入新一轮'))
  else if(!available)actions.append(node('small','本轮不能通过验收'))
  if(updating.has(r.key))for(const b of actions.children)b.disabled=true
  detail.append(actions)
  section('本轮汇报',r.answer||'客户端没有提供本轮回复。')
  const photo=r.image||r.sharedImage
  if(photo){
   const img=node('img')
   img.alt=r.image?'该会话的图片':'同项目共享图片'
   img.src=photo.url
   img.onerror=()=>img.replaceWith(node('p','图片缓存已过期，请查看原会话或项目成果。'))
   img.onclick=()=>img.classList.toggle('large')
   detail.append(node('small',img.alt+' · 点击缩放'),img)
  }
  section('运行结果',r.terminal)
  section('本轮补丁',r.patch)
  section('项目共享 Git 改动 · 可能包含其他进程的修改',r.diff)
  section('原始任务',r.request)
 }
 function render(queue=pending(board.all())){
  if(!dialog.open)return
  const all=board.all(),items=[...deliveries.values()].sort(newest)
  const projects=new Map([...all,...items].map(t=>[t.project.key,t.project.name]))
  const options=[new Option('全部项目',''),...[...projects].map(([k,name])=>new Option(name+([...projects.values()].filter(x=>x===name).length>1?' · '+k.slice(0,5):''),k))]
  if(JSON.stringify([...scope.options].map(o=>[o.value,o.text]))!==JSON.stringify(options.map(o=>[o.value,o.text]))){
   const old=scope.value;scope.replaceChildren(...options);if(projects.has(old))scope.value=old
  }
  const fits=t=>!scope.value||t.project.key===scope.value
  const tasks=all.filter(fits)
  const rows=view==='usage'?tasks:(view==='issues'?queue:items).filter(fits)
  const summary=rows.length+({issues:' 项需处理',deliveries:' 份交付',usage:' 条会话'})[view]
  if($('#opsSummary').textContent!==tr(summary))$('#opsSummary').textContent=summary
  const approvals=view==='issues'?rows.filter(r=>r.a).length:0
  $('#opsApprovals').hidden=!approvals
  $('#opsApprovals b').textContent=String(approvals)
  for(const b of dialog.querySelectorAll('[data-ops]'))b.setAttribute('aria-pressed',String(view===b.dataset.ops))
  $('#opsMain').classList.toggle('totals',view==='usage')
  next.hidden=view!=='issues'||rows.length<2
  if(view==='usage')return usage(tasks)
  const entry=rows.find(o=>o.key===selected)||rows[0]
  const moved=renderedKey!==entry?.key||!selected
  renderedKey=entry?.key||''
  selected=entry?.key||''
  const sig=JSON.stringify([view,scope.value,selected,rows.map(r=>{
   const t=board.get(r.id)
   return [r.key,r.title,t?.officeSignal,t?.problem,r.accepted,r.name||identify(r.t),r.a?.detail,r.a?.allow,r.diff?.length,t?.status,t&&round(t),r.kind==='delivery'&&reviewable(t,r)]
  })])
  if(signature===sig)return
  signature=sig
  const focus=list.contains(document.activeElement)||moved&&detail.contains(document.activeElement)
  const scroll=detail.scrollTop
  list.replaceChildren();detail.replaceChildren()
  if(!entry){detail.append(node('p',view==='issues'?'暂无待处理事项':'暂无交付。任务完成后会在这里汇报。','opsEmpty'));return}
  for(const r of rows){
   const b=btn('',()=>{selected=r.key;note('');render()})
   b.dataset.kind=r.kind
   b.setAttribute('aria-pressed',String(r===entry))
   const name=node('strong',r.name||identify(r.t))
   name.translate=false
   const caption=r.title||(r.accepted?'已验收':view==='issues'?'待验收':r.fresh?'新交付':'待查阅')
   const meta=node('small')
   meta.append(node('em',caption),' · ')
   const project=node('bdi',r.project.name)
   project.translate=false;meta.append(project)
   b.append(name,meta)
   const text=r.a?.detail||r.request||r.t&&request(r.t)||r.a?.title
   if(text){
    const preview=node('span',text.slice(0,75))
    preview.translate=false;b.append(preview)
   }
   list.append(b)
   if(focus&&r===entry)b.focus({preventScroll:true})
  }
  if(moved)list.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'})
  const heading=node('h2',entry.name||identify(entry.t))
  const sub=node('small',entry.project.name+(entry.at?'　·　'+new Date(entry.at).toLocaleString(currentLanguage()):''))
  heading.translate=sub.translate=false
  detail.append(heading,sub)
  if(entry.kind!=='delivery')showIssue(entry)
  else{
   if(view==='deliveries'){
    entry.fresh=false
    if(current(board.get(entry.id),entry))scene.dismiss(entry.id)
   }
   showDelivery(entry)
  }
  detail.scrollTop=moved?0:scroll
 }
 function open(next,id){
  scene.prepare();view=next;signature='';note('');deferred.clear()
  if(!dialog.open||id)scope.value=''
  selected=id?(next==='issues'?pending(board.all()):[...deliveries.values()].reverse()).find(t=>t.id===id)?.key||'':''
  if(!dialog.open)dialog.showModal()
  dialog.querySelector('[data-ops="'+next+'"]').focus({preventScroll:true})
  render()
 }
 for(const b of dialog.querySelectorAll('[data-ops]'))b.onclick=()=>open(b.dataset.ops)
 $('#openOps').onclick=()=>open('issues')
 $('#openDeliveries').onclick=()=>open('deliveries')
 $('#openOps').addEventListener('approval',e=>open('issues',e.detail))
 board.connectInbox(t=>!tools.accepted(t)&&tools.reviewable(t),updateInbox)
 function syncReviews(){board.redraw();updateInbox()}
 window.addEventListener('office-cards',syncReviews)
 window.addEventListener('storage',e=>{if(e.key==='office-tickets-v1')syncReviews()})
 scope.onchange=()=>{selected='';signature='';note('');deferred.clear();render()}
 setInterval(()=>{if(!document.hidden&&dialog.open&&view==='usage')render()},1000)
 function sync(snapshot=false){
  const tasks=board.all()
  for(const t of tasks){
   const id=t.id,prior=last.get(id)
   const newDelivery=t.delivery&&t.delivery.round!==prior?.delivery
   const completed=!t.delivery&&t.status==='已完成'&&prior?.running
   const fresh=initialized&&(completed||newDelivery&&(!snapshot||prior?.running))
   collect(t,!!fresh)
   last.set(id,{running:active(t)&&t.status!=='停止中',delivery:t.delivery?.round})
  }
  for(const id of last.keys())if(!board.get(id))last.delete(id)
  initialized=true
  if(deliveries.size>80){
   for(const [key,r] of deliveries){
    if(deliveries.size<=80)break
    if(!current(board.get(r.id),r))deliveries.delete(key)
   }
  }
  updateInbox()
 }
 return {open,sync,report:id=>open('deliveries',id)}
}
