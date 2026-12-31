import {tr,currentLanguage} from './language.js'
import {labels} from './session-state.js'

const verbs={run:'派单',start:'开始执行',steer:'追加指令',continue:'继续',stop:'中断',close:'关闭会话',dismiss:'裁员',
 allow:'允许一次',deny:'拒绝',accept:'通过验收',unaccept:'取消验收',rework:'返工',undo:'回滚',pause:'暂停派单',resume:'恢复派单'}
const titles={brief:'上班简报',journal:'操作记录'}
const node=(tag,text,cls)=>{
 const n=document.createElement(tag)
 if(text!=null)n.textContent=text
 if(cls)n.className=cls
 return n
}
function literal(value){
 const n=node('bdi',value);n.translate=false
 return n
}
const button=(text,fn)=>{
 const n=node('button',text)
 n.type='button';n.onclick=fn;return n
}
const groupOrder=['wait','issue','review','work']
export function installTools(api,scene,read){
 const panel=node('dialog',null,'studioDialog')
 panel.id='officeTools';panel.setAttribute('aria-labelledby','toolsTitle')
 const title=node('h2'),desc=node('p'),head=node('div',null,'toolsHead'),body=node('div',null,'toolsBody')
 title.id='toolsTitle'
 const done=button('×',()=>panel.close())
 done.setAttribute('aria-label','关闭')
 const refresh=button('刷新',()=>open(mode))
 head.append(title,refresh,done);panel.append(head,desc,body)
 panel.addEventListener('keydown',e=>e.stopPropagation())
 panel.addEventListener('click',e=>{if(e.target===panel)panel.close()})
 document.body.append(panel)
 let mode,version=0,chip,filter=''
 const fmt={format:at=>new Intl.DateTimeFormat(currentLanguage(),{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(at)}
 async function fetchBrief(period){
  const report=await api('brief',period)
  if(Object.values(report.groups).some(rows=>rows.some(t=>t.manual))){
   const {visibleSeats,pendingReviews}=await import('./projects.js')
   for(const key of groupOrder)report.groups[key]=visibleSeats(report.groups[key])
   const pending=pendingReviews(report.groups.review)
   report.groups.review=report.groups.review.filter(t=>!t.manual||pending.has(t.id))
  }
  return report
 }
 function jump(item){
  panel.close()
  const {key,ref,id}=item
  window.dispatchEvent(ref?new CustomEvent('office-projects',{detail:{key,ref,tab:3}}):new CustomEvent('office-session',{detail:id}))
 }
 function summary({groups,offline,at,recent},period){
  desc.textContent=fmt.format(at)+(offline?' · '+tr('外部发现不可用'):'')
  const metrics=node('div',null,'toolsMetrics'),list=node('div',null,'toolsRows')
  function select(kind){
   filter=kind
   for(const b of metrics.children)b.setAttribute('aria-pressed',String(b.dataset.kind===kind))
   list.replaceChildren()
   for(const k of groupOrder)if(!kind||k===kind)for(const row of groups[k]){
    const b=button('',()=>jump(row)),text=node('div')
    b.dataset.kind=k;b.dataset.id=row.id
    text.append(literal([row.project,row.name].join(' / ')),literal(row.title))
    b.append(node('small',tr(k==='issue'&&row.status!=='工作中'?row.status:labels[k])),text,node('span','›'))
    list.append(b)
   }
   if(!list.childElementCount)list.append(node('p','暂无待处理事项'))
   body.scrollTop=0
  }
  for(const k of groupOrder){
   const b=button('',()=>select(filter===k?'':k))
   b.dataset.kind=k;b.append(node('strong',groups[k].length),node('span',labels[k]))
   metrics.append(b)
  }
  body.replaceChildren(metrics,list);select(filter)
  if(period){
   const rows=node('div',null,'toolsRows')
   for(const item of recent||[]){
    const b=button('',()=>jump(item)),text=node('div')
    text.append(literal([item.project,item.name].join(' / ')),literal(item.title))
    b.append(node('small',item.status+' · '+item.result),text,node('span','›'));rows.append(b)
   }
   if(!rows.childElementCount)rows.append(node('p','这段时间没有保留的交付明细。'))
   body.prepend(node('h3','离开期间 · 本次服务保留的交付'),rows,node('h3','现在需要处理'))
  }
 }
 function journal(rows){
  desc.textContent=tr('仅本次服务运行期间')+' · '+rows.length
  const list=node('div',null,'toolsLog')
  for(const row of rows){
   const n=node('div'),detail=node('div')
   n.dataset.action=row.action
   detail.append(literal([row.project,row.name].filter(Boolean).join(' / ')))
   if(row.note)detail.append(literal(row.note))
   n.append(node('time',fmt.format(row.at)),node('strong',verbs[row.action]||row.action),detail)
   list.append(n)
  }
  if(!rows.length)list.append(node('p','暂无记录'))
  body.replaceChildren(list)
 }
 async function open(value,period){
  chip?.remove()
  if(document.pointerLockElement)document.exitPointerLock()
  document.querySelectorAll('#officeMore[open],#deskMore[open]').forEach(d=>d.open=false)
  const v=++version
  if(!panel.open||mode!==value)filter=''
  mode=value
  title.textContent=titles[mode]
  desc.textContent='…';body.replaceChildren()
  if(!panel.open)panel.showModal()
  try{
   const result=await (mode==='brief'?fetchBrief(period):api('journal'))
   if(v===version&&panel.open)(value==='brief'?summary:journal)(result,period)
  }catch(e){if(v===version)desc.textContent=e.message}
 }
 panel.onclose=()=>{version++;body.replaceChildren()}
 for(const key of Object.keys(titles)){
  window.addEventListener('office-'+key,e=>open(key,e.detail))
  for(const b of document.querySelectorAll('[data-office-'+key+']'))b.addEventListener('click',()=>open(key))
 }
 // No polling and no extra request in an empty or first-run office.
 async function arrival(tasks){
  if(!tasks?.length||version||document.querySelector('#welcome[open]'))return
  try{
   const {groups}=await fetchBrief()
   if(version||!Object.values(groups).some(rows=>rows.length))return
   chip=button('',()=>open('brief'));chip.id='briefChip'
   chip.append(node('strong','上班简报'))
   for(const k of groupOrder)if(groups[k].length)chip.append(node('span',tr(labels[k])+' '+groups[k].length))
   if(scene){
    document.getElementById('officeNotices')?.append(chip)
    setTimeout(()=>chip.remove(),11000)
   }else{
    // Counts are already in the dashboard filters. Keep the shortcut
    // inline with them instead of floating over project and reply controls.
    chip.replaceChildren(node('strong','上班简报'))
    document.getElementById('filters')?.append(chip)
   }
  }catch{}
 }
 if(scene)window.addEventListener('office-ready',e=>setTimeout(()=>arrival(e.detail.all()),2200),{once:true})
 else setTimeout(()=>arrival(read()?.tasks),1300)
}
