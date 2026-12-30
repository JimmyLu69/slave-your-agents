import {tr,ask} from './language.js'
const $=id=>document.getElementById(id)
function el(tag,text,cls){
 const n=document.createElement(tag)
 if(text!=null)n.textContent=text
 if(cls)n.className=cls
 return n
}
const original=(tag,text)=>{
 const n=el(tag,text)
 n.translate=false;n.dir='auto';return n
}
function button(text,click){
 const b=el('button',text)
 b.type='button';b.onclick=click;return b
}
function popup(id,title){
 const d=el('dialog',null,'actionPanel studioDialog')
 d.id=id;d.setAttribute('aria-label',title)
 d.addEventListener('keydown',e=>e.stopPropagation())
 document.body.append(d)
 return d
}
const showProject=detail=>window.dispatchEvent(new CustomEvent('office-projects',{detail}))
const fold=value=>String(value??'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'')

// Search only local navigation targets. Nothing in the list sends, stops or approves a task.
export function commandMenu(read,scene){
 if(!$('commandButton'))return
 const dialog=popup('commandMenu','快速查找')
 const q=el('input'),list=el('div')
 q.type='search';q.autocomplete='off';q.placeholder=scene?'搜索员工、项目、功能或地点':'搜索员工、项目或功能'
 q.setAttribute('role','combobox');q.setAttribute('aria-label','快速查找')
 q.setAttribute('aria-controls','commandList');q.setAttribute('aria-autocomplete','list')
 list.id='commandList';list.setAttribute('role','listbox')
 const close=button('Esc',()=>dialog.close())
 close.setAttribute('aria-label','关闭')
 const bar=el('div',null,'findLine')
 bar.append(q,close);dialog.append(bar,list)
 let available=[],matches=[],cursor=0
 function choose(i){
  const item=matches[i]
  if(!item)return
  dialog.close()
  item.run()
 }
 function highlight(n){
  if(!matches.length)return
  list.children[cursor]?.setAttribute('aria-selected','false')
  cursor=(n+matches.length)%matches.length
  const row=list.children[cursor]
  row.setAttribute('aria-selected','true')
  q.setAttribute('aria-activedescendant',row.id)
  row.scrollIntoView({block:'nearest'})
 }
 function filter(){
  const words=fold(q.value).trim().split(/\s+/)
  matches=available.filter(r=>words.every(w=>r.search.includes(w)))
  if(q.value.trim()){
   const needle=fold(q.value.trim())
   const rank=r=>r.label===needle?0:r.label.startsWith(needle)?1:r.label.includes(needle)?2:3
   matches.sort((a,b)=>rank(a)-rank(b))
  }
  list.replaceChildren(...matches.map((r,i)=>{
   const row=button('',()=>choose(i))
   row.tabIndex=-1;row.id='cmdOption'+i;row.setAttribute('role','option')
   row.dataset.type=r.type
   row.append(original('strong',r.title),original('small',r.hint))
   return row
  }))
  if(!matches.length){
   q.removeAttribute('aria-activedescendant')
   list.append(el('p','没有匹配项'))
  }else highlight(0)
 }
 function open(){
  if(dialog.open||document.querySelector('dialog[open]'))return
  const data=read()
  if(!data||scene?.prepare()===false)return
  available=[]
  function add(type,title,hint,run,extra=''){
   if(!title)return
   available.push({type,title,hint,run,label:fold(title),search:fold([title,hint,extra].join(' '))})
  }
  const control=(id,text,hint='',alias='')=>{
   const b=$(id)
   if(b&&!b.disabled)add('action',tr(text),hint,()=>b.click(),[text,alias,tr(alias)].join(' '))
  }
  control(scene?'quickTask':'add','派单','','新任务')
  if(scene)control('openOps','待处理')
  control('openProjects','项目',tr('任务看板'),'任务看板')
  const projects=new Map(data.projects.map(p=>[p.key,p.name]))
  for(const t of data.tasks){
   if(!projects.has(t.key))projects.set(t.key,t.project)
   const label=t.name||t.provider
   const identity=t.number&&!label.endsWith('#'+t.number)?label+' · #'+t.number:label
   const context=[t.provider,t.project].filter(Boolean).join(' / ')
   add('employee',identity,context,()=>window.dispatchEvent(new CustomEvent('office-session',{detail:t.id})),[t.provider,t.model,t.title,tr('员工')].join(' '))
  }
  for(const [key,name] of projects){
   add('project',name,tr('项目'),()=>showProject({key}),key.slice(0,6))
  }
  for(const [tab,label] of [[9,'项目时间线'],[10,'任务依赖'],[3,'代码验收'],[2,'自动招聘'],[4,'项目设置']]){
   add('action',tr(label),tr('项目'),()=>showProject({key:$('openProjects').dataset.key,tab}),label)
  }
  if(scene){
   for(const [id,text,hotkey] of [
    ['map','楼层导航','M'],['staffOffice','招聘与考核','K'],['openBrief','项目会议'],
    ['coMenu','公司运营','O'],['coMobile','工作手机','P'],['showWall','项目进度墙'],
    ['customStaff','员工与摆件'],['atmosphere','天气与声场'],['vinylOpen','黑胶唱片机'],
    ['immersiveMode','沉浸模式','F9']
   ])control(id,text,hotkey)
   for(const {name,go,hint} of scene.destinations())add('place',tr(name),hint||tr('地点'),go,name)
  }
  control('systemMenu','性能与系统')
  q.value='';q.setAttribute('aria-expanded','true')
  dialog.showModal();filter();q.focus()
 }
 q.oninput=filter
 q.onkeydown=e=>{
  if(e.isComposing)return
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();highlight(cursor+(e.key==='ArrowDown'?1:-1))}
  if(e.key==='Enter'){e.preventDefault();choose(cursor)}
  if(e.key==='Escape'){e.preventDefault();dialog.close()}
 }
 dialog.onclose=()=>{q.setAttribute('aria-expanded','false');available=[];matches=[];list.replaceChildren();q.value=''}
 $('commandButton').disabled=false
 $('commandButton').onclick=open
 window.addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey)||e.shiftKey||e.altKey||e.isComposing||e.code!=='KeyK')return
  if(!dialog.open&&document.querySelector('dialog[open]'))return
  e.preventDefault();e.stopImmediatePropagation()
  if(!e.repeat)dialog.open?dialog.close():open()
 },true)
}

export function employeeMenu(board,prepare,show){
 const dialog=popup('employeeMenu','员工')
 const name=original('h2',''),context=original('p',''),brief=original('p',''),actions=el('div',null,'employeeActions')
 const close=button('×',()=>dialog.close())
 close.className='employeeClose';close.setAttribute('aria-label','关闭')
 const form=el('form'),message=el('textarea'),line=el('div'),note=el('output')
 message.placeholder='追加指令或调整方向…';message.maxLength=6000;message.rows=3
 message.setAttribute('aria-label','追加任务')
 const send=el('button','发送消息');send.type='submit';send.className='mainAction'
 const abort=button('取消',()=>{form.hidden=true;actions.hidden=false;more.focus()})
 line.append(abort,send);form.append(message,line)
 let id,turn,sending=false,owner
 const stamp=t=>JSON.stringify([t.id,t.project.key,t.round??t.version??t.turnKey,t.status])
 const view=button('查看进度',()=>{if(board.get(id)){dialog.close();show(id)}})
 const more=button('追加任务',()=>{
  if(!valid('steer'))return
  actions.hidden=true;form.hidden=false;message.focus()
 })
 const stop=button('中断工作',()=>dispatch('stop'))
 view.className='mainAction'
 actions.append(view,more,stop)
 dialog.append(close,context,name,brief,actions,form,note)
 function sync(){
  if(!dialog.open)return
  const t=board.get(id)
  if(!t||stamp(t)!==turn){
   note.textContent='会话已变化，请重新选择。'
   more.disabled=stop.disabled=send.disabled=true;view.disabled=!t
   return
  }
  context.textContent=[t.project.name,t.provider,t.number?'#'+t.number:null,tr(board.label(t))].filter(Boolean).join('  ·  ')
  brief.textContent=(t.current||t.title||t.messages?.findLast(m=>m.role==='user')?.text||'').slice(0,180)
  more.disabled=!board.canSteer(t)||sending
  stop.disabled=!board.canStop(t)||sending
  send.disabled=more.disabled||!message.value.trim()
  view.disabled=close.disabled=abort.disabled=sending
 }
 function valid(action){
  sync()
  return !sending&&dialog.open&&!(action==='steer'?more:stop).disabled
 }
 async function dispatch(action){
  if(!valid(action))return
  if(action==='steer'){
   if(!message.value.trim())return message.focus()
   if(board.get(id).mode==='background'&&!ask('接续此后台会话？'))return
  }else if(!ask(tr('中断工作')+' · '+owner+'?'))return
  sending=true;sync()
  try{
   await board.send(action,id,action==='stop'?'':message.value.trim())
   dialog.close()
  }catch(e){note.textContent=e.message}
  finally{sending=false;sync()}
 }
 form.onsubmit=e=>{e.preventDefault();dispatch('steer')}
 message.oninput=sync
 dialog.oncancel=e=>{if(sending)e.preventDefault()}
 dialog.onclose=()=>{message.value='';brief.textContent='';note.textContent=''}
 return {sync,open(next){
  const t=board.get(next)
  if(!t||dialog.open)return
  if(prepare()===false)return
  id=next;turn=stamp(t);owner=board.who(t)||t.hireName||t.provider
  name.textContent=owner;form.hidden=true;actions.hidden=false;note.textContent=''
  dialog.showModal();sync();view.focus()
 }}
}

export function hitSafety(say){
 const k='officeSafeHits'
 const check=$('safeHits'),warning=document.querySelector('.liveTip')
 const enabled=()=>localStorage.getItem(k)==='1'
 const copy=warning?.textContent
 const safe='防误操作已开启，命中不会发送指令。'
 function update(){
  const on=enabled()
  check.setAttribute('aria-pressed',String(on))
  check.lastChild.textContent=on?'开':'关'
  if(warning)warning.textContent=on?safe:copy
 }
 check.onclick=()=>{
  if(enabled()&&!ask('命中员工将尝试发送「继续干活」，可能扣费或改动文件。'))return
  localStorage.setItem(k,enabled()?'0':'1')
  update()
  say(enabled()?safe:'命中员工将尝试发送「继续干活」，可能扣费或改动文件。')
 }
 check.disabled=false
 window.addEventListener('storage',e=>{if(!e.key||e.key===k)update()})
 update()
 return enabled
}

// Never resume an action, meeting, weapon, pending approval or partial command.
export function sceneMemory(board,read,apply){
 const key='office-scene-v1'
 let active=false,last=null,restore=null
 try{
  const d=JSON.parse(localStorage.getItem(key))
  if(d&&typeof d.floor==='string'&&[d.x,d.z,d.yaw,d.pitch].every(Number.isFinite)&&
     Math.abs(d.x)<1000&&Math.abs(d.z)<100&&Math.abs(d.pitch)<1.65)restore=d
 }catch{}
 const remember=()=>{
  if(!active)return
  const pose=read()
  if(pose)last=pose
  if(!last)return
  const t=board.get(board.selected())
  try{localStorage.setItem(key,JSON.stringify({...last,session:t?.id,project:t?.project.key}))}catch{}
 }
 function select(){
  if(!restore?.session)return
  const t=board.get(restore.session)
  if(t&&t.project.key===restore.project){board.select(t.id);restore=null}
 }
 // Wait briefly for external discovery. A manual choice always wins.
 const cancel=()=>{if(active)restore=null}
 for(const event of ['pointerdown','keydown'])window.addEventListener(event,cancel,{capture:true})
 window.addEventListener('office-session',cancel)
 window.addEventListener('pagehide',remember)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)remember()})
 setInterval(()=>{if(active&&!document.hidden)last=read()||last},1500)
 return snapshot=>{
  if(active)return select()
  if(!snapshot)return
  active=true
  if(!restore)return
  // Re-entering a floor invokes board.scope(), so wait for the first sync to finish.
  queueMicrotask(()=>{
   if(!restore)return
   apply(restore)
   select()
   setTimeout(()=>{restore=null},8000)
  })
 }
}
