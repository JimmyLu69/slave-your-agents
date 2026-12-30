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
  filter=i;creating=false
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
const statusText=t=>labels[kind(t)]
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
document.addEventListener('keydown',e=>{if(e.key==='Escape')dismissMenu(e)})
const drafts=new Map(),folded=new Set()
function switchTo(id){
 if(current===id)return
 if(current)drafts.set(current,$('more').value)
 current=id
 $('more').value=drafts.get(id)||''
}
function choose(id){
 switchTo(id);creating=false;paint()
 const row=$('people').querySelector('[aria-pressed=true]')
 if(row)row.closest('details').open=true
 if(compact.matches)$('view').scrollIntoView({block:'start'})
}
function showBoard(detail){
 window.dispatchEvent(new CustomEvent('office-projects',{detail}))
}
const briefs=new Map()
function selectBrief(key){
 const old=$('project').value
 if(!key||old===key||!model.projects.some(p=>p.key===key))return
 if(old)briefs.set(old,$('task').value)
 $('project').value=key
 $('task').value=briefs.get(key)||''
}
function newTask(){
 const scope=$('scope').value
 const key=scope||model.tasks.find(t=>t.id===current)?.key
 selectBrief(key)
 creating=true;paint();$('task').focus()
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
 const t=advance?list[0]:selected||list[0]
 if(!creating)switchTo(t?.id)
 $('workspace').classList.toggle('detailFirst',!creating&&!!t&&(!!t.approvals?.length||!q&&list.length===1))
 $('openProjects').dataset.key=(creating&&$('project').value)||key||t?.key||projects[0]?.key||''
 const distinct=new Set(filtered.filter(pending).map(kind)).size
 filterButtons.forEach((b,i)=>{
  const count=filtered.filter(filters[i][1]).length
  if(b.lastChild.textContent!==String(count))b.lastChild.textContent=count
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
 const jobs=flows.filter(f=>f.running&&(!key||f.key===key))
 $('queue').hidden=!jobs.length
 $('queue').replaceChildren(...jobs.slice(-3).map(f=>el('p',(f.mode==='lead'?'主管分工':'接力')+' · '+(f.status||'进行中')+'　'+f.goal.slice(0,100))))
 select($('project'),projects.map(p=>[p.key,label(p.key)]))
 select($('provider'),Object.keys(providers).filter(k=>providers[k]).map(k=>[k,k]))
 const allowed=!!$('provider').value&&!!$('project').value
 $('startJob').disabled=working||!allowed
 $('hint').textContent=allowed?'使用本机权限，可能消耗额度或修改项目文件。':'未发现可用的 Agent。请先安装并登录，然后重启办公室。'
 $('makeTeam').hidden=remote||!allowed
 $('cancelCreate').hidden=!tasks.length
 $('add').hidden=creating
 const groups=new Map()
 for(const t of list){
  if(!groups.has(t.key))groups.set(t.key,[])
  groups.get(t.key).push(t)
 }
 const people=$('people')
 const signature=JSON.stringify([list.map(t=>[t.id,t.key,label(t.key),name(t),t.provider,statusText(t),t.title,t.model]),q,filter,key,!!tasks.length])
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
    const b=button('',()=>choose(entry.id))
    const status=el('em',statusText(entry))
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
 if(creating||!t)return
 $('view').dataset.current=t.id;$('view').dataset.kind=kind(t)
 const sig=JSON.stringify([t,name(t),label(t.key),statusText(t)])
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
 if(t.title){const intro=el('p',t.title);intro.translate=false;detail.append(intro)}
 if(t.background)detail.append(el('p','继续或追加会结束原后台进程并接续同一会话。'))
 for(const a of t.approvals||[]){
  const box=el('section','');box.className='review'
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
  if(running(t)&&t.title?.trim()===t.text.trim())detail.append(el('small','正在执行，等待首次输出…'))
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
 $('receiver').replaceChildren(document.createTextNode('发送给 '),el('bdi',name(t)))
 $('receiver').lastChild.translate=false
 $('more').placeholder=t.busy?'追加指令或调整方向…':'继续这条会话，补充新要求…'
 $('send').onsubmit=e=>{
  e.preventDefault()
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
  else if(!data.tasks.length&&!$('find').value&&filter===0)creating=true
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
async function execute(data,input){
 if(recordingMode||working||!model)return
 working=true
 const controls=[...document.querySelectorAll('#workspace button:enabled,#workspace textarea:enabled,#workspace select:enabled,#workspace input:enabled')]
 for(const n of controls)n.disabled=true
 try{
  const {id}=await call('command',data)
  if(input)input.value=''
  if(data.action==='run'){
   briefs.delete(data.project)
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
 $('openProjects').dataset.key=key
 if($('scope').value)$('scope').value=key
 paint()
}
$('add').onclick=newTask
$('cancelCreate').onclick=()=>{creating=false;paint()}
$('scope').onchange=()=>{
 filter=0;$('find').value=''
 creating=!recordingMode&&!model.tasks.length
 if(!model.tasks.length)selectBrief($('scope').value)
 paint()
}
$('find').oninput=()=>{creating=false;paint()}
$('resetFilters').onclick=()=>{$('scope').value='';$('scope').onchange()}
$('makeTeam').onclick=()=>showBoard({key:$('project').value,tab:2,draft:$('task').value})
window.addEventListener('office-pending',()=>{
 if(!model)return
 $('scope').value='';$('find').value=''
 filter=1;creating=false;paint()
})
window.addEventListener('office-session',async e=>{
 await refresh()
 const target=model?.tasks.find(t=>t.id===e.detail)
 if(!target)return say('会话已离线',true)
 if($('scope').value)$('scope').value=target.key
 $('find').value=''
 if(!filters[filter][1](target))filter=0
 choose(target.id)
})
$('dispatch').onsubmit=e=>{
 e.preventDefault()
 execute({action:'run',provider:$('provider').value,project:$('project').value,text:$('task').value},$('task'))
}
if(!remote){
 const {install}=await import('/system.js')
 install(false,()=>model?{tasks:projectsUI.visibleSeats(model.tasks).map(t=>({...t,name:name(t)})),projects:model.projects}:null)
 window.addEventListener('office-cards',()=>{paint();refresh()})
 window.addEventListener('storage',e=>{if(e.key==='office-tickets-v1'||e.key==='office-detached-v1'){paint();refresh()}})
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
