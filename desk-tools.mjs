import {verdict} from './work-rules.js'
import {visibleText} from './conversation.mjs'
import {sessionState,diagnose} from './session-state.js'

const fold=s=>s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
const compact=s=>visibleText(s).replace(/\s+/g,' ').trim()
const name=t=>t.hireName||t.name||[t.provider,t.number?'#'+t.number:t.id?.slice(-6)].filter(Boolean).join(' ')

// Session data and the recent action journal never leave server memory here.
// Search is constrained to already observed conversations and delivery metadata.
export function deskTools(reports,projects,external){
 const events=[],names=new Map(projects.map(p=>[p.key,p.name]))
 function record(action,t={},note=''){
  const origin=external.get(t.id)
  const key=t.key||t.project?.key||origin?.key
  events.unshift({action,id:t.id,round:t.round,at:Date.now(),key,project:names.get(key)||t.project?.name||origin?.project,
   name:name(origin?{...origin,...t}:t),note:compact(String(note||'').split('\n以下附件为参考资料')[0]).slice(0,120)})
  if(events.length>300)events.pop()
 }
 const reportRow=r=>({key:r.key,ref:r.ref,id:r.id,project:names.get(r.key),name:r.name,at:r.at})
 function brief({tasks,offline},{since,until}={}){
  const recent=[]
  if(Number.isSafeInteger(since)&&since>0&&Number.isSafeInteger(until)&&since<until){
   for(const r of [...reports.values()].reverse()){
    if(r.at<=since||r.at>until)continue
    recent.push({...reportRow(r),title:compact(r.title).slice(0,130),status:r.status,
     result:r.rolled?'已回滚':r.reworked?'已返工':r.accepted?'已验收':r.status==='已完成'?verdict(r.testRuns).label:'查看原因'})
   }
  }
  const groups={wait:[],issue:[],review:[],work:[]}
  for(const t of tasks){
   const kind=diagnose(t)?.kind==='stall'?'issue':sessionState(t,t.manual&&t.review!=='closed'&&t.review!=='accepted')
   if(!groups[kind])continue
   groups[kind].push({id:t.id,key:t.key,project:t.project,name:t.name,status:t.status,title:compact(t.title).slice(0,130),
    manual:t.manual,statusKey:t.statusKey,lastPrompt:t.lastPrompt,review:t.review})
  }
  for(const r of [...reports.values()].reverse()){
   if(r.status==='已完成'&&!r.accepted&&!r.reworked&&!r.rolled)
    groups.review.push({...reportRow(r),title:compact(r.title).slice(0,130)})
  }
  return {groups,offline,at:Date.now(),recent}
 }
 function find(tasks,query){
  const q=typeof query==='string'?query.trim().slice(0,128):''
  if(!q)return []
  const words=fold(q).split(/\s+/).slice(0,12)
  const results=[],seen=new Set()
  function match(kind,info,source){
   const text=compact(source)
   if(!text)return
   const s=fold(text),at=s.indexOf(words[0])
   if(at<0||!words.every(w=>s.includes(w)))return
   const start=Math.max(0,at-32),snippet=(start?'…':'')+text.slice(start,start+138)
   const key=[info.ref||info.id,kind,snippet].join('\0')
   if(seen.has(key))return
   seen.add(key);results.push({...info,kind,snippet})
  }
  for(const t of tasks){
   const who={id:t.id,manual:!t.number,name:name(t),key:t.project.key,project:t.project.name,at:t.updatedAt}
   for(const m of [...t.messages||[]].reverse()){
    if(m.role==='user'||m.role==='assistant')match('message',{...who,at:m.at||who.at},m.text)
   }
   for(const text of [t.title,t.current,t.answer,t.stream])match('message',who,text)
  }
  for(const r of [...reports.values()].reverse()){
   const row=reportRow(r)
   for(const file of [...r.changes,r.image?.name])match('file',row,file)
   match('delivery',row,r.title);match('delivery',row,r.text)
  }
  return results.sort((a,b)=>(b.at||0)-(a.at||0)).slice(0,36)
 }
 return {record,brief,find,journal:()=>events.slice()}
}
