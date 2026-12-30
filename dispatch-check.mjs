// Isolated Git repository and worker subprocesses. No existing CLI, account,
// local project or desktop session is used by this test.
import assert from 'node:assert/strict'
import {execFileSync,spawn} from 'node:child_process'
import {once} from 'node:events'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createServer} from 'node:net'
import {mkdir,mkdtemp,realpath,writeFile,readFile,rm} from 'node:fs/promises'
import {setTimeout as wait} from 'node:timers/promises'
import {chromium} from 'playwright-core'
import {identity} from './company.js'
import {office} from './sessions.mjs'
import {dispatchDesk} from './dispatch-desk.mjs'
const root=await realpath(await mkdtemp(join(tmpdir(),'office-dispatch-')))
const dir=join(root,'App A'),other=join(root,'No repository')
let service,browser,base,p,first,second
const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8',windowsHide:true}).trim()
const start=async()=>{
 const socket=createServer().listen(0,'127.0.0.1')
 await once(socket,'listening')
 const port=socket.address().port
 await new Promise(done=>socket.close(done))
 base='http://127.0.0.1:'+port
 service=spawn(process.execPath,['fixture.mjs','--project='+dir,'--project='+other],{
  env:{...process.env,SYA_PORT:String(port),SYA_TEST_DISPATCH_HOME:root,SYA_REVIEW_FIXTURE:'1',SYA_PREVIEWS:'on',SYA_ACTIVITY:'off'},
  windowsHide:true,stdio:['ignore','pipe','inherit']})
 await once(service.stdout,'data')
 const view=await api('snapshot')
 ;[first,second]=view.projects.map(p=>p.key)
}
const stop=async()=>{
 if(!service||service.exitCode!==null||service.signalCode)return
 const done=once(service,'exit');service.kill();await done
}
async function api(path,data={},expected=200){
 const response=await fetch(base+'/'+(path.startsWith('workflow/')?'':'desk/')+path,{method:'POST',headers:{Origin:base,'Content-Type':'text/plain'},body:JSON.stringify(data)})
 const raw=await response.text()
 assert.equal(response.status,expected,raw.slice(0,260))
 return expected===200?JSON.parse(raw):raw
}
const desk=(key=first)=>api('projects',{key,view:'dispatch'})
const act=(action,data,code)=>api('dispatch',{key:first,action,...data},code)
const run=async(text,project=first)=>(await api('command',{project,provider:'Codex',action:'run',text})).id
const until=async(test,key=first)=>{
 for(let i=0;i<200;i++){
  const s=await desk(key)
  if(test(s))return s
  await wait(45)
 }
 throw Error('Timed out '+test)
}
const screen=async name=>{
 if(process.env.SYA_TEST_SHOTS)await p.screenshot({path:join(process.env.SYA_TEST_SHOTS,'dispatch-'+name+'.jpg'),quality:92})
}
// Non-steerable tools queue complete new turns. Keep their order even when
// the preceding turn completes during a global pause.
async function queueTest(){
 const key='a'.repeat(20),projects=[{key,cwd:other,name:'Studio'}]
 // Abruptly exit a separate service with two queued instructions. Replace
 // transport in the child before giving it any synthetic credentials.
 execFileSync(process.execPath,['--input-type=module','-',root,other],{windowsHide:true,input:`
  import {dispatchDesk} from './dispatch-desk.mjs'
  import {office} from './sessions.mjs'
  const key='a'.repeat(20),projects=[{key,cwd:process.argv[3],name:'Studio'}]
  const gate=dispatchDesk({home:process.argv[2],projects})
  await gate.configure({key,isolate:false,save:true,revision:gate.view(key).revision})
  globalThis.fetch=()=>new Promise(()=>{})
  process.env.DEEPSEEK_API_KEY='fixture'
  const service=office(projects,{DeepSeek:true},()=>{},{dispatchDesk:gate})
  const id=await service.launch(key,'DeepSeek','first')
  await service.control(id,'steer','second',1)
  await service.control(id,'steer','third',1)
  process.exit(0)
 `})
 // A power loss while a service is validating a checkout must not hide
 // the draft forever or replay it without a second explicit decision.
 execFileSync(process.execPath,['--input-type=module','-',root,other],{windowsHide:true,input:`
  import {dispatchDesk} from './dispatch-desk.mjs'
  const key='a'.repeat(20),projects=[{key,cwd:process.argv[3],name:'Studio'}]
  const gate=dispatchDesk({home:process.argv[2],projects})
  const [row]=gate.view(key,true).rows
  await gate.recover({key,id:row.id,stamp:row.stamp,action:'recover',confirm:true},()=>process.exit(0))
  process.exit(1)
 `})
 const gate=dispatchDesk({home:root,projects})
 const service=office(projects,{DeepSeek:true},()=>{},{dispatchDesk:gate})
 const prior=globalThis.fetch,saved=process.env.DEEPSEEK_API_KEY,commands=[]
 process.env.DEEPSEEK_API_KEY='fixture'
 globalThis.fetch=async(_,opts)=>{
  commands.push(JSON.parse(opts.body).messages.at(-1).content)
  await wait(100)
  return Response.json({choices:[{message:{content:'ack'}}]})
 }
 try{
  const [row]=gate.view(key,true).rows
  assert.deepEqual(row.queue,['first','second','third'])
  assert.equal(service.snapshot().tasks.length,0)
  assert(!JSON.stringify(row).includes('fixture'))
  const {id}=await gate.recover({key,id:row.id,stamp:row.stamp,action:'recover',confirm:true},
   r=>service.launch(key,r.provider,r.queue[0],{queue:r.queue.slice(1)}))
  gate.toggle(true,gate.stamp)
  await wait(300)
  assert.deepEqual(commands,['first'])
  assert.equal(service.get(id).queued,2)
  gate.toggle(false,gate.stamp)
  service.drain()
  for(let i=0;i<50&&service.get(id).busy;i++)await wait(40)
  assert.deepEqual(commands,['first','second','third'])
  assert.equal(service.get(id).round,3)
  console.log('PASS 03/04 cross-process queue recovery after a second interrupted restart and pause preserve FIFO order and execute each instruction once')
 }finally{
  service.dispose();globalThis.fetch=prior
  if(saved===undefined)delete process.env.DEEPSEEK_API_KEY
  else process.env.DEEPSEEK_API_KEY=saved
 }
}
const errors=[]
let cancelNext=false,lastPrompt='',dispatchRequests=0
async function cancelAction(id,expected){
 const before=dispatchRequests
 cancelNext=true;lastPrompt=''
 await p.click(id)
 await p.waitForSelector('#prCenter:not([aria-busy])')
 assert.match(lastPrompt,expected)
 assert.equal(dispatchRequests,before)
}
async function panel(){
 p=await browser.newPage({viewport:{width:1340,height:860}})
 p.setDefaultTimeout(18000)
 p.on('pageerror',e=>errors.push(e.message))
 p.on('request',r=>{if(r.url().endsWith('/desk/dispatch'))dispatchRequests++})
 p.on('dialog',d=>{
  lastPrompt=d.message()
  if(cancelNext){cancelNext=false;return d.dismiss()}
  return d.accept()
 })
 await p.goto(base+'/manage')
 await p.click('#openProjects')
 await p.waitForSelector('.prBoard')
 assert.equal(await p.locator('#dispatchToggle').count(),0)
 assert.match(await p.innerText('#dispatchOpen'),/本项目派单设置/)
 await p.click('#dispatchOpen')
 await p.waitForSelector('#dispatchApply')
 assert.equal(await p.locator('#dispatchToggle').count(),0)
}
try{
 await mkdir(dir);await mkdir(other)
 // Keep this repository entirely local and avoid Git's Windows symlink probe.
 for(const child of ['objects','refs/heads','refs/tags'])await mkdir(join(dir,'.git',child),{recursive:true})
 await writeFile(join(dir,'.git','HEAD'),'ref: refs/heads/main\n')
 await writeFile(join(dir,'.git','config'),'[core]\nrepositoryformatversion = 0\nsymlinks = false\nautocrlf = false\n')
 const file='fixture-review.js',startText='// archived\nlet old = 1\n'
 await writeFile(join(dir,file),startText)
 git('add','--',file)
 git('-c','user.name=Office Test','-c','user.email=office@example.invalid','-c','commit.gpgSign=false','commit','-qm','base')
 await writeFile(join(dir,file),'Uncommitted owner changes\n')
 await start()
 assert.equal((await desk()).dispatch.save,false)
 const n=(await desk(second)).dispatch
 await act('configure',{key:second,revision:n.revision,save:false,isolate:true},409)
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 await panel()
 await p.check('#dispatchIsolate')
 await p.check('#dispatchSave')
 await p.click('#dispatchApply')
 await p.waitForSelector('#prCenter output:not(:empty)')
 const cfg=(await desk()).dispatch
 assert(cfg.isolate&&cfg.save,await p.innerText('#prCenter output'))
 await act('configure',{save:false,isolate:false,revision:'stale'},409)
 // A legacy office branch conflicts with Git's office/* namespace. Fail
 // closed without rewriting the branch or falling back to the main checkout.
 git('branch','office')
 await api('command',{action:'run',project:first,provider:'Codex',text:'code-review-check'},409)
 assert.equal(git('rev-parse','office'),git('rev-parse','HEAD'))
 assert.equal(await readFile(join(dir,file),'utf8'),'Uncommitted owner changes\n')
 git('branch','-m','office','fixture-legacy')
 const [one,two]=await Promise.all([run('code-review-check'),run('code-review-check')])
 const s=await until(s=>s.reports.length===2)
 assert(s.reports.every(r=>r.status==='已完成'),JSON.stringify(s.tasks.map(t=>[t.status,t.text,t.title])))
 assert.equal(s.dispatch.trees.length,2)
 const tree=id=>s.dispatch.trees.find(t=>t.id===id)
 assert.notEqual(tree(one).branch,tree(two).branch)
 assert.equal(git('worktree','list','--porcelain').match(/worktree /g)?.length,3)
 assert.equal(await readFile(join(dir,file),'utf8'),'Uncommitted owner changes\n')
 const content=id=>readFile(join(tree(id).path,file),'utf8')
 assert.equal(await content(one),startText.replace('1','2'))
 const report=await api('project',{key:first,ref:one+'/1',action:'read'})
 assert(report.files[0].canUndo)
 const switchBranch=(t,...args)=>git('-C',t.path,'switch','--quiet',...args)
 switchBranch(tree(one),'-c','user-edits')
 await api('command',{action:'steer',id:one,ref:1,text:'must not run'},409)
 await api('project',{key:first,ref:one+'/1',action:'undo',file:report.files[0].key},409)
 assert.equal(await content(one),startText.replace('1','2'))
 switchBranch(tree(one),tree(one).branch)
 await api('project',{key:first,ref:one+'/1',action:'undo',file:report.files[0].key})
 assert.equal(await content(one),startText)
 assert.equal(await content(two),startText.replace('1','2'))
 assert.equal(await readFile(join(dir,file),'utf8'),'Uncommitted owner changes\n')
 await api('command',{action:'steer',id:one,ref:1,text:'preview'})
 const r=(await until(s=>s.reports.some(r=>r.ref===one+'/2'))).reports.find(r=>r.ref===one+'/2')
 const image=(await api('project',{key:first,action:'read',ref:r.ref})).image
 assert(image.url.includes('/'+one+'/')&&!image.shared)
 assert.equal((await fetch(base+image.url)).status,200)
 console.log('PASS 01 concurrent Git worktrees, isolation, separate delivery preview, isolated rollback, non-repository refusal')
 const text='code-review-check',key=first
 const members=await api('project',{action:'preview',key,text})
 assert.deepEqual(members.map(m=>m.role),['执行','复核'])
 const job=await api('project',{action:'recruit',key,members,text})
 await act('configure',{isolate:false,save:true,revision:cfg.revision},409)
 const team=await until(s=>s.jobs.some(j=>j.id===job.id&&!j.running))
 const reports=team.reports.filter(r=>r.job===job.id)
 assert.equal(reports.length,2)
 assert(reports.every(r=>r.status==='已完成'&&r.worktree.path===reports[0].worktree.path))
 assert.equal(await readFile(join(reports[0].worktree.path,file),'utf8'),startText.replace('1','2'))
 assert(!team.tasks.some(t=>t.tempJob===job.id))
 assert.equal(await readFile(join(dir,file),'utf8'),'Uncommitted owner changes\n')
 console.log('PASS 01 legacy branch name conflict, switched branch refusal, auto team review in original worktree, temporary seat release')
 const approval=await run('approval-check')
 const busy=await run('long',second)
 const guard=(await until(s=>s.tasks.some(t=>t.id===approval&&t.approvals?.length))).tasks.find(t=>t.id===approval)
 await api('project',{key:first,action:'depend',target:two,round:1,needs:[{id:approval,round:1}],accept:false,text:'follow-up'})
 const {stamp}=cfg
 await p.click('#prCenter [data-view="12"]')
 await p.waitForSelector('#dispatchToggle')
 assert.equal(await p.locator('#dispatchApply,#prScope').count(),0)
 assert.equal(await p.innerText('#dispatchToggle'),'暂停所有项目派单')
 await cancelAction('#dispatchToggle',/暂停所有项目.*正在执行的任务与审批不受影响/)
 assert.equal((await desk()).dispatch.paused,false)
 await p.click('#dispatchToggle')
 await p.waitForSelector('#dispatchStop')

 const paused=(await desk()).dispatch
 assert(paused.paused)
 await act('resume',{stamp},409)
 await api('command',{action:'run',project:second,provider:'Codex',text:'not sent'},409)
 await api('command',{action:'steer',id:busy,ref:1,text:'not sent'},409)
 await api('command',{action:'decision',id:approval,ref:1,text:JSON.stringify({key:guard.approvals[0].key,action:'allow'})})
 await until(s=>s.tasks.find(t=>t.id===approval)?.status==='已完成')
 await wait(300)
 assert.equal((await desk()).dependencies[0].state,'waiting')
 const current=(await desk()).dispatch
 assert.equal(current.targets.length,1)
 await act('interrupt',{stamp:current.stamp,targets:[{id:busy,ref:99,manual:false}]},409)
 assert((await desk(second)).tasks[0].busy)
 await screen('pause')
 await p.getByRole('button',{name:'刷新',exact:true}).click()
 await cancelAction('#dispatchStop',/中断以下任务/)
 assert((await desk(second)).tasks[0].busy)
 await p.click('#dispatchStop')
 await until(s=>s.tasks.some(t=>t.id===busy&&t.status==='已停止'),second)
 await cancelAction('#dispatchToggle',/恢复所有项目/)
 assert.equal((await desk()).dispatch.paused,true)
 console.log('PASS project isolation, cancel pause, cancel interruption and cancel resume without sending a request')
 await p.click('#dispatchToggle')
 await until(s=>s.dependencies[0]?.state==='done')
 assert.equal((await desk()).tasks.find(t=>t.id===two).ref,2)
 console.log('PASS 04 pause across projects, blocked continuation, deferred automatic handoff, explicit round-safe interruption and resume')
 // A pause must not fail a chain or let a completed first step start its reviewer.
 const seats=(await desk()).tasks
 const refs=[one,two].map(id=>{
  const t=seats.find(t=>t.id===id)
  return identity({...t,round:t.ref,project:{key:first}})
 })
 await api('workflow/start',{mode:'chain',refs,goal:'OFFLINE_PIPELINE_PAUSE'})
 await until(s=>s.tasks.some(t=>t.id===one&&t.busy))
 await act('pause',{stamp:(await desk()).dispatch.stamp})
 await until(s=>s.reports.some(r=>r.ref===one+'/3'))
 await wait(500)
 assert.equal((await desk()).tasks.find(t=>t.id===two).ref,2)
 await act('resume',{stamp:(await desk()).dispatch.stamp})
 await until(s=>s.tasks.some(t=>t.id===two&&t.ref===3&&t.busy))
 await api('command',{id:two,ref:3,action:'stop'})
 await until(s=>s.tasks.some(t=>t.id===two&&t.status==='已停止'))
 await wait(400)
 console.log('PASS 04 paused workflow holds a successful delivery, then checks the reviewer round again')
 const interrupted=await run('long')
 const interruptedTree=(await until(s=>s.tasks.some(t=>t.id===interrupted&&t.busy))).dispatch.trees.find(t=>t.id===interrupted)
 await api('project',{key:first,action:'depend',target:one,round:3,needs:[{id:interrupted,round:1}],accept:true,text:'after review'})
 await p.close()
 await stop()
 await start()
 const recovered=await desk()
 assert(!recovered.tasks.length)
 assert.equal(recovered.dispatch.rows.length,2)
 const row=recovered.dispatch.rows.find(r=>r.kind==='session')
 const draft=recovered.dispatch.rows.find(r=>r.kind==='dependency')
 assert.deepEqual(row.queue,['long'])
 assert.equal(draft.queue[0],'after review')
 const args={id:row.id,stamp:row.stamp,confirm:true}
 await act('recover',{...args,confirm:false},409)
 await act('recover',{...args,key:second},409)
 await act('recover',{...args,stamp:'old'},409)
 switchBranch(interruptedTree,'-c','unrelated')
 await act('recover',args,409)
 assert((await desk()).dispatch.rows.some(r=>r.id===row.id))
 switchBranch(interruptedTree,interruptedTree.branch)
 assert.equal((await desk()).tasks.length,0)
 await panel()
 await screen('recovery')
 await p.getByRole('button',{name:'确认恢复',exact:true}).click()
 const restored=await until(s=>s.tasks.length===1)
 assert.notEqual(restored.tasks[0].id,interrupted)
 assert.equal(restored.dispatch.trees[0].path,interruptedTree.path)
 await act('recover',args,409)
 await api('command',{id:restored.tasks[0].id,ref:1,action:'stop'})
 await until(s=>s.tasks[0]?.status==='已停止')
 await act('discard',{id:draft.id,stamp:draft.stamp,confirm:true})
 await stop();await start()
 const clean=await desk()
 assert.deepEqual(clean.dispatch.rows,[])
 assert(clean.dispatch.saved.some(t=>t.path===interruptedTree.path))
 await stop()
 await queueTest()
 console.log('PASS 03 service restart, opt-in unsent dependency draft, explicit recovery in original tree, no stale approval or duplicate restart')
 assert.deepEqual(errors,[])
}finally{
 await browser?.close()
 await stop()
 await rm(root,{recursive:true,force:true,maxRetries:3,retryDelay:125})
}
