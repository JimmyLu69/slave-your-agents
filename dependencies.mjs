import {randomUUID} from 'node:crypto'

// One authorization is good for one exact future turn. Checkpoints may
// preserve the instruction draft but never the authorization or recipients.
export function dependencies({get,report,over,send,desk}){
 const jobs=new Map()
 const live=j=>j.state==='waiting'||j.state==='running'
 const match=(t,key)=>t&&t.project.key===key&&t.number&&!t.tempJob&&!t.departing
 const label=t=>t.hireName||t.provider+' #'+t.number
 const stale='项目、轮次或人员状态已变化，请刷新'
 function gate(job){
  const target=get(job.target)
  if(!match(target,job.key)||target.busy||target.round!==job.round)return 'stale'
  let wait=false
  for(const source of job.needs){
   const t=get(source.id)
   if(!match(t,job.key))return 'stale'
   // Chained steps may refer only to an earlier, explicitly authorized job.
   // A manual task on the same turn can never satisfy a cancelled step.
   if(source.via){
    const parent=jobs.get(source.via)
    if(!parent||!live(parent)&&parent.state!=='done')return 'upstream'
    if(parent.state==='waiting'){wait=true;continue}
   }
   if(t.round!==source.round)return 'stale'
   const r=report(t.id+'/'+source.round)
   if(!r&&['工作中','等待确认'].includes(t.status)){wait=true;continue}
   if(!r||r.key!==job.key||r.status!=='已完成'||r.reworked||r.rolled)return 'upstream'
   if(job.accept&&!r.accepted)wait=true
  }
  return wait?'waiting':over(job.key)?'budget':'ready'
 }
 function fail(job,why){
  desk?.forget(job.key,job.id)
  job.state='blocked'
  job.reason=why
 }
 // Process oldest first. An edge can only point backwards, so cancellation
 // propagates through the whole chain without traversing cycles or polling.
 let queued=false
 function check(){
  if(queued||!jobs.size)return
  queued=true
  queueMicrotask(()=>{
   queued=false
   for(const job of jobs.values()){
    if(job.state!=='waiting')continue
    const reason=gate(job)
    if(reason==='waiting'||reason==='ready'&&desk?.paused)continue
    if(reason!=='ready'){fail(job,reason);continue}
    job.state='running'
    // manager.control atomically checks the expected round and starts a turn
    // before returning. Never retry an ambiguous or rejected submission.
    try{
     Promise.resolve(send(job)).catch(()=>{fail(job,'stale');check()})
    }catch{fail(job,'stale')}
   }
  })
 }
 function complete(r){
  for(const j of jobs.values()){
   if(j.state!=='running'||j.target!==r.id||j.round+1!==r.round||j.key!==r.key)continue
   desk?.forget(j.key,j.id)
   j.state=r.status==='已完成'?'done':'failed'
   j.ref=r.ref
  }
  check()
 }
 function create({key,target,round,text,needs,accept}){
  desk?.check()
  const t=get(target)
  if(!match(t,key)||t.busy||t.round!==round||typeof accept!=='boolean'||
    !Array.isArray(needs)||!needs.length||needs.length>59||
    new Set(needs.map(n=>n?.id)).size!==needs.length)throw Error(stale)
  if(typeof text!=='string'||!text.trim()||text.length>6000)throw Error('请填写 1 至 6000 字任务')
  if(over(key))throw Error('已达预算，未启动下一阶段')
  for(const j of jobs.values()){
   if(j.state==='waiting'&&(j.target===target||j.needs.some(n=>n.id===target)))throw Error(stale)
  }
  const sources=needs.map(n=>{
   const s=get(n?.id)
   if(!match(s,key)||s===t||s.id===target)throw Error(stale)
   if(n.via){
    const parent=jobs.get(n.via)
    if(!parent||parent.state!=='waiting'||parent.target!==s.id||parent.key!==key||
     s.round!==parent.round||n.round!==s.round+1)throw Error(stale)
   }else{
    if(s.round!==n.round||!['工作中','等待确认','已完成'].includes(s.status))throw Error(stale)
    if(s.status==='已完成'){
     const r=report(s.id+'/'+s.round)
     if(!accept||!r||r.accepted||r.rolled||r.reworked||r.status!=='已完成')throw Error(stale)
    }
   }
   return {id:s.id,name:label(s),round:n.round,via:n.via||undefined}
  })
  const job={id:randomUUID(),key,target,round,name:label(t),text:text.trim(),needs:sources,accept,state:'waiting',at:Date.now()}
  if(gate(job)!=='waiting')throw Error(stale)
  jobs.set(job.id,job)
  remember(job)
  for(const [id,row] of jobs){
   if(jobs.size<=100)break
   if(!live(row)&&![...jobs.values()].some(j=>j.state==='waiting'&&j.needs.some(n=>n.via===id)))jobs.delete(id)
  }
  return {id:job.id}
 }
 // Build both edges synchronously. No tick can dispatch half a plan.
 function sequence({key,source,reviewer,tester,accept}){
  if(!source||source.via||!reviewer||!tester||new Set([source.id,reviewer.id,tester.id]).size!==3)
   throw Error('请选择同一项目的三位不同成员')
  const first=create({key,target:reviewer.id,round:reviewer.round,needs:[source],text:reviewer.text,accept})
  let next
  try{
   next=create({key,target:tester.id,round:tester.round,needs:[{id:reviewer.id,round:reviewer.round+1,via:first.id}],text:tester.text,accept})
  }catch(e){
   jobs.delete(first.id);desk?.forget(key,first.id);throw e
  }
  for(const id of [first.id,next.id])jobs.get(id).handoff=true
  return {ids:[first.id,next.id]}
 }
 function cancel({key,id}){
  const job=jobs.get(id)
  if(!job||job.key!==key||job.state!=='waiting')throw Error(stale)
  desk?.forget(job.key,job.id)
  job.state='cancelled';check()
  return {ok:true}
 }
 function list(key){
  return [...jobs.values()].filter(j=>j.key===key).reverse()
 }
 function remember(job){
  desk?.remember(job.key,job.id,{kind:'dependency',queue:[job.text],name:job.name,needs:job.needs.map(n=>n.name),accept:job.accept})
 }
 function checkpoint(key){for(const j of list(key))if(live(j))remember(j)}
 return {create,sequence,cancel,list,check,complete,checkpoint,busy:()=>[...jobs.values()].some(live)}
}
