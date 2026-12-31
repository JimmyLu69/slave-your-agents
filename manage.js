import {activity} from './work-rules.js'
import {composerFiles} from './attachment.js'
import {recordingMode} from './focus.js'
import {tr,currentLanguage,initLanguage,preserveName,ask as confirm} from './language.js'
import {diagnose,labels,stateOrder,sessionState} from './session-state.js'
await initLanguage()
const $=id=>document.getElementById(id)
const remote=location.protocol==='https:',parked=location.pathname==='/park'
const compact=matchMedia('(max-width:860px)')
const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n}
let token=remote?sessionStorage.officePair:'',model,filter=0,current,creating=false,working=false,request=0,notice
function say(text,error=false){
 clearTimeout(notice);$('info').className=error?'error':''
 $('info').textContent=text
 notice=setTimeout(()=>$('info').textContent='',5500)
}
function pair(){
 sessionStorage.removeItem('officePair');token='';model=null
 $('workspace').hidden=true;$('pair').hidden=false;$('connection').textContent='等待配对'
}
async function call(path,data={}){
 const response=await fetch((remote?'/':'/desk/')+path,{method:'POST',
  headers:{'Content-Type':remote?'application/json':'text/plain',...(token?{Authorization:'Bearer '+token}:{})},
  body:JSON.stringify(data),signal:AbortSignal.timeout(18000)})
 if(remote&&response.status===401)pair()
 const value=await response.json()
 if(!response.ok)throw Error(value.error||'未能完成操作')
 return value
}
function button(label,fn){
 const b=el('button',label);b.type='button';b.onclick=fn
 return b
}
function select(node,rows){
 if(node.dataset.list===JSON.stringify(rows))return
 node.dataset.list=JSON.stringify(rows)
 const old=node.value
 node.replaceChildren(...rows.map(([k,v])=>new Option(v,k)))
 if(rows.some(([k])=>k===old))node.value=old
}
function name(t){
 if(!remote&&!recordingMode)try{return JSON.parse(localStorage.getItem('office-staff:'+t.id))?.name||t.name}catch{}
 return t.name
}
const projectsUI=remote||recordingMode?null:await import('/projects.js')
let reviewIds=new Set()
const kind=t=>sessionState(t,!projectsUI?undefined:reviewIds.has(t.id))
const waiting=t=>kind(t)==='wait',issue=t=>kind(t)==='issue',running=t=>kind(t)==='work'
const pending=t=>['wait','issue','review'].includes(kind(t))
const filters=[['全部',()=>true],['待处理',pending],...stateOrder.map(k=>[labels[k],t=>kind(t)===k])]
const extraFilters=$('extraFilters')
extraFilters.onclick=()=>extraFilters.setAttribute('aria-expanded',String(extraFilters.getAttribute('aria-expanded')!=='true'))
function foldFilters(){
 if($('otherStatuses').contains(document.activeElement))extraFilters.focus({preventScroll:true})
 extraFilters.setAttribute('aria-expanded','false')
}
$('filters').onkeydown=e=>{if(e.key==='Escape'&&compact.matches)foldFilters()}
// Keep the same controls across live polls, in keyboard traversal order.
const filterButtons=filters.map(([text],i)=>{
 const b=button(text,()=>{
  resetBack();filter=i;creating=false
  if(compact.matches)foldFilters()
  paint()
 })
 b.dataset.status=['all','pending',...stateOrder][i]
 b.append(el('span',''))
 if(i<2)extraFilters.before(b)
 else $('otherStatuses').append(b)
 return b
})
const priority=t=>stateOrder.indexOf(kind(t))
const statusText=t=>activity(t,labels[kind(t)])
const statusClass=t=>({wait:'warn',issue:'error',review:'warn',work:'running',idle:'idle'})[kind(t)]
function order(a,b){
 const rank=priority(a)-priority(b)
 if(rank)return rank
 const stamp=(a.updated||0)-(b.updated||0)
 if(waiting(a))return Number(!!b.approvals?.length)-Number(!!a.approvals?.length)||stamp
 if(issue(a))return Number(a.status==='已停止')-Number(b.status==='已停止')||stamp
 return kind(a)==='review'?-stamp:0
}
function badge(t){
 const icon=el('i',t.provider==='Codex'?'':t.provider?.slice(0,1)||'·')
 icon.className='avatar'
 icon.setAttribute('aria-hidden','true')
 return icon
}
// Keep a single set of controls, including local-only actions, as the window resizes.
const tools=$('manageTools'),more=$('manageMore')
function closeTools(){
 more.setAttribute('aria-expanded','false')
}
function arrangeTools(){
 closeTools()
 if(remote||parked)return
 if(compact.matches){
  more.before($('commandButton'))
  $('local').prepend($('openProjects'))
 }else{
  $('systemMenu').before($('commandButton'))
  $('add').before($('openProjects'))
 }
}
more.onclick=()=>more.setAttribute('aria-expanded',String(more.getAttribute('aria-expanded')!=='true'))
tools.addEventListener('click',e=>{if(e.target.closest('button'))closeTools()})
compact.addEventListener('change',arrangeTools)
// Close both menus on outside interaction, including keyboard focus changes.
function dismissMenu(e){
 if(more.getAttribute('aria-expanded')==='true'){
  if(e.key==='Escape'){closeTools();more.focus()}
  else if(!tools.contains(e.target)&&!more.contains(e.target))closeTools()
 }
 const menu=$('detail').querySelector('details[open]')
 if(!menu)return
 if(e.key==='Escape'){
  menu.open=false;menu.querySelector('summary').focus()
 }else if(!menu.contains(e.target))menu.open=false
}
document.addEventListener('click',dismissMenu)
document.addEventListener('focusin',dismissMenu)
let returnList,returnProject
function resetBack(){
 returnList=returnProject=null
 $('returnToProject').hidden=true
}
function back(){
 const restore=returnProject||returnList
 resetBack()
 restore?.()
}
$('returnToProject').onclick=back
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape'||e.defaultPrevented||document.querySelector('dialog[open]'))return
 if(more.getAttribute('aria-expanded')==='true'||$('detail').querySelector('details[open]'))return dismissMenu(e)
 if(working||extraFilters.getAttribute('aria-expanded')==='true'||e.target===$('find'))return
 if(creating&&model?.tasks.length){e.preventDefault();$('cancelCreate').click()}
 else if(returnProject||returnList){e.preventDefault();back()}
})
const drafts=new Map(),folded=new Set()
const dispatchFiles=composerFiles($('dispatch'),$('task'))
const replyFiles=composerFiles($('send'),$('more'))
const localWrite=!remote&&!recordingMode&&!parked
const speech=localWrite?(await import('./voice-input.js')).voiceInput('manageMic',$('more'),{
 changed:busy=>{$('send').querySelector('.ink').disabled=busy||working}
}):null
if(speech){
 $('more').before(speech.status)
 $('send').querySelector('.ink').before(speech.mic)
}
const composing=()=>!!current&&($('more').value!==''||document.activeElement===$('more')||speech?.busy||replyFiles.has())
function recipient(node,parts){
 const addr=parts.filter(Boolean).join(' · ')
 if(node.dataset.addr===addr)return
 const bdi=el('bdi',addr)
 bdi.translate=false;node.dataset.addr=addr
 node.replaceChildren(document.createTextNode('发送给 '),bdi)
}
function switchTo(id){
 if(current===id)return
 if(current)drafts.set(current,$('more').value)
 current=id
 $('more').value=drafts.get(id)||''
}
function choose(id,fromList=false){
 resetBack()
 if(fromList){
  const scroll=$('people').scrollTop,y=scrollY
  returnList=()=>{
   const row=[...$('people').querySelectorAll('button')].find(b=>b.dataset.id===id)
   $('people').scrollTop=scroll
   scrollTo(0,y)
   const focus=row||$('find')
   focus.focus({preventScroll:true})
  }
 }
 switchTo(id);creating=false;paint()
 const row=$('people').querySelector('[aria-pressed=true]')
 if(row)row.closest('details').open=true
 if(compact.matches)$('view').scrollIntoView({block:'start'})
}
function showBoard(detail){
 window.dispatchEvent(new CustomEvent('office-projects',{detail}))
}
const briefs=new Map()
let draftProject
function selectBrief(key){
 if(!key||draftProject===key)return
 if(draftProject)briefs.set(draftProject,$('task').value)
 draftProject=key
 $('project').value=key
 $('task').value=briefs.get(key)||''
}
function newTask(){
 const scope=$('scope').value
 const key=scope||model.tasks.find(t=>t.id===current)?.key
 selectBrief(key)
 creating=true;paint();$('task').focus()
}
function renderFlows(jobs,tasks,label){
 const queue=$('queue')
 const seats=new Map(tasks.map(t=>[t.id,t]))
 const sig=JSON.stringify(jobs.map(f=>[f,label(f.key),f.lines?.map(l=>{
  const t=seats.get(l.id)
  return t&&[name(t),kind(t)]
 })]))
 if(queue.dataset.sig===sig)return
 queue.dataset.sig=sig;queue.hidden=!jobs.length
 const opened=new Set([...queue.querySelectorAll('details[open]')].map(n=>n.dataset.flow))
 const focus=queue.contains(document.activeElement)?document.activeElement.dataset.item:null
 const group=el('details',''),summary=el('summary','')
 group.dataset.flow='all';group.open=opened.has('all')
 summary.dataset.item='head'
 const ordered=jobs.slice().reverse().sort((a,b)=>Number(b.running)-Number(a.running))
 const items=el('div',''),normal=[]
 let blocked=0
 for(const [i,f] of ordered.entries()){
  const lines=f.lines||[]
  const row=el('details',''),heading=el('summary',''),goal=el('bdi',f.goal)
  row.dataset.flow=f.id||String(i)
  row.open=opened.has(row.dataset.flow)
  heading.dataset.item=row.dataset.flow
  const pending=lines.filter(l=>!l.endedAt&&l.state!=='已完成')
  const stuck=pending.find(l=>l.state==='等待审批'||seats.has(l.id)&&waiting(seats.get(l.id)))
  const problem=pending.find(l=>seats.has(l.id)&&issue(seats.get(l.id)))
  const active=stuck||problem||pending.at(-1)
  const needsAction=f.running?(stuck||f.paused||problem):/失败|出错|阻塞/.test(f.status||'')
  if(needsAction)blocked++
  const phase=f.running?(stuck?'待审批':problem?labels.issue:f.cancel?'已停止后续派发':f.paused?'全公司已暂停派单':'进行中'):f.status||'已完成'
  const project=el('bdi',label(f.key)||f.project||'')
  goal.translate=project.translate=false
  const status=el('small','')
  status.append(project,document.createTextNode(' · '+(f.mode==='lead'?'主管分工':'接力')+' · '+phase))
  if(f.total)status.append(document.createTextNode(' '+lines.filter(l=>l.state==='已完成').length+'/'+f.total))
  if(f.running&&active){
   const owner=seats.get(active.id),person=el('bdi',owner?name(owner):active.name)
   person.translate=false
   status.append(document.createTextNode(' · '+active.role+' '),person)
  }
  heading.append(goal,status);row.append(heading)
  for(const [index,line] of lines.entries()){
   const t=seats.get(line.id),entry=el('div','')
   const who=t?button(name(t),()=>{group.open=false;openSession(t.id)}):el('bdi',line.name)
   who.translate=false;who.dataset.item=row.dataset.flow+'-'+index
   const stage=el('span',line.state)
   if(f.running&&(line===stuck||line===problem)){
    stage.className='warn'
    stage.textContent=line===stuck?labels.wait:labels.issue
   }
   entry.append(el('small',line.role),who,stage)
   row.append(entry)
  }
  if(needsAction)items.append(row)
  else normal.push(row)
 }
 if(normal.length){
  const more=button('',()=>{
   const show=more.getAttribute('aria-expanded')!=='true'
   queue.dataset.showAll=String(show)
   expand(show)
  })
  more.className='otherFlows'
  function expand(show){
   more.setAttribute('aria-expanded',String(show))
   more.textContent=(show?'收起':'展开')+' · '+normal.length
   for(const row of normal)row.hidden=!show
  }
  if(blocked)items.append(more)
  expand(!blocked||queue.dataset.showAll==='true')
  items.append(...normal)
 }
 summary.append(el('strong','协作中心'),el('span','进行中 '+jobs.filter(f=>f.running).length))
 if(blocked)summary.append(el('span','待处理 '+blocked))
 group.append(summary,items)
 const pos=queue.querySelector('details>div')?.scrollTop||0
 queue.replaceChildren(group)
 items.scrollTop=pos
 if(focus)[...queue.querySelectorAll('[data-item]')].find(n=>n.dataset.item===focus)?.focus({preventScroll:true})
}
function openSession(id,restore){
 const target=model?.tasks.find(t=>t.id===id)
 if(!target)return say('会话已离线',true)
 if($('scope').value)$('scope').value=target.key
 $('find').value=''
 if(!filters[filter][1](target))filter=0
 choose(target.id)
 if(restore){
  returnProject=restore
  $('returnToProject').hidden=false
 }
}
function paint(){
 if(!model)return
 const {providers,projects,flows}=model
 const tasks=!projectsUI?model.tasks:projectsUI.visibleSeats(model.tasks)
 if(projectsUI)reviewIds=projectsUI.pendingReviews(tasks)
 const scopes=new Map(projects.map(p=>[p.key,preserveName(p.name)]))
 for(const t of tasks){scopes.set(t.key,preserveName(t.project));preserveName(name(t))}
 const label=key=>{
  const name=scopes.get(key)
  return [...scopes.values()].filter(v=>v===name).length>1?name+' · '+key.slice(0,5):name
 }
 select($('scope'),[['','全部项目'],...[...scopes.keys()].map(k=>[k,label(k)])])
 const key=$('scope').value
 const firstTask=creating&&!tasks.length
 $('workspace').classList.toggle('firstTask',firstTask)
 $('scope').hidden=firstTask||(!key&&scopes.size<2)
 $('filters').hidden=firstTask
 const q=$('find').value.trim().toLowerCase()
 const filtered=tasks.filter(t=>(!key||t.key===key)&&[t.project,name(t),t.provider,t.title,t.model].join(' ').toLowerCase().includes(q))
 const list=filtered.filter(filters[filter][1]).sort(order)
 // Keep the highlighted conversation while its item is open. Once an
 // approval resolves, any other urgent prompt takes precedence over review.
 const selected=list.find(t=>t.id===current)
 const advance=filter===1&&selected&&$('view').dataset.current===selected.id&&$('view').dataset.kind!==kind(selected)
 // Search and polling are not consent to redirect an unsent message.
 const locked=!creating&&composing()
 const t=locked?tasks.find(t=>t.id===current):advance?list[0]:selected||list[0]
 if(!creating&&!locked)switchTo(t?.id)
 $('lockedRecipient').hidden=!locked||!!selected
 $('empty').querySelector('h2').textContent=locked&&!t?'会话已离线':'没有匹配的会话'
 $('workspace').classList.toggle('detailFirst',!creating&&!!t&&(!!t.approvals?.length||!q&&list.length===1))
 $('openProjects').dataset.key=(creating&&$('project').value)||key||t?.key||projects[0]?.key||''
 const distinct=new Set(filtered.filter(pending).map(kind)).size
 filterButtons.forEach((b,i)=>{
  const count=filtered.filter(filters[i][1]).length
  if(b.lastChild.textContent!==String(count))b.lastChild.textContent=count
  b.lastChild.dataset.unit=tr('人')
  // An empty selected filter must remain visible until the user switches away.
  b.hidden=i!==0&&i!==filter&&(!count||i>=2&&i<=4&&distinct<2)
  b.setAttribute('aria-pressed',String(i===filter))
 })
 if(extraFilters.dataset.filter!==String(filter)){
  extraFilters.textContent=filter>1?filters[filter][0]:'筛选'
  extraFilters.classList.toggle('filtered',filter>1)
  extraFilters.dataset.filter=filter
 }
 extraFilters.hidden=!filterButtons.some((b,i)=>i>=2&&!b.hidden)
 if(extraFilters.hidden)foldFilters()
 renderFlows(recordingMode?[]:(flows||[]).filter(f=>!key||key===f.key),tasks,label)
 const allProjects=projects.map(p=>[p.key,label(p.key)])
 const available=Object.keys(providers).filter(k=>providers[k])
 const pinned=$('task').value!==''||dispatchFiles.has()
 // Don't silently redirect a drafted task if a project or provider goes offline.
 const offline=draftProject&&!projects.some(p=>p.key===draftProject)
 if(offline&&(pinned||creating))allProjects.push([draftProject,label(draftProject)||$('project').selectedOptions[0]?.text||draftProject])
 const provider=$('provider').value
 select($('project'),allProjects)
 if(draftProject&&$('project').value!==draftProject&&allProjects.some(([key])=>key===draftProject))$('project').value=draftProject
 selectBrief($('project').value)
 select($('provider'),[...available,...(pinned&&provider&&!available.includes(provider)?[provider]:[])].map(k=>[k,k]))
 const agent=$('provider').value
 const allowed=available.includes(agent)&&projects.some(p=>p.key===draftProject)
 const projectName=$('project').selectedOptions[0]?.text
 recipient($('dispatchTo'),[projectName,agent])
 $('dispatchTo').hidden=!agent||!projectName
 const sendTarget=$('startJob').querySelector('bdi')
 if(sendTarget.textContent!==(projectName||''))sendTarget.textContent=projectName||''
 dispatchFiles.select('new:'+draftProject+':'+agent,{project:draftProject,provider:agent,local:true,enabled:localWrite&&allowed&&creating,disabled:working})
 replyFiles.select('reply:'+current,{project:t?.key,provider:t?.provider,local:!!t?.number,enabled:localWrite&&!creating&&!!t?.steer,disabled:working})
 $('startJob').disabled=working||!allowed
 $('hint').textContent=offline&&creating?'该项目已离线，请返回会话列表重新选择。':pinned&&!allowed?'会话已变化，请重新选择':allowed?'使用本机权限，可能消耗额度或修改项目文件。':'未发现可用的 Agent。请先安装并登录，然后重启办公室。'
 $('makeTeam').hidden=!localWrite||!allowed
 $('cancelCreate').hidden=!tasks.length
 $('add').hidden=creating
 const groups=new Map()
 for(const t of list){
  if(!groups.has(t.key))groups.set(t.key,[])
  groups.get(t.key).push(t)
 }
 const people=$('people')
 const signature=JSON.stringify([list.map(t=>[t.id,t.key,label(t.key),name(t),t.provider,statusText(t),t.title,t.model,t.approvals?.length]),q,filter,key,!!tasks.length])
 if(people.dataset.sig!==signature){
  const sections=[]
  const focus=people.contains(document.activeElement)?document.activeElement:null
  const activeGroup=focus?.closest('details')?.dataset.project
  for(const [project,entries] of groups){
   const section=el('details',''),heading=el('summary','')
   section.className='sessionGroup';section.dataset.project=project
   const reveal=!!(q||filter||key)
   section.open=reveal||!folded.has(project)
   section.ontoggle=()=>{
    if(!section.isConnected||reveal)return
    if(section.open)folded.delete(project)
    else folded.add(project)
   }
   heading.append(el('strong',label(project)),el('small',entries.length))
   section.append(heading)
   for(const entry of entries){
    const b=button('',()=>choose(entry.id,true))
    const status=el('em',statusText(entry)+(entry.approvals?.length>1?' ×'+entry.approvals.length:''))
    status.className=statusClass(entry)
    b.append(badge(entry),el('b',name(entry)),status,el('span',entry.title||entry.model||entry.provider))
    b.dataset.state=kind(entry);b.dataset.id=entry.id;b.title=entry.title||entry.name;section.append(b)
   }
   sections.push(section)
  }
  if(!sections.length)sections.push(el('p',tasks.length?'没有匹配的会话':'派发任务后，会话将按项目显示。'))
  people.replaceChildren(...sections);people.dataset.sig=signature
  if(focus){
   const group=sections.find(s=>s.dataset.project===activeGroup)
   const target=focus.dataset.id?[...people.querySelectorAll('button')].find(b=>b.dataset.id===focus.dataset.id):group?.querySelector('summary')
   target?.focus({preventScroll:true})
  }
 }
 for(const b of people.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.id===current&&!creating))
 $('create').hidden=!creating;$('view').hidden=creating||!t;$('empty').hidden=creating||!!t
 speech?.bind(!creating&&t?.steer&&!working?JSON.stringify([t.id,t.key,t.ref]):'')
 if(speech)$('send').querySelector('.ink').disabled=working||speech.busy
 if(creating||!t)return
 $('view').dataset.current=t.id;$('view').dataset.kind=kind(t)
 const approvals=filtered.filter(s=>s.approvals?.length).sort(order).flatMap(s=>s.approvals.map(a=>[s.id,a.key]))
 const sig=JSON.stringify([t,name(t),label(t.key),statusText(t),t.approvals?.length?approvals:null])
 if($('detail').dataset.sig===sig)return
 $('detail').dataset.sig=sig
 const title=name(t)+' · '+label(t.key)
 const detail=$('detail'),ops=$('actions')
 function op(label,action){
  const message=action==='continue'?'向此会话发送「继续干活」':action==='close'?'关闭此会话，后续无法在原会话中追加指令':label
  const item=button(label,()=>{if(window.confirm(tr(message)+' · '+title+'?'))execute({action,id:t.id,ref:t.ref})})
  item.dataset.action=action;return item
 }
 const headline=el('div','');headline.className='headline'
 const identity=el('div','')
 const meta=el('small',[label(t.key),t.model||t.provider,t.tokens!=null?t.tokens+' tokens':''].filter((v,i)=>v&&!(i===1&&name(t).startsWith(v))).join('  ·  '))
 const state=el('em',statusText(t))
 state.className=statusClass(t)
 const heading=el('h2',''),identityName=el('span',name(t))
 identityName.translate=false;meta.translate=false;heading.append(identityName)
 heading.append(state)
 identity.append(heading,meta)
 headline.append(badge(t),identity)
 if(!remote&&!recordingMode){
  const menu=el('details',''),toggle=el('summary','…'),choices=el('div','')
  toggle.setAttribute('aria-label','更多操作');toggle.title='更多操作'
  choices.append(button('员工简历',()=>{menu.open=false;showBoard({key:t.key,person:t.id})}))
  if(!t.busy&&!t.manual)choices.append(op('关闭会话','close'))
  menu.append(toggle,choices);headline.append(menu)
 }
 detail.replaceChildren(headline)
 if(t.title&&t.title.trim()!==name(t).trim()){const intro=el('p',t.title);intro.translate=false;detail.append(intro)}
 if(t.background)detail.append(el('p','继续或追加会结束原后台进程并接续同一会话。'))
 if(t.approvals?.length&&approvals.some(([id])=>id===t.id)){
  const progress=el('span','')
  progress.id='approvalProgress'
  state.textContent='待审批 '+approvals.length
  progress.append(state)
  if(approvals.length>1){
   let index=approvals.findIndex(([id])=>id===t.id)
   const next=button('下一项',()=>{
    index=(index+1)%approvals.length
    const [id,key]=approvals[index]
    if(id!==current)choose(id)
    const box=[...detail.querySelectorAll('.review')].find(n=>n.dataset.key===String(key))
    box?.focus({preventScroll:true});box?.scrollIntoView({block:'center'})
   })
   progress.append(next)
  }
  heading.append(progress)
 }
 for(const a of t.approvals||[]){
  const box=el('section','');box.className='review';box.dataset.key=a.key;box.tabIndex=-1
  const decide=action=>{
   if(window.confirm(title+'\n'+tr(action==='allow'?'仅允许本次操作？':'拒绝本次操作？')+'\n'+a.detail))
    execute({action:'decision',id:t.id,ref:t.ref,text:JSON.stringify({action,key:a.key})})
  }
  const prompt=a.allow&&a.title==='运行命令'?'允许运行这条命令？':'等待你的授权 · '+a.title
  box.append(el('b',prompt),el('pre',a.detail),button('拒绝',()=>decide('deny')))
  if(a.allow){const yes=button('允许一次',()=>decide('allow'));yes.className='ink';box.append(yes)}
  detail.append(box)
 }
 if(waiting(t)&&!t.approvals?.length)detail.append(el('p','请在原客户端处理审批。'))
 if(issue(t)){
  const problem=diagnose(t)
  if(problem){
   const hint=el('section','')
   hint.className='diagnosis';hint.dataset.cause=problem.kind
   hint.append(el('b',problem.title),el('p',problem.advice))
   detail.append(hint)
  }
 }
 if(remote&&kind(t)==='review')detail.append(el('p','在电脑端查看交付并验收。'))
 if(!waiting(t)&&t.text){
  if(t.title?.trim()===t.text.trim()){
   if(running(t))detail.append(el('small','正在执行，等待首次输出…'))
  }
  else detail.append(el('h3',issue(t)?'异常信息':t.status==='已完成'?'本轮回复':'最新进度'),el('pre',t.text))
 }
 if(t.tempJob)detail.append(el('p','临时员工将在完成本阶段后自动释放。'))
 else if(t.manual&&!t.steer&&!t.stop&&!waiting(t))detail.append(el('p','这条会话仅供查看，请在原客户端操作。'))
 ops.replaceChildren()
 if(!remote&&!recordingMode&&t.status==='已完成'){
  const read=button(t.number?'查看交付':'任务看板',()=>showBoard({key:t.key,ref:t.number?t.id+'/'+t.ref:undefined}))
  read.className='ink'
  if(t.number)read.title='查看代码差异、验收或返工'
  ops.append(read)
 }
 if(t.stop)ops.append(op('中断','stop'))
 if(!t.busy&&t.steer)ops.append(op('继续','continue'))
 $('send').hidden=!t.steer
 recipient($('receiver'),[label(t.key),name(t)])
 $('more').placeholder=t.busy?'追加指令或调整方向…':'继续这条会话，补充新要求…'
 $('send').onsubmit=e=>{
  e.preventDefault()
  if(speech?.busy)return
  if(!t.background||confirm('接续此后台会话？'))execute({action:'steer',id:t.id,ref:t.ref,text:$('more').value},$('more'))
 }
}
async function refresh(){
 if(parked||remote&&!token||document.hidden)return
 const key=++request
 try{
  const data=await call(recordingMode?'recording':'snapshot')
  if(key!==request)return
  let minutes=10
  if(!remote)try{minutes=JSON.parse(localStorage.getItem('office-company-v1'))?.prefs?.minutes||10}catch{}
  for(const t of data.tasks)if(t.busy&&diagnose(t,Date.now(),minutes)?.kind==='stall')t.officeSignal='stall'
  const first=!model
  model=data
  if(recordingMode)creating=false
  else if(first)creating=!data.tasks.length
  else if(!data.tasks.length&&!$('find').value&&filter===0&&!composing())creating=true
  $('workspace').hidden=false;$('pair').hidden=true
  $('connection').dataset.ok=String(!data.offline)
  $('connection').textContent=data.offline?'外部发现不可用':remote?'手机已连接':'已连接'
  paint()
 }catch(e){
  $('connection').dataset.ok='false'
  $('connection').textContent='连接中断 · 重试中'
  if(!model&&!recordingMode)say(e.message,true)
 }
}
async function submit(data,files){
 const bundle=files?.payload()
 if(!bundle?.length)return call('command',data)
 const t=data.action==='steer'?model.tasks.find(t=>t.id===data.id):null
 const response=await files.post({...data,provider:t?.provider||data.provider,project:t?.key||data.project},bundle)
 const id=await response.text()
 if(!response.ok)throw Error(id)
 files.clear(bundle)
 return {id}
}
async function execute(data,input){
 if(recordingMode||working||!model)return
 working=true
 paint()
 const controls=[...document.querySelectorAll('#workspace button:enabled,#workspace textarea:enabled,#workspace select:enabled,#workspace input:enabled')]
 for(const n of controls)n.disabled=true
 try{
  const {id}=await submit(data,input===undefined?null:input===$('task')?dispatchFiles:replyFiles)
  if(input)input.value=''
  if(data.action==='run'){
   resetBack();briefs.delete(data.project)
   creating=false;filter=0;$('find').value=''
   if($('scope').value)$('scope').value=data.project
   folded.delete(data.project)
   $('people').dataset.sig=''
   switchTo(id)
  }
  if(data.action==='steer')drafts.delete(data.id)
  if(data.action==='close'){switchTo(null);drafts.delete(data.id)}
  say('操作已提交');await refresh()
 }catch(e){say(e.message,true);await refresh()}
 finally{working=false;for(const n of controls)n.disabled=false;paint()}
}
$('pairing').onsubmit=async e=>{
 e.preventDefault()
 try{
  const result=await call('pair',{pin:$('pin').value})
  $('pin').value='';token=sessionStorage.officePair=result.token
  await refresh()
 }catch(err){say(err.message,true)}
}
$('project').onchange=()=>{
 const key=$('project').value
 selectBrief(key)
 $('openProjects').dataset.key=key
 if($('scope').value)$('scope').value=key
 paint()
}
$('provider').onchange=paint
$('lockedRecipient').querySelector('button').onclick=()=>openSession(current)
$('add').onclick=newTask
$('cancelCreate').onclick=()=>{creating=false;paint()}
$('scope').onchange=()=>{
 resetBack()
 if($('scope').value&&model.tasks.find(t=>t.id===current)?.key!==$('scope').value)switchTo(null)
 filter=0;$('find').value=''
 creating=!recordingMode&&!model.tasks.length
 if(!model.tasks.length)selectBrief($('scope').value)
 paint()
}
$('find').oninput=()=>{resetBack();creating=false;paint()}
$('resetFilters').onclick=()=>{$('scope').value='';$('scope').onchange()}
$('makeTeam').onclick=()=>{
 if(dispatchFiles.has())return say('附件请先发送给单个 Agent',true)
 showBoard({key:$('project').value,tab:2,draft:$('task').value})
}
window.addEventListener('office-pending',()=>{
 if(!model)return
 $('scope').value='';$('find').value=''
 filter=1;creating=false;paint()
})
window.addEventListener('office-session',async e=>{
 await refresh()
 openSession(e.detail,e.returnToProject)
})
$('dispatch').onsubmit=e=>{
 e.preventDefault()
 if($('startJob').disabled||$('project').value!==draftProject)return
 execute({action:'run',provider:$('provider').value,project:draftProject,text:$('task').value},$('task'))
}
if(!remote){
 const {install}=await import('/system.js')
 install(false,()=>model?{tasks:projectsUI.visibleSeats(model.tasks).map(t=>({...t,name:name(t)})),projects:model.projects}:null)
 window.addEventListener('office-cards',()=>{paint();refresh()})
 window.addEventListener('storage',e=>{if(e.key==='office-tickets-v1'||e.key==='office-detached-v1'){paint();refresh()}})
 for(const b of $('local').querySelectorAll('[data-office-brief],[data-office-journal]'))b.hidden=!localWrite
 $('local').hidden=parked
 $('openProjects').hidden=parked
 if(parked){
  $('park').hidden=false;$('connection').textContent='已隐藏'
  $('resume').onclick=()=>location.replace('/manage')
 }else localStorage.officeMode='manage'
}else if(!token)pair()
arrangeTools()
if(!parked){
 let timer
 async function poll(){clearTimeout(timer);await refresh();clearTimeout(timer);timer=setTimeout(poll,remote?3800:2600)}
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll()})
 poll()
}
