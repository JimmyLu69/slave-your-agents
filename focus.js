import {currentLanguage} from './language.js'
import {sessionLabel} from './session-state.js'

// Reinitialise the whole view on a mode switch. This drops scene textures,
// GPU buffers and cached previews instead of covering live data with a blur.
export const publicDemo=typeof document!=='undefined'&&document.documentElement.dataset.officeDemo==='1'
export const recordingMode=publicDemo||typeof window!=='undefined'&&location.protocol!=='https:'&&localStorage.officeRecording==='1'
const $=id=>document.getElementById(id)
function node(tag,text){
 const n=document.createElement(tag)
 if(text!=null)n.textContent=text
 return n
}
function simpleGuide(){
 const nav=$('guide'),top=$('statusTools'),toggle=$('simpleHud')
 const live=[$('state'),$('attention'),$('pendingEntry')]
 for(const item of live)item.disabled=true
 window.addEventListener('office-ready',()=>{for(const item of live)item.disabled=false},{once:true})
 function show(simple){
  document.documentElement.classList.toggle('simpleHud',simple)
  toggle.setAttribute('aria-pressed',String(simple))
  toggle.textContent=simple?'完整界面':'精简界面'
  if(simple){
   nav.insertBefore($('attention'),$('pendingEntry'))
   nav.insertBefore($('state'),$('openProjects'))
   $('place').prepend($('map'))
  }else{
   top.append($('attention'),$('state'))
   nav.insertBefore($('map'),$('returnMeeting'))
  }
 }
 show(localStorage.officeSimple!=='0')
 toggle.onclick=()=>{
  const simple=localStorage.officeSimple==='0'
  localStorage.officeSimple=simple?'1':'0'
  show(simple)
 }
 $('pendingEntry').onclick=()=>$('attention').click()
}

function digest(api){
 const stack=$('officeNotices'),trigger=$('readDigest')
 const panel=node('section'),body=node('div'),toggle=node('button'),content=node('div'),close=node('button','×')
 panel.id='awayDigest';panel.hidden=true;panel.setAttribute('aria-live','polite')
 close.setAttribute('aria-label','关闭')
 close.onclick=()=>{panel.hidden=true}
 toggle.id='digestToggle';content.id='digestContent'
 toggle.setAttribute('aria-controls',content.id)
 function expand(open){
  toggle.setAttribute('aria-expanded',String(open))
  content.hidden=!open
 }
 toggle.onclick=()=>expand(content.hidden)
 body.append(toggle,content);panel.append(body,close)
 if(stack)stack.append(panel)
 else $('workspace').querySelector('.title').after(panel)
 let saved,request=0
 const stamp=()=>{localStorage.officeLastHere=String(Date.now())}
 function metrics(report){
  const line=node('div')
  line.className='digestCounts'
  const metric=(name,n)=>{const item=node('span',name+' ');item.append(node('b',n));line.append(item)}
  if(report.done||report===saved)metric('已完成',report.done)
  if(report.failed||report===saved)metric('出错',report.failed)
  if(report.stopped)metric('已停止',report.stopped)
  if(report.waiting)metric('待审批',report.waiting)
  if(report.known){
   const usd=report.cost
   metric('费用',usd>0&&usd<.0001?'<$0.0001':'$'+Number(usd.toFixed(4)))
  }
  if(report.unknown)metric('费用未知',report.unknown+' 轮')
  return line
 }
 function display(report,manual=false){
  const fmt=new Intl.DateTimeFormat(currentLanguage(),{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
  const counts=node('span')
  for(const [label,value] of [['已完成',report.done],['出错',report.failed],['已停止',report.stopped],['待审批',report.waiting]]){
   if(value)counts.append(node('span',label+' '+value))
  }
  toggle.replaceChildren(node('strong','离开期间'),counts)
  expand(manual||!stack&&matchMedia('(min-width:861px)').matches)
  content.replaceChildren(node('small',fmt.format(report.since)+' – '+fmt.format(report.until)),metrics(report))
  if(report.limited)content.append(node('small','仅统计保留的记录'))
  if(report.projects.length){
   const groups=node('details'),open=node('button','待处理')
   groups.append(node('summary','项目 · '+report.projects.length))
   for(const row of report.projects){
    const name=node('bdi',row.name||row.key?.slice(0,5)||'—')
    name.translate=false
    groups.append(name,metrics(row))
   }
   open.id='digestNext'
   open.onclick=()=>{
    panel.hidden=true
    if($('attention'))$('attention').click()
    else window.dispatchEvent(new Event('office-pending'))
   }
   const detail=node('button','逐项回顾')
   detail.id='digestReview'
   detail.onclick=()=>{
    panel.hidden=true
    window.dispatchEvent(new CustomEvent('office-brief',{detail:{since:report.since,until:report.until}}))
   }
   content.append(open,detail,groups)
  }
  panel.hidden=false
 }
 trigger.onclick=()=>{
  if(!saved)return
  stack?.querySelector('.reportMore[aria-expanded=true]')?.click()
  display(saved,true)
  toggle.scrollIntoView({block:'nearest'})
  toggle.focus({preventScroll:true})
 }
 trigger.hidden=true
 function resume(){
  if(document.hidden)return
  const since=Number(localStorage.officeLastHere),until=Date.now()
  stamp()
  if(!since||since>=until)return
  const seq=++request
  api('away',{since}).then(report=>{
   if(request!==seq||document.hidden)return
   const changed=report.done+report.failed+report.stopped>0
   if(!changed&&!report.waiting)return
   saved=report;trigger.hidden=false
   if(changed||report.waiting&&until-since>30000)display(report)
  }).catch(()=>{})
 }
 // The heartbeat bounds the gap left by an unclean exit. Background tabs
 // must never replace a newer timestamp belonging to another visible tab.
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stamp();else resume()})
 window.addEventListener('pagehide',()=>{if(!document.hidden)stamp()})
 window.addEventListener('pageshow',e=>{if(e.persisted)resume()})
 setInterval(()=>{if(!document.hidden)stamp()},20000)
 resume()
}

let people=[]
function list(){
 const root=$('safeTeam')
 if(!root)return
 root.replaceChildren(...people.map(t=>{
  const row=node('div')
  row.append(node('span',t.name),node('small',t.project),node('b',sessionLabel(t)))
  return row
 }))
 if(!people.length)root.textContent='暂无会话'
}
export function showTeam(id,pending=false){
 if(publicDemo){
  document.exitPointerLock?.()
  window.dispatchEvent(new CustomEvent('demo-open',{detail:{id,pending}}))
  return
 }
 const dialog=$('safeRoster')
 if(!dialog||dialog.open)return
 if(document.pointerLockElement)document.exitPointerLock()
 $('officeMore').open=false
 list();dialog.showModal()
}
export async function recordingPacket(){
 const data=publicDemo?(await import('/demo.js')).roster():await livePacket()
 async function livePacket(){
 const res=await fetch('/desk/recording',{method:'POST',headers:{'Content-Type':'text/plain'},body:'{}',signal:AbortSignal.timeout(12000)})
 if(!res.ok)throw Error()
 return res.json()
 }
 people=data.tasks
 if(!publicDemo&&$('safeRoster')?.open)list()
 return {providers:{},flows:[],departures:[],
  tasks:data.tasks.map(t=>({...t,project:{key:t.key,name:t.project,cwd:''},messages:[],log:'',hireName:t.name})),
  workspaces:data.projects.map(p=>({project:{...p,cwd:''},revision:0}))}
}
function readOnlyScene(){
 if($('playOnly'))$('playOnly').hidden=true
 const dialog=node('dialog'),head=node('div'),team=node('section'),btn=node('button','关闭')
 team.id='safeTeam';dialog.id='safeRoster'
 head.append(node('strong','录屏模式 · 只读'),btn);dialog.append(head,team)
 if(!publicDemo)document.body.append(dialog)
 btn.onclick=()=>dialog.close()
 const route=e=>{
  e.preventDefault();e.stopImmediatePropagation();showTeam(null,!!e.target.closest?.('#attention,#pendingEntry,#openOps'))
 }
 document.addEventListener('click',e=>{
  if(e.target.closest('#openProjects,#state,#pendingEntry,#attention,#openOps'))route(e)
 },true)
 window.addEventListener('keydown',e=>{
  if(e.target.closest?.('input,select,textarea,dialog'))return
  if(['KeyK','KeyP','KeyO','KeyI','KeyB','F8','Tab'].includes(e.code))route(e)
 },true)
 // Keep game-only controls and movement available. Other menus can include
 // saved notes, app diagnostics or custom links and must stay off camera.
 const observer=new MutationObserver(()=>{
  for(const d of document.querySelectorAll('dialog[open]:not(#safeRoster):not(#liftTrip)'))d.close()
 })
 observer.observe(document.body,{attributes:true,subtree:true,attributeFilter:['open']})
 document.querySelector('[aria-controls=teamTools]').setAttribute('aria-pressed','false')
 document.querySelector('[aria-controls=systemTools]').setAttribute('aria-pressed','true')
 $('teamTools').hidden=true;$('systemTools').hidden=false
}
export function installFocus(scene,api){
 if(scene)simpleGuide()
 const toggle=$('recording')
 if(publicDemo){
  document.documentElement.classList.add('recording')
  toggle.hidden=true
  if(scene)readOnlyScene()
  return
 }
 const reload=()=>{
  document.documentElement.style.visibility='hidden'
  location.reload()
 }
 toggle.onclick=()=>{
  localStorage.officeRecording=recordingMode?'0':'1'
  reload()
 }
 window.addEventListener('storage',e=>{
  if((e.key==='officeRecording'||!e.key)&&recordingMode!==(localStorage.officeRecording==='1'))reload()
 })
 window.addEventListener('pageshow',e=>{if(e.persisted&&recordingMode!==(localStorage.officeRecording==='1'))reload()})
 if(recordingMode){
  document.documentElement.classList.add('recording')
  toggle.textContent='退出录屏模式'
  if(scene)readOnlyScene()
 }else digest(api)
}
