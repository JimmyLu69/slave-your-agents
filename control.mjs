import {conflicts} from './social.js'
import {recordingFeed} from './away.mjs'
import {randomBytes} from 'node:crypto'
import {spawn} from 'node:child_process'
import {phone} from './remote.mjs'
import {meters} from './meter.mjs'
import {updater} from './updates.mjs'

export function controls({url,manager,live,flows,fixture,shutdown,ops}){
 const stats=meters(),tabs=new Set(),recording=recordingFeed()
 const idle=()=>!manager.snapshot().tasks.length&&!ops.busy()
 const updates=updater(idle)
 let scans,nextScan=0
 async function people(){
  if(!scans||Date.now()>nextScan){
   nextScan=Date.now()+6000
   scans=live.list().then(r=>r.agents,()=>null)
  }
  const agents=await scans
  const view=manager.snapshot()
  return {...view,offline:!agents,tasks:[...view.tasks,...(agents||[]).filter(t=>!manager.has(t.id))]}
 }
 function who(t){return t.hireName||t.provider+' · '+(t.number?'#'+t.number:t.ref?.slice(-6)||t.id.slice(-6))}
 async function snapshot(source){
  const {tasks,providers,workspaces,offline}=source||await people()
  return {projects:workspaces.map(({project:{name,key}})=>({name,key})),providers,offline,
   flows:flows.list().filter((f,i,all)=>f.running||i>=all.length-12)
    .map(({id,key,project,goal,status,mode,running,cancel,startedAt,updatedAt,total,lines})=>({
     id,key,project,goal,status,mode,running,cancel,startedAt,updatedAt,total,paused:!!ops.dispatchDesk.paused,
     lines:(lines||[]).map(({role,name,id,round,state,startedAt,endedAt})=>({role,name,id,round,state,startedAt,endedAt}))
    })),
   tasks:tasks.map(t=>({
    queued:t.queued,testRuns:t.testRuns,
    review:t.delivery?.round===t.round?t.delivery?.review:undefined,
    statusKey:t.round||t.turnKey||t.version||t.messages?.findLast(m=>m.role==='user')?.at||t.startedAt||t.title,lastPrompt:t.messages?.findLast(m=>m.role==='user')?.at,
    key:t.project.key,number:t.number,tempJob:t.tempJob,canAssign:!!(!t.busy&&!t.worker&&!t.tempJob&&!t.stopOnly&&(t.number||t.control)&&!['等待确认','多个来源','停止中'].includes(t.status)),
    id:t.id,name:who(t),provider:t.provider,model:t.model,project:t.project.name,ref:t.round??t.version,
    busy:t.busy,status:t.status,stage:t.stage,control:!!t.control,stopOnly:!!t.stopOnly,manual:!t.number,background:t.mode==='background',
    stop:!!((t.number||t.control)&&(t.busy||t.worker)&&(t.mode!=='queue'||t.desktopStop)),
    steer:!!(!t.tempJob&&(t.number||t.control)&&!t.stopOnly&&t.status!=='等待确认'&&(!t.busy||t.canSteer!==false)),
    title:t.current||t.title||t.prompt||'',text:(t.problem||t.stream||t.answer||t.terminal||t.messages?.at(-1)?.text||t.log||'').slice(-3500),
    approvals:t.number?t.approvals:[],tokens:t.usage?.total,updated:t.updatedAt||t.endedAt||t.startedAt
   }))}
 }
 async function command({action,id,ref,text='',project,provider}){
  if(updates.busy)throw Error('更新中，请稍后再试')
  if(typeof text!=='string'||text.length>12000)throw Error('指令无效')
  text=text.trim()
  if(action==='run')return {id:await manager.launch(project,provider,text)}
  if(!['steer','stop','continue','decision','close'].includes(action)||typeof id!=='string')throw Error('此操作不可用')
  if(manager.has(id))await manager.control(id,action,text,ref)
  else {
   if(['decision','close'].includes(action))throw Error('请使用原客户端')
   await live.control(id,action,text,ref)
   nextScan=0
  }
  return {id}
 }
 const mobile=phone({snapshot,command:(data)=>{
  if(data.action==='close')throw Error('请在本机关闭会话')
  return command(data)
 },test:fixture})
 let tray,ready=false
 const key=randomBytes(32).toString('hex')
 function startTray(){
  if(process.platform!=='win32'||fixture)throw Error('系统托盘仅支持 Windows 桌面')
  if(tray)return
  const child=spawn('powershell.exe',['-STA','-NoProfile','-NonInteractive','-File','tray.ps1'],{
   windowsHide:true,stdio:['pipe','ignore','ignore'],env:{SystemRoot:process.env.SystemRoot,PATH:process.env.PATH,
    ProgramFiles:process.env.ProgramFiles,'ProgramFiles(x86)':process.env['ProgramFiles(x86)'],TEMP:process.env.TEMP,TMP:process.env.TMP,LOCALAPPDATA:process.env.LOCALAPPDATA,USERPROFILE:process.env.USERPROFILE,
    OFFICE_URL:url,OFFICE_PID:String(process.pid),OFFICE_KEY:key}})
  child.stdin.on('error',()=>{})
  tray=child
  const clear=()=>{if(child===tray){tray=null;ready=false}}
  child.on('exit',clear);child.on('error',clear)
 }
 const targets=tasks=>tasks.filter(t=>t.busy&&t.stop&&t.ref!=null&&t.status!=='停止中').map(t=>({
  name:t.name,project:t.project,id:t.id,ref:t.ref,manual:t.manual
 }))
 async function dispatch(data){
  if(updates.busy)throw Error('更新中')
  const gate=ops.dispatchDesk
  if(data.action==='pause'||data.action==='resume'){
   gate.toggle(data.action==='pause',data.stamp)
   ops.tools.record(data.action)
   if(!gate.paused)ops.resume()
   return {paused:gate.paused}
  }
  if(data.action==='interrupt'){
   if(!gate.paused||gate.stamp!==data.stamp||!Array.isArray(data.targets)||!data.targets.length||data.targets.length>120)throw Error('请先暂停派单并核对正在执行的轮次')
   const active=targets((await snapshot()).tasks)
   if(!gate.paused||gate.stamp!==data.stamp)throw Error('派单状态已变化，请刷新重试')
   const seen=new Set()
   const matched=data.targets.map(ref=>{
    const t=active.find(a=>a.id===ref.id&&a.ref===ref.ref&&a.manual===ref.manual)
    if(!t||seen.has(t.id)||t.manual&&data.external!==true)throw Error('工作轮次已变化，请重新核对')
    seen.add(t.id)
    return t
   })
   const replies=await Promise.allSettled(matched.map(t=>command({action:'stop',id:t.id,ref:t.ref})))
   return {sent:replies.filter(r=>r.status==='fulfilled').length,failed:replies.filter(r=>r.status==='rejected').length}
  }
  const result=await ops.dispatch(data)
  if(data.action==='configure')for(const j of flows.list())if(j.key===data.key&&j.running&&!j.cancel)
   gate.remember(j.key,j.id,{kind:j.mode,queue:[j.goal]})
  return result
 }
 async function handle(path,data){
  switch(path){
   case 'snapshot':return snapshot()
   case 'brief':return ops.tools.brief(await snapshot(),data)
   case 'journal':return ops.tools.journal()
   case 'find':return ops.tools.find((await people()).tasks,data.q)
   case 'recording':return recording(await people())
   case 'away':{
    // Read discovery first so an external turn observed on our return is
    // included in this interval, even if it ended while the browser was shut.
    const {tasks,workspaces,offline}=await people()
    const report=ops.away(tasks,data.since)
    const names=new Map([...workspaces,...tasks].map(({project})=>[project.key,project.name]))
    for(const row of report.projects)row.name=names.get(row.key)
    if(offline)report.limited=true
    return report
   }
   case 'shift':
    if(updates.busy)throw Error('更新中')
    return ops.shift.action(data)
   case 'projects':{
    const live=await people(),view=await snapshot(live)
    for(const t of view.tasks)if(!view.projects.some(p=>p.key===t.key))
     view.projects.push({key:t.key,name:t.project,external:true})
    const project=view.projects.find(p=>p.key===data.key)||view.projects[0]
    const detail=data.view==='dispatch',key=project.key
    const info=ops.dispatchDesk.view(key,detail)
    if(detail){
     info.targets=targets(view.tasks)
     info.trees=live.tasks.filter(t=>t.project.key===key&&t.number&&t.worktree)
      .map(t=>({...t.worktree,id:t.id,name:who(t)}))
    }
    const clashes=conflicts(live.tasks.filter(t=>t.project.key===key))
    return {projects:view.projects,providers:view.providers,project,clashes,dispatch:info,tasks:view.tasks.filter(t=>t.key===key),...ops.snapshot(key,data.view)}
   }
   case 'assign':{
    const t=(await snapshot()).tasks.find(t=>t.id===data.id)
    if(!t?.canAssign||t.key!==data.key||t.ref!==data.ref)throw Error('项目、轮次或人员状态已变化，请刷新')
    return command({...data,action:'steer'})
   }
   case 'dispatch':return dispatch(data)
   case 'project':
    if(updates.busy)throw Error('更新中')
    return ops.action(data)
   case 'command':return command(data)
   case 'meter':return stats.read((await people()).tasks.map(t=>({name:who(t),id:t.id,pid:manager.pid(t.id)||t.processId,provider:t.provider,busy:t.busy})))
   case 'status':return {mobile:mobile.status(),tray:ready,updateMethod:updates.method,windows:process.platform==='win32'&&!fixture}
   case 'tray':
    startTray()
    for(let n=0;n<40&&tray&&!ready;n++)await new Promise(resolve=>setTimeout(resolve,150))
    if(!ready)throw Error('无法启动系统托盘，请检查 Windows PowerShell 设置')
    return {ok:true}
   case 'mobile-on':return mobile.start(data.ip)
   case 'mobile-off':mobile.stop();return mobile.status()
   case 'version':return {...await updates.check(data.force===true),idle:!fixture&&idle()&&!updates.busy}
   case 'update':{
    if(fixture)throw Error('测试服务不执行安装')
    const result=await updates.install(data.tag)
    if(result.exit)setTimeout(shutdown,500)
    return result
   }
   default:throw Error('未知操作')
  }
 }
 function notify(t,status){
  const message=[t.project.name,t.provider+(t.number?' #'+t.number:' · '+t.id.slice(-6)),status].join(' · ').replace(/[\r\n]/g,' ').slice(0,160)
  if(ready&&tray?.stdin.writable)tray.stdin.write(Buffer.from(message).toString('base64')+'\n')
  else for(const res of tabs)res.write('event: notice\ndata: '+JSON.stringify({id:randomBytes(12).toString('hex'),message})+'\n\n')
 }
 return {handle,startTray,notify,get busy(){return updates.busy},
  watch(res){
   res.writeHead(200,{'Content-Type':'text/event-stream'})
   res.write(': connected\n\n')
   tabs.add(res);res.on('close',()=>tabs.delete(res))
  },
  async trayAction(req,end){
   if(!tray||req.method!=='POST'||req.headers['x-office-key']!==key)return end(403)
   const cmd=req.url.slice(6)
   if(cmd==='ready'){ready=true;return end(200)}
   if(cmd==='exit'){
    if(updates.busy)return end(409,'正在更新')
    setTimeout(shutdown,200);return end(200)
   }
   if(cmd==='agents'){
    const {tasks}=await people()
    return end(200,JSON.stringify({active:tasks.filter(t=>t.busy).length,total:tasks.length,
     rows:tasks.filter(t=>t.busy).slice(0,15).map(t=>who(t)+' / '+t.project.name+' / '+t.status)}))
   }
   if(!['hide','manage','office'].includes(cmd))return end(404)
   for(const res of tabs)res.write('data: '+cmd+'\n\n')
   return end(200,String(tabs.size))
  },
  close(){mobile.stop();stats.close()}
 }
}
