// These are display decisions. Never derive an authorization from a pose or a timer.
export function verdict(runs){
 if(runs?.failed)return {key:'fail',label:'测试失败'}
 if(runs?.passed&&!runs.unknown)return {key:'pass',label:'测试命令通过'}
 return {key:'unknown',label:'未验证'}
}
export const retest='只补充验证，不修改源代码。运行与本轮交付相关的现有测试，回传实际运行命令、退出码和失败项。条件不足时说明阻塞。'
export const confirmReview=(runs,ask)=>verdict(runs).key!=='fail'||ask('有测试失败，仍要接受吗？')
export const queuedSend=t=>!!t&&(t.mode==='queue'||(t.busy??t.status==='工作中')&&(t.mode==='editor'||t.number&&t.provider!=='Codex'))
export function activity(t,base){
 if(!t)return base
 if(t.approvals?.length||t.status==='等待确认')return '待审批'
 if(['停止中','已停止','出错','多个来源'].includes(t.status))return t.status
 if(t.officeSignal&&t.busy)return '异常'
 if(t.queued>0)return t.busy?'工作中 · 排队 '+t.queued:'排队中'
 if(t.status==='已完成')return base==='待验收'?base:'已完成'
 if(t.busy||t.status==='工作中')return '工作中'
 if(t.control&&!t.stopOnly||t.number)return '等待输入'
 return base
}
export function dispatchLedger(){
 const log=new Map()
 function sent(id,t,text,at,error,queued=queuedSend(t)){
  const list=log.get(id)||[]
  const previous=t?.messages?.filter(m=>m.role==='user'&&m.text?.trim()===text.trim()).at(-1)
  list.unshift({at,text:text.trim(),after:previous?.at||0,error,queued,project:t?.project?.key})
  list.length=Math.min(list.length,12)
  log.delete(id);log.set(id,list)
  if(log.size>120)log.delete(log.keys().next().value)
 }
 function read(t){
  const used=new Set(),messages=t?.messages||[]
  const list=(log.get(t?.id)||[]).filter(n=>!n.project||n.project===t.project?.key)
  // Match identical instructions once each, in dispatch order.
  // A reply to an earlier turn cannot confirm a later send.
  for(const n of [...list].reverse()){
   if(n.error){n.label='发送失败 · '+n.error;continue}
   const i=messages.findIndex(m=>m.role==='user'&&m.at>n.after&&m.at>=n.at-1500&&
    (!n.matched||n.matched===m.at)&&m.text?.trim()===n.text&&!used.has(m.at))
   if(i>=0){
    used.add(messages[i].at);n.matched=messages[i].at
    const round=messages[i].round
    const next=messages.slice(i+1).find(m=>m.role==='user'||m.role==='assistant')
    if(next?.role==='assistant'&&(!round||next.round===round))n.answered=true
    if(round&&round===t.round&&(!i||messages[i-1].round!==round)){
     if(t.startedRound===round)n.started=true
     if(t.status==='已完成')n.finished=true
     if(t.status==='已停止'||t.status==='出错')n.stopped=t.status
    }
   }
   n.label=n.stopped|| (n.finished?'已执行 · 本轮结束，待核对':n.answered?'已回复 · 请核对结果':n.started?'执行中':n.matched?'会话已收到':n.queued?'已入队 · 等待接收':'已发送 · 等待回执')
  }
  return list
 }
 return {sent,read}
}
export function patrolOrder(tasks,state){
 const ranks={wait:0,issue:1,review:2,work:3}
 return tasks.filter(t=>Object.hasOwn(ranks,state(t))).sort((a,b)=>ranks[state(a)]-ranks[state(b)]||
  (a.updatedAt||a.startedAt||0)-(b.updatedAt||b.startedAt||0)).map(t=>t.id)
}
export function category(text){
 for(const [k,re] of [
  ['修复排障',/排查|修复|调试|异常|bug|fix|debug/i],['质量验证',/测试|验收|审查|审计|test|review/i],
  ['视觉设计',/图片|美术|建模|设计|界面|图标|\bui\b|image|design/i],['数据分析',/报表|分析|数据|统计|analy|data/i],
  ['工程开发',/代码|开发|实现|接口|重构|编程|api|implement|refactor/i],['文档写作',/文档|说明|翻译|文章|写作|readme|docs/i]
 ])if(re.test(text))return k
 return '综合任务'
}
// Ranking only reuses project-local categories and outcomes, never chat text.
export function recommend(text,eligible,people){
 if(!text.trim())return
 const skill=category(text)
 return eligible.map(t=>{
  const record=people.find(p=>p.id===t.id),history=record?.history||[]
  const same=history.filter(h=>h.skill===skill)
  const done=same.filter(h=>h.status==='已完成').length
  const rework=record?.metrics?.rework||0
  const score=(done+1)/(same.length+2)+.06*Math.log1p(done)-Math.min(.3,.2*rework/Math.max(history.length,1))
  return {t,skill,done,total:same.length,rework,score}
 }).filter(x=>x.done).sort((a,b)=>b.score-a.score)[0]
}

export function entertainment(){
 return typeof localStorage!=='undefined'&&localStorage.getItem('officePlayOnly')==='1'
}
export const rehearsal='娱乐模式 · 仅演练，未发送给真实会话'
