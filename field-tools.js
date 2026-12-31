import {patrolOrder} from './work-rules.js'
import {currentLanguage,tr} from './language.js'
const $=id=>document.getElementById(id)
function element(tag,text,cls){
 const el=document.createElement(tag)
 if(text!=null)el.textContent=text
 if(cls)el.className=cls
 return el
}
function literal(tag,text){
 const el=element(tag,text)
 el.translate=false;el.dir='auto'
 return el
}
function button(text,click){
 const b=element('button',text);b.type='button';b.onclick=click;return b
}
function modal(id,title){
 const d=element('dialog',null,'fieldDialog')
 d.id=id
 const head=element('div',null,'fieldTop'),name=element('strong',title)
 name.id=id+'-title';d.setAttribute('aria-labelledby',name.id)
 head.append(name,button('关闭',()=>d.close()))
 d.append(head);d.onkeydown=e=>e.stopPropagation()
 document.body.append(d)
 return d
}

// Retain short samples only while that exact session is open. Never persist
// transcripts, patches or image bytes to localStorage or a remote endpoint.
export function journal(){
 const records=new Map()
 function observe(tasks,at=Date.now()){
  const ids=new Set(tasks.map(t=>t.id))
  for(const id of records.keys())if(!ids.has(id))records.delete(id)
  for(const t of tasks.slice(0,100)){
   let entry=records.get(t.id)
   if(!entry||entry.key!==t.project.key){
    entry={key:t.project.key,rows:[],seen:{},last:0};records.set(t.id,entry)
    const messages=(t.messages||[]).slice(-10)
    // Insert the latest tool samples before the latest assistant response.
    if(messages.at(-1)?.role==='assistant'&&messages.at(-1).text===t.answer)messages.pop()
    for(const m of messages){
     if(!['user','assistant'].includes(m.role)||!m.text)continue
     entry.rows.push({at:m.at,label:m.role==='user'?'派单':'回复',text:m.text.slice(-2800)})
    }
   }
   const turn=t.round??t.turnKey??t.startedAt
   if(turn!==entry.turn){entry.turn=turn;entry.seen={};entry.last=0}
   const {rows,seen}=entry
   function sample(label,value,stamp){
    if(!value)return
    const text=value.slice(-2800)
    if(seen[label]===text)return
    seen[label]=text
    if(rows.at(-1)?.text!==text)rows.push({at:stamp,label,text})
   }
   const time=t.updatedAt||t.endedAt||at
   const prompt=t.messages?.findLast(m=>m.role==='user')
   if(!entry.initialized){
    entry.initialized=true
    seen['派单']=(prompt?.text||t.current||t.title||'').slice(-2800)
    if(!rows.length&&seen['派单'])rows.push({at:t.startedAt,label:'派单',text:seen['派单']})
   }else sample('派单',prompt?.text||t.current||t.title,t.startedAt||time)
   if(!t.busy||at-entry.last>=1500){
    sample('终端',t.terminal,time);sample('代码差异',t.patch,time)
    sample('回复',t.stream||t.answer||(t.messages?.at(-1)?.role==='assistant'?t.messages.at(-1).text:''),time)
    sample('异常',t.problem,time)
    entry.last=at
   }
   if(rows.length>24)rows.splice(0,rows.length-24)
  }
 }
 return {observe,read:t=>records.get(t.id)?.key===t.project.key?records.get(t.id).rows.slice():[]}
}

export function tools(board,{inspect,visit,stopReason,prepare,say,handle}){
 const log=journal(),replay=modal('workReplay','工作回放'),hall=modal('deliveryHall','交付展示厅')
 const events=element('div',null,'journalSteps'),view=element('article'),nav=element('div',null,'fieldControls')
 const at=element('span'),bar=element('input'),text=literal('pre',''),owner=literal('strong','')
 const category=element('b')
 let slides=[],cursor=0,interval=null
 const toggle=button('播放',play)
 bar.type='range';bar.min=0;bar.step=1;bar.setAttribute('aria-label','工作回放')
 function pause(){clearInterval(interval);interval=null;toggle.textContent='播放'}
 function play(){
  if(interval)return pause()
  if(cursor===slides.length-1)jump(0)
  toggle.textContent='暂停'
  interval=setInterval(()=>jump(cursor+1),2300)
 }
 function jump(pos){
  cursor=Math.max(0,Math.min(pos,slides.length-1))
  const row=slides[cursor]
  if(cursor>=slides.length-1)pause()
  bar.value=cursor
  category.textContent=row?.label||'暂无记录'
  const time=row?.at?new Date(row.at):null
  at.textContent=row?(cursor+1)+' / '+slides.length+(time&&Number.isFinite(+time)?'   ·   '+time.toLocaleTimeString(currentLanguage()):''):''
  text.textContent=row?.text||'';text.scrollTop=0
  for(const [i,item] of [...events.children].entries())item.setAttribute('aria-current',String(i===cursor))
  events.children[cursor]?.scrollIntoView({block:'nearest',inline:'nearest'})
 }
 bar.oninput=()=>{pause();jump(+bar.value)}
 nav.append(toggle,bar,at)
 const middle=element('section',null,'journalBody')
 view.append(category,text);middle.append(events,view)
 replay.append(owner,middle,nav)
 replay.onclose=()=>{pause();slides=[];text.textContent=owner.textContent='';events.replaceChildren()}
 function open(id){
  const t=board.get(id)
  if(!t||replay.open)return
  prepare()
  log.observe(board.all());slides=log.read(t)
  owner.textContent=[t.project.name,t.provider,board.who(t)].filter(Boolean).join('  /  ')
  events.replaceChildren(...slides.map((r,i)=>button((i+1)+'  '+r.label,()=>{pause();jump(i)})))
  bar.max=Math.max(0,slides.length-1);toggle.disabled=bar.disabled=slides.length<2
  replay.showModal();jump(0)
 }
 window.addEventListener('office-replay',e=>open(e.detail))
 $('taskReplay').onclick=()=>open(board.selected())
 const filter=element('select'),shelf=element('section',null,'shelf')
 filter.setAttribute('aria-label','项目');hall.append(filter,shelf)
 let cards=[],turn=0
 function render(){
  shelf.replaceChildren()
  for(const c of cards.filter(c=>!filter.value||c.key===filter.value)){
   const box=button('',()=>{hall.close();c.open()})
   box.dataset.kind=c.kind
   const preview=element('div')
   if(c.pic){
    const img=element('img');img.loading='lazy';img.alt='';img.src=c.pic
    img.onerror=()=>img.replaceWith(literal('span',c.title))
    preview.append(img)
   }else if(c.body)preview.append(literal('pre',c.body.slice(0,230)))
   else preview.append(literal('b',c.kind==='EXE'?'EXE':'WEB'))
   box.append(preview,element('small',c.name+'  ·  '+c.kind),literal('strong',c.title))
   shelf.append(box)
  }
  if(!shelf.childElementCount)shelf.append(element('p','暂无归档成果。'))
 }
 filter.onchange=render
 hall.onclose=()=>{turn++;cards=[];shelf.replaceChildren()}
 $('exhibit').onclick=async()=>{
  prepare();const ticket=++turn
  filter.replaceChildren(new Option('全部',''));shelf.replaceChildren(element('p','正在载入…'))
  hall.showModal()
  try{
   const result=await inspect()
   if(ticket!==turn||!hall.open)return
   cards=result
   for(const [key,name] of new Map(cards.map(c=>[c.key,c.name])))filter.add(new Option(name,key))
   render()
  }catch{if(ticket===turn)shelf.replaceChildren(element('p','服务离线'))}
 }
 // Use stable IDs. Recheck availability and seating before every camera move.
 const panel=element('section',null,'fieldPatrol'),label=literal('strong',''),note=literal('span','')
 panel.id='fieldPatrol';panel.hidden=true
 let route=[],index=-1,clock=null,handling=false,waiting=null
 function restore(){
  if(!handling||document.hidden||stopReason())return
  clearInterval(waiting);handling=false
  const t=board.get(route[index])
  if(t&&['wait','issue','review'].includes(board.state(t))){
   report(t);panel.hidden=false;suspend.textContent='继续'
  }else advance()
 }
 function attend(fn){
  const t=board.get(route[index])
  if(!t)return advance()
  clearTimeout(clock);clock=null;handling=true;panel.hidden=true
  fn(t)
  waiting=setInterval(restore,300)
 }
 function stop(){
  handling=false;clearInterval(waiting);clearTimeout(clock);clock=null;route=[];index=-1;panel.hidden=true;note.textContent=label.textContent=''
 }
 const more=button('下一位',advance),suspend=button('暂停',()=>{
  if(!clock){schedule();return}
  clearTimeout(clock);clock=null;suspend.textContent='继续'
 })
 function schedule(){clearTimeout(clock);suspend.textContent='暂停';clock=setTimeout(advance,8500)}
 function report(t){
  action.textContent=({wait:'审批',issue:'排查',review:'验收'})[board.state(t)]||'看屏幕'
  label.textContent=(index+1)+' / '+route.length+'   '+[board.who(t),t.provider,t.project.name].filter(Boolean).join('  ·  ')
  const latest=t.stream||t.answer||t.terminal||t.messages?.findLast(m=>m.role==='assistant')?.text
  const lines=[tr(board.label(t)),t.current||t.title,latest?.trim().slice(-120)]
  note.textContent=[...new Set(lines.filter(Boolean))].join('   /   ')
 }
 function advance(){
  if(stopReason())return stop()
  while(++index<route.length){
   const t=board.get(route[index])
   if(!t||board.state(t)==='idle'||visit(t))continue
   report(t);panel.hidden=false;schedule();return
  }
  const empty=panel.hidden;stop();say(empty?'暂无可巡视工位':'巡视结束')
 }
 const read=button('工作回放',()=>attend(t=>open(t.id)))
 const action=button('看屏幕',()=>attend(handle))
 action.id='fieldHandle'
 panel.append(label,note,action,suspend,more,read,button('退出',stop))
 document.body.append(panel)
 $('rounds').onclick=()=>{
  stop();prepare()
  if(stopReason())return say('请先结束当前动作')
  route=patrolOrder(board.all(),board.state)
  advance()
 }
 window.addEventListener('keydown',e=>{if(!handling&&route.length&&['Escape','KeyA','KeyS','KeyW','KeyD','KeyM','KeyE','KeyV','Space'].includes(e.code))stop()},true)
 window.addEventListener('pointerdown',e=>{if(!handling&&route.length&&!panel.contains(e.target))stop()},true)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
 return {open,stop,get watching(){return panel.hidden||!clock?'':route[index]},observe(){
  log.observe(board.all())
  if(!panel.hidden){
   const t=board.get(route[index])
   if(t)report(t)
   else stop()
  }
 }}
}

// Only show aggregated status after all callbacks for a burst have settled.
// Individual dispatch remains bound to the same original session and turn.
export function receipts(publish,windowMs=480){
 let current=null
 function group(){
  const batch={rows:[],timer:null}
  function flush(){
   if(batch===current)current=null
   if(batch.rows.some(r=>!r.result))return
   publish(batch.rows)
  }
  batch.add=name=>{
   clearTimeout(batch.timer)
   const row={name};batch.rows.push(row)
   batch.timer=setTimeout(flush,windowMs)
   return (result,detail)=>{
    if(row.result)return
    row.result=result;row.detail=detail
    if(batch!==current)flush()
   }
  }
  return batch
 }
 return name=>(current??=group()).add(name)
}
export function hitSummary(rows){
 const count=status=>rows.filter(r=>r.result===status).length
 return [tr('命中')+' '+rows.length,...['已发送','已入队','未发送','模拟'].filter(count).map(k=>tr(k)+' '+count(k))].join('  ·  ')
}
