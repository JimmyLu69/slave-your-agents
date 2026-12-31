import {recommend,verdict,retest as retestText,confirmReview} from './work-rules.js'
import {tr,currentLanguage,ask as confirm} from './language.js'
import {annotate} from './feedback.js'
import {sessionLabel} from './session-state.js'
import {dispatchControl} from './dispatch-desk.js'
const node=(tag,text='',cls='')=>{
 const n=document.createElement(tag)
 n.textContent=text
 if(cls)n.className=cls
 return n
}
const verbatim=(tag,value)=>{const el=node(tag,value);el.translate=false;return el}
function group(cls,...children){
 const g=node('div','',cls)
 g.append(...children);return g
}
const line=(...c)=>group('prLine',...c)
const label=(text,input)=>{const n=node('label',text);n.append(input);return n}
const money=n=>n==null?'未上报':'$'+n.toFixed(4)
const time=at=>new Date(at).toLocaleString(currentLanguage())
const store='office-tickets-v1'
function cards(){
 try{
  const rows=JSON.parse(localStorage.getItem(store))
  return Array.isArray(rows)?rows.filter(r=>r&&typeof r==='object'):[]
 }catch{return []}
}
function save(rows){
 localStorage.setItem(store,JSON.stringify(rows))
 window.dispatchEvent(new Event('office-cards'))
}
function select(items,value){
 const n=node('select')
 n.append(...items.map(([id,label])=>new Option(label,id)))
 if(value&&items.some(([id])=>id===value))n.value=value
 return n
}
function metric(label,value){return group('prMetric',node('small',label),node('strong',value))}
function input(id,placeholder,tag='input'){
 const n=node(tag);n.id=id;n.placeholder=placeholder
 if(tag==='textarea')n.maxLength=6000
 return n
}
const inProgress=t=>t.busy&&!['等待确认','出错','多个来源'].includes(t.status)
const tag=(t)=>[t.key,t.id,t.statusKey].join('/')
function ticketFor(rows,t){
 return rows.find(c=>c.project===t.key&&c.owner===t.id&&c.lane>0&&
  (c.nativeKey?c.nativeKey===tag(t):t.number?c.round===t.ref:c.bound&&c.bound===t.lastPrompt))
}
// A removed external seat stays hidden on this device, including on the board.
export function visibleSeats(tasks){
 try{
  const hidden=new Set(JSON.parse(localStorage.getItem('office-detached-v1')||'[]'))
  return tasks.filter(t=>!t.manual||!hidden.has(t.id))
 }catch{return tasks}
}
// The lightweight dashboard reads the same round-specific receipt as the board.
export function pendingReviews(tasks){
 const rows=cards()
 return new Set(tasks.filter(t=>{
  if(t.status!=='已完成'||t.busy)return false
  if(t.review)return t.review==='pending'
  const c=ticketFor(rows,t)
  return !c?.blocked&&c?.lane!==3
 }).map(t=>t.id))
}
// Keep deep links from the workbench, 3D rooms and management view on one board.
const tabs=['任务看板','员工简历','自动招聘','代码验收','项目设置','绩效考核','项目会议','招聘','离职记录','项目时间线','任务依赖']
const dayOf=at=>{
 const d=new Date(at)
 return [d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,'0')).join('-')
}
const teamPages=[5,1,7,2,8],staffPages={5:'review',7:'hire',8:'history'}
export function openProjects(api,initial,views={}){
 const existing=document.getElementById('prCenter')
 if(existing?.open)return existing.dispatchEvent(new CustomEvent('navigate',{detail:initial}))
 existing?.onclose?.()
 if(!document.getElementById('prStyles')){
  const css=node('link');css.rel='stylesheet';css.href='/projects.css';css.id='prStyles';document.head.append(css)
 }
 const panel=node('dialog');panel.id='prCenter';panel.setAttribute('aria-label','项目')
 const top=line(),nav=group('prTabs'),body=node('section'),foot=node('output')
 const reviewActions=group('prReviewActions')
 document.body.append(panel);panel.append(top,nav,body,group('prFoot',reviewActions,foot))
 let ticket=initial.ticket
 let allStaff=!!initial.allStaff
 const teamView=()=>tab===5||tab===8
 const locked=()=>sending||views.tools?.busy()||views.people?.busy()
 const parked=document.getElementById('projectViews')
 const panes=parked?[parked.querySelector('#people'),document.getElementById('planning')]:[]
 function release(){
  for(const view of panes)if(view&&body.contains(view))parked.append(view)
 }
 function mount(view){
  body.append(view);view.hidden=false
 }
 let key=initial.key,tab=initial.person?1:initial.ref?3:initial.tab??0,person=initial.person,ref=initial.ref
 let refreshing=false,dependencyDraft,day='',personFilter=''
 let receipts=new Set()
 const expandedBoards=initial.restore?.expandedBoards||new Set()
 const boardOffsets=initial.restore?.boardOffsets||new Map()
 const revisions=initial.restore?.revisions||new Map()
 let restoreScroll=initial.restore?.scroll
 let fromBoard=initial.restore?.fromBoard||false
 function rememberBoard(){
  if(tab!==0||!state||!body.querySelector('.prBoard'))return
  const target=document.activeElement?.closest('article')?.dataset.report
  boardOffsets.set(state.project.key,{y:body.scrollTop,outer:panel.scrollTop,target})
 }
 const status=t=>sessionLabel(t,receipts.has(t.id))
 let state,serial=0,sending=false,dragging=false,timer,overlay,signature='',edit='',draft=initial.draft||''
 const action=(name,data={})=>api('project',{...data,key,action:name})
 function tell(message){foot.textContent=message}
 function button(text,fn,cls=''){
  const b=node('button',text,cls);b.type='button'
  b.onclick=async()=>{
   if(locked())return
   try{tell('');await fn()}catch(e){tell(e.message)}
  }
  return b
 }
 async function submit(fn){
  if(sending)return
  sending=true
  panel.setAttribute('aria-busy','true')
  try{await fn()}finally{sending=false;panel.removeAttribute('aria-busy')}
 }
 function go(i){
  rememberBoard()
  if(i!==3||tab!==3)fromBoard=i===3&&tab===0
  if(![5,8].includes(i))allStaff=false
  if(i!==10)dependencyDraft=null
  tab=i;overlay=null;signature='';edit='';tell('')
  return refresh()
 }
 panel.addEventListener('navigate',({detail:d})=>{
  if(locked())return
  if(d.key&&d.key!==key){dependencyDraft=null;personFilter=''}
  ticket=d.ticket
  key=d.key||key;ref=d.ref;person=d.person;draft=d.draft||'';allStaff=!!d.allStaff
  go(d.person?1:d.ref?3:d.tab??0)
 })
 function navigation(){
  const team=teamPages.includes(tab)
  const navItem=(i,title=tabs[i],current=tab===i)=>{
   const b=button(title,()=>go(i),current?'sel':'')
   b.setAttribute('aria-pressed',String(current))
   b.dataset.view=i
   return b
  }
  const items=[navItem(0,tabs[0],tab===0||tab===10||tab===11),navItem(views.people?5:1,'团队',team)]
  if(views.tools)items.push(navItem(6))
  items.push(navItem(3),navItem(9),navItem(4))
  if(state.dispatch)items.push(navItem(12,state.dispatch.paused?'全公司已暂停派单':'全局派单管理'))
  nav.replaceChildren(...items)
  if(!team)return
  const sub=group('prTeam')
  for(const i of teamPages){
   if(!views.people&&staffPages[i])continue
   const b=navItem(i)
   if(staffPages[i])b.dataset.hr=staffPages[i]
   sub.append(b)
  }
  body.append(sub)
 }
 function header(){
  const {projects,project,spent,prefs,tasks}=state
  if(tab===12){
   top.replaceChildren(node('h2','全局派单管理','prGlobalTitle'),button('关闭',()=>panel.close(),'prClose'))
   navigation()
   return
  }
  const picker=select(projects.map(p=>[p.key,p.name+(projects.filter(q=>q.name===p.name).length>1?' / '+p.key.slice(0,5):'')]),key)
  if(teamView()){
   picker.prepend(new Option('所有项目',''))
   picker.value=allStaff?'':key
  }
  picker.id='prScope';picker.setAttribute('aria-label','切换项目')
  picker.onchange=()=>{
   if(locked()){picker.value=allStaff?'':key;return}
   allStaff=teamView()&&!picker.value
   if(picker.value)key=picker.value
   ref=person=undefined;draft='';personFilter='';dependencyDraft=null
   go(teamPages.includes(tab)||[6,9,10,11].includes(tab)?tab:0)
  }
  const floors=JSON.parse(localStorage.getItem('office-levels')||'[]')
  for(const p of projects)if(!floors.includes(p.key))floors.push(p.key)
  localStorage.setItem('office-levels',JSON.stringify(floors))
  const floor=(69+floors.indexOf(project.key))+'F'
  const trip=document.getElementById('officeMore')?button(floor+' · 前往楼层',()=>{
   panel.close();window.dispatchEvent(new CustomEvent('project-trip',{detail:key}))
  }):node('small',floor)
  const price=spent.cost||spent.estimate?money(spent.cost+spent.estimate)+(spent.estimate?' 含估算':''):spent.unknown||spent.unpriced?'费用未上报':money(0)
  top.replaceChildren(node('h2','项目'),picker,trip,node('small',tasks.length+' 人 · '+tasks.filter(inProgress).length+' 进行中 · '+tasks.filter(t=>t.status==='等待确认').length+' 等待授权'),
   node('small',(spent.over?'预算预警　':'今日 ')+price+(prefs.usd?' / $'+prefs.usd:'')+' · '+spent.tokens.toLocaleString(currentLanguage())+' tokens',spent.over?'prWarn':''),
   button('关闭',()=>panel.close(),'prClose'))
  if(allStaff){
   for(const child of [...top.children].slice(2,-1))child.hidden=true
  }
  navigation()
  if(state.storageError)tell('本机履历文件不可用，本次改动仅保留到服务关闭。')
 }
 async function refresh(soft=false){
  if(soft&&refreshing)return
  const id=soft?serial:++serial
  if(!soft){body.inert=true;nav.inert=true;top.inert=true;reviewActions.inert=true}
  refreshing=true
  try{
   const data=await api('projects',{key,view:tab===9?'timeline':tab===10?'dependencies':[11,12].includes(tab)?'dispatch':undefined})
   if(id!==serial||!panel.open||soft&&(overlay||sending||dragging||panel.querySelector('select:focus,textarea:focus,input:focus')))return
   if(key&&key!==data.project.key&&!allStaff){
    release();reviewActions.replaceChildren();body.replaceChildren(node('p','该项目已离线，请返回会话列表重新选择。'),button('关闭',()=>panel.close()))
    top.replaceChildren();nav.replaceChildren();return
   }
   data.tasks=visibleSeats(data.tasks)
   data.dependencies??=[]
   if(tab===11&&!data.dispatch?.local)tab=0
   state=data;key=data.project.key
   receipts=pendingReviews(data.tasks)
   const token=JSON.stringify([tab,key,data.tasks.map(t=>[t.id,t.ref,t.status,t.approvals?.map(a=>a.key),tab===9?t.updated:null]),data.reports,data.clashes,data.jobs,data.dependencies,data.spent,data.dispatch,cards(),tab===9?dayOf(Date.now()):null])
   if(soft&&signature===token)return
   signature=token
   if(soft&&tab===2){if(!state.project.external)renderJobs();return}
   release()
   if(!soft){body.scrollTop=0;panel.scrollTop=0}
   reviewActions.replaceChildren();body.replaceChildren()
   header()
   if(staffPages[tab]&&views.people){
    mount(panes[0])
    views.people.show(staffPages[tab],allStaff?'':key)
   }
   if(tab===6&&views.tools){
    mount(panes[1])
    views.tools.meeting(data.project)
   }
   if(tab===0)board()
   if(tab===1)resume()
   if(tab===2)recruit()
   if(tab===3)await review(id)
   if(tab===4)settings()
   if(tab===9)timeline()
   if(tab===10)dependencies()
   if(tab===11)dispatchPanel()?.show()
   if(tab===12)dispatchPanel()?.showGlobal()
   if(!soft&&serial===id){
    if(tab===0&&ticket){
     const target=[...body.querySelectorAll('article[data-ticket]')].find(c=>c.dataset.ticket===ticket)
     ticket=null
     if(target)requestAnimationFrame(()=>{
      if(serial!==id||!panel.open)return
      target.tabIndex=-1
      target.focus({preventScroll:true})
      target.scrollIntoView({block:'nearest',inline:'nearest'})
     })
    }
    const position=restoreScroll||(tab===0&&boardOffsets.get(key))
    restoreScroll=null
    if(position){
     body.scrollTop=position.y;panel.scrollTop=position.outer
     if(tab===0&&position.target)requestAnimationFrame(()=>{
      if(serial!==id||!panel.open)return
      const card=[...body.querySelectorAll('[data-report]')].find(c=>c.dataset.report===position.target)
      card?.querySelector('button')?.focus({preventScroll:true})
     })
    }
   }
  }catch(e){
   if(id!==serial)return
   tell(e.message)
   if(!soft&&(!state||state.project.key!==key)){
    release();reviewActions.replaceChildren();top.replaceChildren();nav.replaceChildren()
    body.replaceChildren(button('关闭',()=>panel.close()))
   }
  }finally{
   if(id===serial){refreshing=false;body.inert=false;nav.inert=false;top.inert=false;reviewActions.inert=false}
  }
 }
 function sessionButton(t){
  return button('打开会话',()=>{
   rememberBoard()
   const restore={expandedBoards,boardOffsets,revisions,fromBoard,scroll:{y:body.scrollTop,outer:panel.scrollTop}}
   const source={key,tab,allStaff,person:tab===1?person:undefined,ref:tab===3?ref:undefined,draft,restore}
   const event=new CustomEvent('office-session',{detail:t.id})
   event.returnToProject=()=>openProjects(api,source,views)
   panel.close()
   window.dispatchEvent(event)
  })
 }
 function dispatchPanel(){
  return dispatchControl({state,api,body,go,button,tell,submit,node,group,line,reassign(row){
   if(row.kind==='dependency'){
    dependencyDraft={text:row.queue[0],accept:row.accept}
    return go(10)
   }
   draft=row.queue[0]
   return go(2)
  }})
 }
 function board(){
  const rows=cards().filter(c=>c.project===key)
  const list=state.tasks
  const editor=group('prEditor')
  function addMonitor(n,id){
   if(views.tools&&state.tasks.some(t=>t.id===id))n.lastChild.append(button('屏幕',()=>views.tools.watchDesk(id)))
  }
  const names=['待办','进行中','待处理','已完成']
  const lanes=names.map(s=>group('prLane',node('h3',s)))
  const members=group('prMembers',node('small','项目成员'))
  const waiting=state.dependencies.filter(j=>j.state==='waiting')
  const free=t=>t.canAssign&&!waiting.some(j=>j.target===t.id)
  const tools=group('prTools',button('＋ 新建待办',()=>editCard(),'primary'),button('任务依赖',()=>go(10)))
  const grid=group('prBoard',...lanes)
  if(state.dispatch?.local)tools.append(dispatchPanel().settings())
  body.append(tools,editor)
  if(state.clashes?.length){
   const alerts=group('prEditor',node('strong','多人修改同一文件 · 请核对分工'))
   alerts.id='prClashes'
   for(const {file,ids} of state.clashes){
    const row=line(verbatim('code',file))
    for(const t of list.filter(t=>ids.includes(t.id))){
     const b=sessionButton(t);b.textContent=t.name;row.append(b)
    }
    alerts.append(row)
   }
   body.append(alerts)
  }
  body.append(members,grid)
  function editCard(c,selected){
   overlay=true
   const text=input('prText','写下目标、范围和验收标准','textarea');text.value=c?.text||''
   const owner=select([['','稍后分配'],...list.filter(free).map(t=>[t.id,t.name])],selected||c?.owner)
   owner.id='prOwner'
   const suggestion=button('',()=>{owner.value=suggestion.dataset.owner})
   suggestion.id='prSuggest'
   text.oninput=()=>{
    const rec=recommend(text.value,list.filter(free),state.people)
    suggestion.hidden=!rec
    if(!rec)return
    suggestion.dataset.owner=rec.t.id
    suggestion.textContent='推荐 '+rec.t.name+' · '+rec.skill+' 完成 '+rec.done+'/'+rec.total+' · 本项目返工 '+rec.rework+' 次'
   }
   text.oninput()
   const commit=async send=>{
    if(!text.value.trim())throw Error('请填写任务')
    const t=list.find(t=>t.id===owner.value)
    if(send&&!t?.canAssign)throw Error('请选择空闲员工')
    if(send&&!confirm('将真实派单给 '+t.name+'，可能消耗额度或修改项目。继续？'))return
    const all=cards()
    const item=c?all.find(i=>i.id===c.id&&i.project===key&&i.lane===0):{id:crypto.randomUUID(),project:key,projectName:state.project.name,lane:0}
    if(!item)throw Error('这项待办已变更，请刷新')
    Object.assign(item,{owner:owner.value,text:text.value.trim()})
    if(!c)all.unshift(item)
    save(all)
    if(send){
     const sent=Date.now()
     await api('assign',{id:t.id,ref:t.ref,key,text:item.text})
     const latest=cards(),updated=latest.find(v=>v.id===item.id)
     if(updated){Object.assign(updated,{sent,lane:1,round:t.number?t.ref+1:null,label:t.name});save(latest)}
    }
    await go(0)
   }
   const schedule=button('设置依赖',()=>{
    dependencyDraft={card:c,owner:owner.value,text:text.value}
    return go(10)
   })
   editor.replaceChildren(text,suggestion,line(owner,button('保存待办',()=>submit(()=>commit(false))),schedule,button('确认派发',()=>submit(()=>commit(true)),'primary'),button('取消',()=>go(0))))
   text.focus()
  }
  for(const t of list){
   const b=button(t.name+' · '+status(t),()=>{person=t.id;go(1)})
   b.dataset.agent=t.id;b.dataset.free=String(free(t))
   if(free(t)){
    b.ondragover=e=>{e.preventDefault();b.classList.add('target')}
    b.ondragleave=()=>b.classList.remove('target')
    b.ondrop=e=>{
     e.preventDefault();dragging=false;b.classList.remove('target')
     const c=rows.find(c=>c.id===e.dataTransfer.getData('application/x-office-ticket')&&!c.lane)
     if(c)editCard(c,t.id)
    }
   }
   members.append(b)
  }
  if(!list.length)members.append(node('small','暂时没有会话。可以先保存待办，或使用自动招聘。'))
  function card(i,title,author,status,...buttons){
   const n=node('article')
   n.append(node('small',author),title?verbatim('b',title):node('b','未命名任务'),node('small',status,i===2?(status==='待验收'?'prSubmitted':'prNeed'):''),line(...buttons))
   lanes[i].append(n);return n
  }
  for(const j of waiting)card(0,j.text,j.name,'等待上游',button('任务依赖',()=>go(10)))
  for(const c of rows.filter(c=>!c.nativeKey)){
   if(!c.lane){
    const n=card(0,c.text,list.find(t=>t.id===c.owner)?.name||'未分配','拖拽分配',button('分配',()=>editCard(c)),button('招聘',()=>{draft=c.text;edit=c.id;tab=2;refresh()}),button('删除',()=>{
     if(confirm('删除这项待办？')){save(cards().filter(v=>v.id!==c.id||v.lane!==0));go(0)}
    }))
    n.dataset.ticket=c.id
    n.draggable=true;n.ondragstart=e=>{dragging=true;e.dataTransfer.setData('application/x-office-ticket',c.id)};n.ondragend=()=>{dragging=false}
    continue
   }
   const r=state.reports.find(r=>r.id===c.owner&&r.round===c.round)
   if(r||list.some(t=>t.id===c.owner&&(t.number?t.ref===c.round:!c.bound||c.bound===t.lastPrompt)))continue
   card(c.lane===3?3:2,c.text,c.label||'已离线',c.lane===3?'已验收':c.result||'原轮次已结束或不在线')
  }
  for(const t of list){
   const waiting=t.status==='等待确认'
   if(!t.busy&&!waiting&&(t.number||status(t)==='空闲'&&t.status!=='已完成'))continue
   const matched=ticketFor(rows,t),done=matched?.lane===3
   const n=card(waiting?2:inProgress(t)?1:done?3:2,t.title,t.name,waiting?'等待授权'+(t.approvals?.[0]?.title?' · '+t.approvals[0].title:''):done?'已验收':t.status==='已完成'?'待验收':t.status,sessionButton(t),button('简历',()=>{person=t.id;go(1)}))
   addMonitor(n,t.id)
   if(t.busy&&t.stop)n.lastChild.append(button('中断',()=>submit(async()=>{
    if(confirm('中断 '+t.name+'？')){await api('command',{action:'stop',id:t.id,ref:t.ref});await go(0)}
   })))
   if(!t.number&&!t.busy&&t.status==='已完成')n.lastChild.append(button(done?'撤回验收':'接受',()=>{
    if(!done&&!confirmReview(t.testRuns,confirm))return
    if(matched)save(cards().flatMap(c=>c.id!==matched.id?[c]:done&&c.nativeKey?[]:[{...c,lane:done?2:3}]))
    else save([...cards(),{id:crypto.randomUUID(),owner:t.id,project:key,projectName:state.project.name,nativeKey:tag(t),lane:3}])
    go(0)
   }))
   if(waiting&&t.approvals?.length)n.lastChild.classList.add('prMinor')
   if(waiting&&!t.approvals?.length)n.append(node('small','请在原客户端审批'))
   for(const a of t.approvals||[]){
    const decide=choice=>submit(async()=>{
     if(!window.confirm(t.name+' · '+tr(choice==='allow'?'仅允许一次':'拒绝')+'\n'+a.detail))return
     await api('command',{id:t.id,ref:t.ref,action:'decision',text:JSON.stringify({key:a.key,action:choice})});await go(0)
    })
    const tools=group('prLine prDecide',button('拒绝',()=>decide('deny')))
    if(a.allow)tools.append(button('允许一次',()=>decide('allow'),'primary'))
    n.append(node('pre',a.detail),tools)
   }
  }
  for(const r of state.reports){
   const tracked=rows.find(c=>c.owner===r.id&&(c.round===r.round||c.nativeKey===key+'/'+r.ref))
   const ok=accepted(r,tracked)
   const n=card(ok||r.rolled||r.reworked?3:2,tracked?.text||r.title,r.name+' · 第 '+r.round+' 轮',r.rolled?'已回滚':r.reworked?'已返工':ok?'已验收':r.status==='已完成'?'待验收':r.status,
    button('查看交付',()=>{ref=r.ref;go(3)}))
   n.dataset.report=r.ref
   if(state.tasks.some(t=>t.id===r.id&&t.ref===r.round))addMonitor(n,r.id)
  }
  if(grid.querySelector('[draggable=true]')&&list.some(free))members.append(node('small','拖给空闲员工，或点「分配」。'))
  const hints=['还没有待办','当前没有运行中的任务','暂无待处理事项','验收后的任务会放在这里']
  const empty=[]
  lanes.forEach((lane,i)=>{
   const count=lane.childElementCount-1
   if(i===2&&count&&[...lane.querySelectorAll('article')].every(n=>n.querySelector('.prSubmitted'))){
    lane.firstChild.textContent='待验收'
    lane.classList.add('prReviewOnly')
   }
   lane.firstChild.append(node('span',count))
   if(!count){
    lane.id='prLane'+i
    lane.append(node('small',hints[i],'prEmpty'))
    empty.push(i)
   }
  })
  if(!empty.length)return
  // Keep the to-do prompt on an empty board and retain lane indices for live updates.
  if(empty.length===lanes.length)empty.shift()
  grid.style.setProperty('--lanes',lanes.length-empty.length)
  if(lanes.length-empty.length===1)grid.classList.add('prSingle')
  function expand(open){
   more.setAttribute('aria-expanded',String(open))
   for(const i of empty)lanes[i].hidden=!open
  }
  const more=button('其他状态',()=>{
   if(expandedBoards.has(key))expandedBoards.delete(key)
   else expandedBoards.add(key)
   expand(expandedBoards.has(key))
  },'prOther')
  for(const i of empty){
   const label=node('span',names[i])
   label.append(node('span','0'))
   more.append(label)
   lanes[i].classList.add('prOtherLane')
  }
  more.setAttribute('aria-controls',empty.map(i=>lanes[i].id).join(' '))
  expand(expandedBoards.has(key))
  grid.append(more)
 }
 function accepted(r,c){
  return !r.rolled&&!r.reworked&&(r.accepted??(c?.lane===3))
 }
 function resume(){
  const people=new Map(state.people.map(p=>[p.id,p]))
  for(const t of state.tasks)people.set(t.id,{...people.get(t.id),...t})
  if(!people.size){body.append(node('p','本项目尚无履历。'));return}
  const pick=select([...people.values()].map(p=>[p.id,p.name+(state.tasks.some(t=>t.id===p.id)?'':' · 已释放')]),person)
  pick.onchange=()=>{person=pick.value;go(1)}
  const p=people.get(pick.value),h=p.history||[],m=p.metrics||{}
  const n=(m.done||0)+(m.failed||0)
  const cost=p.usage?.cost??(p.usage?.total!=null&&state.prefs.rate?p.usage.total*state.prefs.rate/1e6:null)
  const skills=new Map()
  for(const row of h)if(row.status==='已完成')skills.set(row.skill,(skills.get(row.skill)||0)+1)
  body.append(line(pick,node('b',p.model||p.provider),node('small',state.tasks.some(t=>t.id===p.id)?status(p):'已释放')),
   group('prMetrics',metric('成功率',n?Math.round(m.done/n*100)+'%':'—'),metric('完成 / 失败',m.done==null?'—':m.done+' / '+m.failed),
    metric('中断 / 返工',m.stopped==null?'—':m.stopped+' / '+m.rework),metric('累计成本',money(cost)+(cost!=null&&p.usage?.cost==null?' 估算':''))),
   node('h3','擅长方向 · 按最近成功轮次归类'),
   node('p',[...skills].sort((a,b)=>b[1]-a[1]).map(([s,n])=>s+' × '+n).join('　')||'暂无可归类的完成记录'),
   node('small','成功率按完成轮次除以完成与失败之和计算，不计中断。完成不代表已验收。'),
   node('h3','最近工作记录'))
  if(!h.length)body.append(node('p',p.title||'尚无已结束的轮次'))
  if(p.external||p.manual)body.append(node('small','外部会话仅记录办公室在线观察到的轮次。'))
  for(const r of h){
   const row=line(node('small',time(r.at)),node('b',r.skill),node('span',r.status),node('small',(r.ms/1000).toFixed(1)+' s · '+(r.total??'—')+' tokens · '+money(r.cost)))
   const id=p.id+'/'+r.round
   if(state.reports.some(i=>i.ref===id))row.append(button('查看交付',()=>{ref=id;go(3)}))
   body.append(row)
  }
 }
 let jobs
 function recruit(){
  const text=input('prGoal','例如，重构搜索模块，增加测试并复核兼容性','textarea')
  text.value=draft
  const detail=group('prBox')
  text.oninput=()=>{draft=text.value;detail.replaceChildren()}
  const preview=async()=>{
   const goal=text.value.trim()
   const members=await action('preview',{text:goal})
   if(text.value.trim()!==goal)return
   detail.replaceChildren(node('h3','预计新建 '+members.length+' 个真实会话'),
    node('p',members.map(m=>m.role+' · '+m.provider).join('　→　')),
    node('p','多人任务先分析，再执行和复核。每阶段结束释放临时会话。可能消耗额度和修改文件。'),
    button('确认招聘并启动',()=>submit(async()=>{
     if(text.value.trim()!==goal)throw Error('任务已变化，请重新预览')
     await action('recruit',{text:goal,members})
     if(edit)save(cards().filter(c=>c.id!==edit||c.lane!==0))
     draft='';edit='';await go(2)
    }),'primary'))
  }
  jobs=group('prJobs')
  if(state.project.external){
   body.append(node('p','自动发现的外部项目可在看板分配已有员工。请通过 --project 指定此项目的本地路径后再招聘。'))
   return
  }
  body.append(node('h3','按任务组建临时团队'),node('small','根据任务范围、子任务和测试要求安排 1 至 '+state.prefs.limit+' 人。只有执行者收到修改指令。'),
   text,line(button('预览人员方案',preview,'primary'),button('配置人员与预算',()=>go(4))),detail,jobs)
  renderJobs()
 }
 function renderJobs(){
  if(!jobs)return
  jobs.replaceChildren()
  for(const j of state.jobs){
   const card=group('prBox',line(node('b',j.text.slice(0,150)),node('small',j.status)))
   for(const m of j.members){
    const row=line(node('span',m.role+' · '+m.provider),node('small',state.tasks.find(t=>t.id===m.id)?.status||m.status||'待启动'))
    if(m.ref)row.append(button('查看交付',()=>{ref=m.ref;go(3)}))
    card.append(row)
   }
   if(j.running)card.append(button('停止团队',()=>submit(async()=>{
    if(confirm('停止这组临时员工？已有改动会保留。')){await action('cancel',{id:j.id});await refresh()}
   })))
   jobs.append(card)
  }
 }
 function dependencies(){
  const jobs=state.dependencies
  const managed=state.tasks.filter(t=>t.number&&!t.tempJob)
  const active=jobs.filter(j=>j.state==='waiting')
  const editor=group('prEditor')
  const back=button('返回任务看板',()=>go(0))
  const create=button('新建依赖',()=>compose({}),'primary')
  const relay=button('开发 → 审查 → 测试',()=>{
   overlay=true;create.hidden=true;relay.hidden=true
   const choices=managed.filter(t=>!t.tempJob&&!active.some(j=>j.target===t.id||j.needs.some(n=>n.id===t.id)))
   const option=t=>[t.id,t.name.endsWith('#'+t.number)?t.name:t.name+' · #'+t.number]
   const sources=choices.filter(t=>t.busy&&['工作中','等待确认'].includes(t.status)||receipts.has(t.id))
   const source=select([['','选择上游任务'],...sources.map(option)])
   source.id='prSource'
   source.setAttribute('aria-label','上游任务')
   const selectedTask=verbatim('span','')
   selectedTask.id='prSourceTask';selectedTask.setAttribute('aria-live','polite')
   const picker=()=>select([['','选择空闲员工'],...choices.filter(t=>t.canAssign).map(option)])
   const reviewer=picker(),tester=picker()
   reviewer.id='prReviewer';tester.id='prTester'
   reviewer.setAttribute('aria-label','审查');tester.setAttribute('aria-label','测试')
   const gate=select([['complete','每步完成后继续'],['accept','每步验收后继续']])
   const review=input('prReviewJob','审查范围','textarea'),test=input('prTestJob','测试范围','textarea')
   review.value='只读审查本次改动，列出问题、文件和建议验证步骤。不要修改文件。'
   test.value='根据审查意见运行相关已有测试，报告命令、退出码和失败原因。不要修改文件。'
   review.maxLength=test.maxLength=3200
   const pick=n=>choices.find(t=>t.id===n.value)
   const run=button('确认安排',()=>submit(async()=>{
    const [a,b,c]=[source,reviewer,tester].map(pick)
    if(!a||!b||!c||new Set([a,b,c]).size!==3)throw Error('请选择三位不同成员')
    if(!review.value.trim()||!test.value.trim())throw Error('请填写两步分工')
    if(!window.confirm([state.project.name,a.name+' → '+b.name+' → '+c.name,gate.selectedOptions[0].text,
     selectedTask.textContent,tr('上游任务和交付摘要将发送给下一人，可能消耗额度或修改文件。'),review.value,test.value].join('\n')))return
    const step=(t,n)=>({id:t.id,round:t.ref,text:n.value})
    await action('sequence',{source:{id:a.id,round:a.ref},reviewer:step(b,review),tester:step(c,test),accept:gate.value==='accept'})
    dependencyDraft=null;await go(10)
   }),'primary')
   function filterParticipants(){
    const owner=pick(source),past=owner&&!owner.busy
    selectedTask.textContent=owner?[tr('第')+' '+owner.ref+' '+tr('轮'),tr(owner.status),owner.title?.slice(0,96)].filter(Boolean).join(' · '):''
    selectedTask.hidden=!owner
    gate.options[0].disabled=!!past
    if(past)gate.value='accept'
    for(const input of [reviewer,tester]){
     for(const opt of input.options)opt.disabled=!!opt.value&&(opt.value===source.value||input===tester&&opt.value===reviewer.value)
     if(input.selectedOptions[0]?.disabled)input.value=''
    }
    run.disabled=!source.value||!reviewer.value||!tester.value
   }
   source.onchange=reviewer.onchange=tester.onchange=filterParticipants
   filterParticipants()
   editor.replaceChildren(node('small','需要一项正在执行或待验收的任务，以及两位空闲成员。上游出错或换人会停止后续派单。'),
    line(node('b','上游任务'),source,gate,selectedTask),line(node('b','审查'),reviewer),review,line(node('b','测试'),tester),test,line(run,button('取消',()=>go(10))))
  })
  relay.id='prSequence'
  body.append(group('prTools',node('h3','任务依赖'),create,relay,back),
   node('small','仅限本项目常驻的办公室会话。关闭页面后继续等待，关闭服务后计划失效。'),editor)
  function compose(seed){
   overlay=true;create.hidden=true
   const gate=select([['accept','全部验收后'],['complete','全部完成后']])
   gate.id='prGate'
   if(seed.accept===false)gate.value='complete'
   const choices=group('prNeeds')
   const needs=[]
   const target=select([['','请选择空闲员工'],...managed.filter(t=>t.canAssign&&!active.some(j=>j.target===t.id||j.needs.some(n=>n.id===t.id))).map(t=>[t.id,t.name+' · #'+t.number])],seed.owner)
   target.id='prTarget'
   const text=input('prInstructions','写下目标、范围和验收标准','textarea');text.value=seed.text||''
   const error=node('small','没有可用的上游任务。请先派发任务或选择尚待验收的交付。')
   const queue=button('确认安排',()=>submit(async()=>{
    const t=managed.find(t=>t.id===target.value)
    const sources=needs.filter(n=>n.check.checked&&!n.check.disabled)
    if(!t)throw Error('请选择空闲员工')
    if(!sources.length)throw Error('选择上游任务')
    if(!text.value.trim())throw Error('请填写任务')
    const fresh=seed.card&&cards().find(c=>c.id===seed.card.id&&c.project===key&&!c.lane)
    if(seed.card&&(!fresh||fresh.text!==seed.card.text))throw Error('这项待办已变更，请刷新')
    if(!window.confirm([tr('确认后台派发？只发送下方指令，可能消耗额度或修改项目。'),state.project.name,
      sources.map(n=>n.title).join(' + '),tr(gate.value==='accept'?'全部验收后':'全部完成后')+' → '+t.name+' · #'+t.number,text.value].join('\n')))return
    await action('depend',{target:t.id,round:t.ref,needs:sources.map(n=>n.bound),accept:gate.value==='accept',text:text.value})
    if(fresh)save(cards().filter(c=>c.id!==fresh.id||c.project!==key||c.lane||c.text!==fresh.text))
    dependencyDraft=null
    await go(10)
   }),'primary')
   function checkForm(){
    for(const n of needs){
     n.row.hidden=n.past&&gate.value!=='accept'
     n.check.disabled=n.row.hidden||n.bound.id===target.value
     if(n.check.disabled)n.check.checked=false
    }
    error.hidden=needs.some(n=>!n.row.hidden)
    queue.disabled=!needs.some(n=>n.check.checked)||!target.value||!text.value.trim()
   }
   for(const t of managed){
    const parent=active.find(j=>j.target===t.id)
    const past=!parent&&!t.busy
    if(past&&!receipts.has(t.id)||!parent&&!past&&!['工作中','等待确认'].includes(t.status))continue
    const bound={id:t.id,round:t.ref+(parent?1:0),via:parent?.id}
    const title=t.name+' · #'+t.number+' / '+bound.round
    const check=node('input');check.type='checkbox';check.value=t.id;check.onchange=checkForm
    const row=node('label')
    row.append(check,verbatim('b',title),node('small',parent?'等待上游':status(t)),verbatim('span',parent?.text||t.title))
    choices.append(row)
    needs.push({bound,past,row,title,check})
   }
   target.onchange=gate.onchange=text.oninput=checkForm
   checkForm()
   editor.append(line(node('b','上游任务'),gate),choices,error,
    line(node('b','下游员工'),target),text,line(queue,button('取消',()=>{dependencyDraft=null;go(10)})))
  }
  if(dependencyDraft||!jobs.length)compose(dependencyDraft||{})
  if(jobs.length)body.append(node('h3','执行记录'))
  const labels={waiting:'等待上游',running:'工作中',done:'已完成',failed:'执行出错',cancelled:'已取消'}
  const reasons={budget:'已达预算，未启动下一阶段',upstream:'上游未通过，未派发',stale:'项目、轮次或人员状态已变化，请刷新'}
  for(const j of jobs){
   const card=node('article','','prStep');card.dataset.state=j.state;card.dataset.job=j.id
   const actions=line(node('b',reasons[j.reason]||labels[j.state]),node('small',time(j.at)))
   const sources=group('prChain')
   for(const n of j.needs){
    const id=n.id+'/'+n.round
    const text=n.name+' / '+n.round
    sources.append(state.reports.some(r=>r.ref===id)?button(text,()=>{ref=id;go(3)}):verbatim('span',text))
   }
   sources.append(node('small',j.accept?'全部验收后':'全部完成后'),node('span','→'),verbatim('strong',j.name+' / '+(j.round+1)))
   if(j.state==='waiting')actions.append(button('取消',()=>submit(async()=>{
    await action('cancel-dependency',{id:j.id})
    await go(10)
   })))
   if(j.ref&&state.reports.some(r=>r.ref===j.ref))actions.append(button('查看交付',()=>{ref=j.ref;go(3)}))
   if(j.state==='running')actions.append(sessionButton({id:j.target}))
   card.append(actions,sources,verbatim('p',j.text))
   body.append(card)
  }
 }
 function timeline(){
  const history=new Map()
  const staff=new Map(state.people.map(p=>[p.id,p.name]))
  for(const t of state.tasks)staff.set(t.id,t.name)
  for(const p of state.people)for(const h of p.history||[])history.set(p.id+'/'+h.round,{...h,id:p.id,name:p.name})
  for(const r of state.observations||[]){
   const row=history.get(r.id+'/'+r.round)
   if(row)Object.assign(row,r)
  }
  for(const r of state.reports){
   staff.set(r.id,r.name)
   history.set(r.ref,{...history.get(r.ref),...r,...r.usage})
  }
  for(const t of state.tasks)if(t.busy||t.status==='等待确认'){
   history.set('live/'+t.id,{id:t.id,name:t.name,at:t.updated||Date.now(),title:t.title,status:status(t),live:true})
  }
  const date=node('input');date.type='date';date.id='prDay';date.value=day||dayOf(Date.now())
  const picker=select([['','全部员工'],...staff],personFilter);picker.id='prPerson'
  const list=group('prTimeline')
  body.append(group('prTools',node('h3','项目时间线'),label('本机日期',date),picker),node('small','本次服务期间可查看任务和交付，历史仅保留分类与用量。'),list)
  function render(){
   const rows=[...history.values()].filter(r=>dayOf(r.at)===date.value&&(!picker.value||r.id===picker.value)).sort((a,b)=>b.at-a.at)
   list.replaceChildren()
   if(!rows.length){list.append(node('p','未找到记录'));return}
   for(const r of rows){
    const el=group('prEvent')
    el.dataset.agent=r.id
    const at=new Date(r.at).toLocaleTimeString(currentLanguage())
    const heading=line(verbatim('strong',r.name),node('small',r.accepted?'已验收':r.rolled?'已回滚':r.reworked?'已返工':r.status))
    const detail=group('prActivity',heading,r.title?verbatim('p',r.title):node('p',r.skill||r.status))
    if(r.changes?.length)detail.append(verbatim('small',r.changes.join(' · ')))
    const side=group('prCost')
    if(!r.live){
     side.append(node('span',(r.total?.toLocaleString(currentLanguage())??'—')+' tokens'),node('small',money(r.cost)))
     if(r.ref)heading.append(button('查看交付',()=>{ref=r.ref;go(3)}))
     else if(!r.title)heading.append(node('small','仅保留历史统计'))
    }else heading.append(sessionButton(r))
    el.append(node('time',at),detail,side);list.append(el)
   }
  }
  date.onchange=()=>{day=date.value;if(!day)date.value=dayOf(Date.now());render()}
  picker.onchange=()=>{personFilter=picker.value;render()}
  render()
 }
 function mark(r,on,blocked=false){
  const all=cards(),nativeKey=key+'/'+r.ref
  const c=all.find(c=>c.project===key&&c.owner===r.id&&(c.round===r.round||c.nativeKey===nativeKey))
  if(c&&c.nativeKey&&!on&&!blocked)all.splice(all.indexOf(c),1)
  else if(c)Object.assign(c,{lane:on?3:2,blocked})
  else if(on||blocked)all.unshift({id:crypto.randomUUID(),nativeKey,owner:r.id,project:key,projectName:state.project.name,lane:on?3:2,blocked})
  save(all)
 }
 function compare(r,stamp){
  const older=state.reports.slice(state.reports.findIndex(t=>t.ref===r.ref)+1)
  const previous=older.find(t=>t.id===r.id&&t.round<r.round)
  const baseline=select([['','无对比基准'],...older.map(t=>[t.ref,t.name+' / '+t.round+' · '+t.title])],previous?.ref)
  baseline.id='prBaseline';baseline.disabled=!older.length
  const media=group('prCompare'),terminal=group('prCompare')
  body.append(line(node('b','对比基准'),baseline),media,node('h3','运行结果'),terminal,node('h3','代码差异'))
  function shot(report,before){
   const image=report?.image
   const caption=node('small',before?'变更前':'本轮')
   const tile=group('prPhoto',caption)
   const placeholder=node('small','未提供图片')
   const path=image?.url||''
   if(!/^\/conversation-image\/[0-9a-f]{32}$/.test(path)&&!(path.startsWith('/output/'+key+'/')&&/^\d+$/.test(path.split('/')[3])&&path.split('/').length===4)){
    tile.append(placeholder);return tile
   }
   const viewer=button('',()=>viewer.classList.toggle('expanded'))
   const img=node('img')
   img.alt=tr('截图对比')
   img.onerror=()=>viewer.replaceWith(placeholder)
   img.src=path;img.decoding='async'
   viewer.append(img)
   const name=verbatim('small',image.name||'')
   tile.append(viewer,image.shared?node('small','项目共享图片'):name)
   const owner=state.tasks.find(t=>t.id===r.id&&t.number&&!t.tempJob&&!t.busy&&t.ref===r.round)
   if(!before&&owner&&r.status==='已完成'&&!r.reworked&&!r.rolled){
    const edit=button('圈选返工',()=>annotate({key,targets:[owner],review:true,
     source:fetch(path).then(res=>res.ok?res.blob():null),done:()=>{mark(r,false,true);go(0)}}))
    edit.className='noteEdit';img.addEventListener('error',()=>edit.remove());tile.append(edit)
   }
   return tile
  }
  function log(report,before){
   const caption=node('small',before?'变更前':'本轮')
   return group('prRun',caption,report?.terminal?verbatim('pre',report.terminal):node('p','执行器未回传命令输出，无法确认测试是否通过。'))
  }
  async function render(){
   const next=baseline.value
   media.replaceChildren();terminal.replaceChildren()
   try{
    const prior=next?await action('read',{ref:next}):null
    if(serial!==stamp||baseline.value!==next)return
    if(r.image||prior?.image)media.append(shot(prior,true),shot(r,false))
    if(!prior?.terminal&&!r.terminal)terminal.append(node('p','执行器未回传命令输出，无法确认测试是否通过。'))
    else{
     if(prior)terminal.append(log(prior,true))
     terminal.append(log(r,false))
    }
   }catch(e){if(stamp===serial)tell(e.message)}
  }
  baseline.onchange=render
  render()
 }
 function splitPatch(text){
  const view=group('prPatch',node('small','变更前'),node('small','变更后'))
  const diff=node('div','','prDiff')
  diff.dir='ltr';diff.translate=false
  const deleted=[],added=[]
  function row(before,after,change){
   const pair=group('prPair',node('code',before||' ',change&&before?'minus':''),node('code',after||' ',change&&after?'plus':''))
   diff.append(pair)
  }
  function flush(){
   const n=Math.max(deleted.length,added.length)
   for(let i=0;i<n;i++)row(deleted[i],added[i],true)
   deleted.length=added.length=0
  }
  const lines=text.split('\n')
  if(lines.length>1500){
   // Do not inflate very large patches into thousands of DOM nodes.
   return verbatim('pre',text)
  }
  for(const line of lines){
   if(line.startsWith('-'))deleted.push(line)
   else if(line.startsWith('+'))added.push(line)
   else{flush();row(line,line,false)}
  }
  flush()
  view.append(diff)
  return view
 }
 async function review(stamp){
  if(!state.reports.length){body.append(node('p','暂无本次运行的交付。代码验收仅展示办公室会话实际回传的变更和执行结果。'));return}
  if(ref&&!state.reports.some(r=>r.ref===ref)){
   body.append(node('p','找不到这轮交付，请返回任务看板选择其他轮次。'),button('返回任务看板',()=>{ref=undefined;go(0)}));return
  }
  const picker=select(state.reports.map(r=>[r.ref,r.name+' · 第 '+r.round+' 轮 · '+r.title.slice(0,60)]),ref)
  picker.id='prReview';picker.setAttribute('aria-label','代码验收')
  picker.onchange=()=>{ref=picker.value;go(3)}
  ref=picker.value
  // Keep each decision bound to the visible report if loading another one fails.
  const openedRef=ref
  const r=await action('read',{ref:openedRef})
  if(serial!==stamp)return
  const card=cards().find(c=>c.project===key&&c.owner===r.id&&(c.round===r.round||c.nativeKey===key+'/'+r.ref))
  const ok=accepted(r,card)
  const head=line(picker,node('b',ok?'已验收':r.rolled?'已回滚':r.reworked?'已返工':r.status==='已完成'?'待验收':r.status))
  const index=state.reports.findIndex(report=>report.ref===ref)
  const step=(offset,label)=>{
   const target=state.reports[index+offset]
   const b=button(label,()=>{ref=target.ref;return go(3)})
   b.disabled=!target;return b
  }
  const nav=group('prReviewNav',step(-1,'上一份'),node('small',(index+1)+' / '+state.reports.length),step(1,'下一份'))
  const decisions=group('prReviewDecisions')
  const runs=r.testRuns
  const outcome=verdict(runs),passed=outcome.key==='pass'
  const evidence=node('strong',outcome.label,'prEvidence')
  evidence.dataset.verdict=outcome.key
  nav.append(evidence)
  reviewActions.append(nav,decisions)
  if(fromBoard)head.prepend(button('返回任务看板',()=>go(0)))
  if(r.status==='已完成'&&!r.rolled&&!r.reworked)decisions.append(button(ok?'撤回验收':'接受',()=>submit(async()=>{
   if(!ok&&!confirmReview(runs,confirm))return
   await action('accept',{ref:openedRef,accepted:!ok,acknowledgeFailure:!ok&&outcome.key==='fail'||undefined});mark(r,!ok);await go(3)
  }),!ok&&passed?'primary':''))
  body.append(head,verbatim('p',r.title),node('h3','交付内容'),r.text?verbatim('pre',r.text):node('p','没有文本回复'))
  compare(r,stamp)
  const live=state.tasks.find(t=>t.id===r.id)
  if(live)head.append(sessionButton(live))
  if(r.worktree)head.append(verbatim('code',r.worktree.branch),button('独立工作树',()=>go(11)))
  const free=!live||live.ref===r.round&&!live.busy
  if(!r.files.length)body.append(r.patch?splitPatch(r.patch):node('p','没有本轮文件差异'))
  for(const f of r.files){
   const tools=line(verbatim('strong',f.path))
   if(f.canUndo)tools.append(button('回滚此文件',()=>submit(async()=>{
    if(!confirm('仅撤销这份交付中的文件补丁？\n'+f.path+'\n不会执行 Git 重置。'))return
    await action('undo',{ref:openedRef,file:f.key});mark(r,false,true);await go(3)
   }),'danger'))
   else tools.append(node('small',f.note))
   body.append(tools,splitPatch(f.diff))
  }
  if(free&&r.status==='已完成'&&!r.reworked){
   const text=input('prRevision','写下需要修改的地方','textarea');text.maxLength=4000
   const revisionKey=key+'/'+ref
   text.value=revisions.get(revisionKey)||''
   text.oninput=()=>revisions.set(revisionKey,text.value)
   text.setAttribute('aria-label','返工意见')
   const quote=button('引用选中内容',()=>{
    const s=window.getSelection()
    if(!s?.rangeCount||!body.contains(s.anchorNode)||!body.contains(s.focusNode)||!s.toString().trim()){
     tell('请先在本轮交付、错误或代码中选中文字');return
    }
    const file=s.anchorNode.parentElement?.closest('.prPatch')?.previousElementSibling?.querySelector('strong')?.textContent
    const citation=['第 '+r.round+' 轮'+(file?' · '+file:''),'引用内容（仅供定位）',s.toString().trim().slice(0,1200),'修改要求：'].join('\n')
    if(text.value.length+citation.length+2>text.maxLength)return tell('引用过长，请缩短选区')
    text.value+=(text.value?'\n\n':'')+citation
    text.oninput();text.focus()
   })
   quote.onmousedown=e=>e.preventDefault()
   quote.id='prQuote'
   body.append(line(node('h3','返工意见'),quote),text)
   if(!ok&&!r.rolled&&!passed){
    const retest=button('补测',()=>submit(async()=>{
     if(!confirm(live?'请原员工补测并回传结果？':'原会话已释放，新建会话补测？'))return
     await action('rework',{ref:openedRef,text:retestText,newSession:!live})
     mark(r,false,true);await go(0)
    }),'primary')
    retest.id='prRetest'
    decisions.append(retest)
   }
   decisions.prepend(button(live?'提交返工':'新建会话返工',()=>submit(async()=>{
    if(!text.value.trim()){text.focus();throw Error('请填写意见')}
    if(!confirm(live?'发送给原员工？':'原会话已释放，将新建真实会话并传入上次任务和交付摘要。继续？'))return
    await action('rework',{ref:openedRef,text:text.value,newSession:!live});revisions.delete(revisionKey);mark(r,false,true);await go(0)
   })))
  }
 }
 function settings(){
  const p=state.prefs,a=state.spent
  const fields=group('prFields'),inputs={}
  for(const [k,title] of [['usd','每日预算（美元）'],['tokens','每日 Token 上限'],['rate','估算每百万 Token 美元'],['limit','临时团队人数上限']]){
   const n=input('pr'+k,'');n.type='number';n.min=k==='limit'?1:0;n.step=k==='limit'||k==='tokens'?1:'any'
   if(k==='limit')n.max=4
   n.value=p[k];fields.append(label(title,n));inputs[k]=n
  }
  for(const [k,title] of [['provider','主执行器'],['reviewer','复核执行器']]){
   const n=select([['',k==='provider'?'首个可用执行器':'跟随主执行器'],...Object.keys(state.providers).filter(k=>state.providers[k]).map(k=>[k,k])],p[k])
   n.id='pr'+k;fields.append(label(title,n));inputs[k]=n
  }
  const alerts=node('input');alerts.type='checkbox';alerts.checked=state.alerts;alerts.id='prAlerts'
  const persist=()=>submit(async()=>{
   if(alerts.checked){
    const status=await api('status')
    if(!status.tray){
     if(!window.Notification||await Notification.requestPermission()!=='granted')throw Error('桌面通知未获授权，请允许浏览器通知或启用 Windows 托盘')
    }
   }
   const prefs=Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.type==='number'?v.valueAsNumber:v.value]))
   const result=await action('configure',{prefs,alerts:alerts.checked})
   await go(4)
   tell(result.saved?'已保存本项目的配置。':'当前仅在内存中生效。')
  })
  const count=state.reports.length
  const finished=state.reports.filter(r=>accepted(r,cards().find(c=>c.project===key&&c.owner===r.id&&(c.round===r.round||c.nativeKey===key+'/'+r.ref)))).length
  body.append(group('prMetrics',metric('今日实报费用',!a.cost&&(a.unpriced||a.unknown)?'未上报':money(a.cost)),metric('估算费用',a.unpriced?(p.rate?money(a.estimate):'未设置费率'):'—'),metric('用量未知',a.unknown+' 轮'),metric('本次服务已验收',finished+' / '+count)),
   node('h3','预算与人员配置'),fields,node('p','0 表示不限预算或不估算。按本机日期汇总办公室会话用量，达到任一上限后暂停新一阶段自动招聘，运行中的任务和手动派单不受影响。'),
   label('本项目桌面通知　',alerts),node('p','完成、等待审批和出错时通知。Windows 托盘运行时可关闭页面，其他环境请保留一个本地办公室页面。'),
   button('保存项目配置',persist,'primary'))
 }
 panel.addEventListener('keydown',e=>e.stopPropagation())
 // An embedded room or roster owns its input nodes across tab changes.
 panel.onclose=()=>{clearInterval(timer);release();panel.remove();panel.onclose=null}
 panel.addEventListener('cancel',e=>{
  if(locked())e.preventDefault()
  else if(tab===3&&fromBoard){e.preventDefault();go(0)}
 })
 if(parked&&!views.tools)window.addEventListener('office-ready',()=>{
  if(panel.open)refresh()
 },{once:true})
 panel.showModal()
 refresh()
 timer=setInterval(()=>{if(!document.hidden&&!overlay&&!dragging&&!sending&&[0,2,9,10].includes(tab))refresh(true)},2300)
}
