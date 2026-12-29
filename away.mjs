// Only the workspaces and counters needed for a recap. Never include any
// prompt, source, approval text or path in the response.
export function awayReport(ledgers,tasks,since,until=Date.now()){
 if(!Number.isSafeInteger(since)||!Number.isSafeInteger(until)||since<0||since>until)throw Error('时间范围无效')
 const totals={done:0,failed:0,stopped:0,known:0,unknown:0,cost:0,waiting:0}
 const result={since,until,...totals,limited:false,projects:[]}
 const groups=new Map()
 const group=key=>{
  if(!groups.has(key))groups.set(key,{key,...totals})
  return groups.get(key)
 }
 for(const t of tasks)if(t.approvals?.length||t.status==='等待确认')group(t.project?.key).waiting++
 for(const [key,{people}] of ledgers){
  const staff=Object.values(people)
  if(staff.length>=180)result.limited=true
  for(const {history=[]} of staff){
   if(history.length>=32&&history.at(-1).at>since)result.limited=true
   for(const round of history){
    if(!(round.at>since&&round.at<=until))continue
    const row=group(key)
    if(round.status==='已完成')row.done++
    else if(round.status==='已停止')row.stopped++
    else if(round.status==='出错')row.failed++
    else continue
    if(Number.isFinite(round.cost)&&round.cost>=0){row.cost+=round.cost;row.known++}
    else row.unknown++
   }
  }
 }
 for(const row of groups.values()){
  for(const metric of Object.keys(totals))result[metric]+=row[metric]
  result.projects.push(row)
 }
 result.projects.sort((a,b)=>(b.waiting-a.waiting)||(b.failed-a.failed)||(b.done-a.done))
 return result
}

// A separate, allow-listed feed for screen sharing. Don't pass a real identifier,
// project key or text through, even to offscreen canvases or hidden UI.
export function recordingFeed(){
 const projects=new Map(),employees=new Map()
 const ordinal=(m,id)=>{
  if(!m.has(id))m.set(id,m.size+1)
  return String(m.get(id)).padStart(2,'0')
 }
 const suite=p=>{
  const n=ordinal(projects,p.key)
  return {key:'suite-'+n,name:'Project '+n}
 }
 const providers=['Codex','Claude','Antigravity','DeepSeek','OpenCode','Gemini','Cursor','Copilot']
 const statuses=['工作中','停止中','已停止','等待确认','出错','多个来源','已完成']
 return ({tasks,workspaces,offline})=>({
  offline,providers:{},flows:[],projects:workspaces.map(w=>suite(w.project)),
  tasks:tasks.map(t=>{
   const project=suite(t.project),num=ordinal(employees,t.id)
   const provider=providers.includes(t.provider)?t.provider:'Agent'
   return {project:project.name,key:project.key,id:'staff-'+num,name:provider+' · '+num,provider,
    busy:!!t.busy,status:t.approvals?.length?'等待确认':statuses.includes(t.status)?t.status:'待命',
    review:['accepted','closed'].includes(t.delivery?.review)?'closed':undefined,
    manual:true,approvals:[],title:'',text:''}
  })
 })
}
