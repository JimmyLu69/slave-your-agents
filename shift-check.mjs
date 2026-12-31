import assert from 'node:assert/strict'
import {execFileSync,spawn} from 'node:child_process'
import {once} from 'node:events'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createServer} from 'node:net'
import {mkdir,mkdtemp,realpath,writeFile,readFile,rm} from 'node:fs/promises'
import {setTimeout as wait} from 'node:timers/promises'
import {createHash} from 'node:crypto'
import {operations} from './operations.mjs'
import {conflicts,addresses,money,approvalLine} from './social.js'
const root=await realpath(await mkdtemp(join(tmpdir(),'office-shift-')))
const dir=join(root,'Review studio')
let child,browser,base,key
async function api(path,data={},status=200){
 const resp=await fetch(base+'/desk/'+path,{method:'POST',headers:{Origin:base,'Content-Type':'text/plain'},body:JSON.stringify(data)})
 const result=await resp.json()
 assert.equal(resp.status,status,JSON.stringify(result).slice(0,160))
 return result
}
const command=(action,data={},code)=>api('shift',{key,action,confirm:true,...data},code)
async function until(test){
 for(let i=0;i<180;i++){
  const row=await test()
  if(row)return row
  await wait(85)
 }
 throw Error('Timed out '+test)
}
const job=id=>until(async()=> (await command('status')).groups.find(j=>j.id===id&&!j.running))
const run=async text=>(await api('command',{project:key,provider:'Codex',action:'run',text})).id
const pick=(id,done=true)=>until(async()=> (await api('snapshot')).tasks.find(t=>t.id===id&&(!done||t.status==='已完成')))
const who=['Codex','DeepSeek']
async function fallback(){
 const id=await run('shift-limit:complete the form. token=secret_example')
 const entry={id,round:1,provider:'DeepSeek'}
 await command('arm',entry)
 await command('arm',entry,409)
 const next=await until(async()=> (await command('status')).groups.find(j=>j.source===id&&!j.running))
 assert.equal(next.status,'已完成',JSON.stringify(next).slice(0,420))
 assert.equal(next.members[0].provider,'DeepSeek')
 assert(next.members[0].summary.includes('complete the form'))
 assert(!next.members[0].summary.includes('secret_example'))
 const state=(await api('snapshot')).tasks.find(t=>t.id===id)
 assert.equal(state.steer,false)
 assert.equal((await command('status')).backups.length,0)
 const waiting=await run('long')
 await command('arm',{...entry,id:waiting})
 await command('unarm',{...entry,id:waiting,round:2},409)
 await command('unarm',{...entry,id:waiting})
 console.log('PASS 11 opted-in transfer via the session manager, retired owner, redaction and revocation')
}
try{
 await mkdir(dir)
 const git=(...args)=>execFileSync('git',args,{cwd:dir,windowsHide:true,encoding:'utf8'}).trim()
 // Keep Git's Windows filesystem probes out of the disposable repository.
 for(const path of ['objects','refs/heads','refs/tags'])await mkdir(join(dir,'.git',path),{recursive:true})
 await writeFile(join(dir,'.git','HEAD'),'ref: refs/heads/main\n')
 await writeFile(join(dir,'.git','config'),'[core]\nrepositoryformatversion = 0\nsymlinks = false\nautocrlf = false\n')
 await writeFile(join(dir,'test.txt'),'baseline')
 git('add','test.txt');git('-c','commit.gpgSign=false','-c','user.name=Office Test','-c','user.email=test@example.invalid','commit','-qm','test')
 const socket=createServer().listen(0,'127.0.0.1')
 await once(socket,'listening')
 const port=socket.address().port
 await new Promise(ok=>socket.close(ok))
 base='http://127.0.0.1:'+port
 child=spawn(process.execPath,['fixture.mjs','--project='+dir],{env:{...process.env,SYA_TEST_SHIFT:'1',SYA_PORT:String(port),SYA_TEST_DISPATCH_HOME:root,SYA_ACTIVITY:'off',SYA_PREVIEWS:'on'},windowsHide:true,stdio:['ignore','pipe','inherit']})
 await once(child.stdout,'data')
 key=(await api('snapshot')).projects[0].key
 if(process.argv.includes('--browser')){
  const {chromium}=await import('playwright-core')
  browser=await chromium.launch({channel:'msedge'})
  const p=await browser.newPage({viewport:{width:1440,height:900}})
  await browserTest(p)
 }else{
  const local={key,cwd:dir},other={key:'12345678901234567890',cwd:root}
  const ledger=()=>operations({projects:[local,other],home:root,fixture:false,available:{}}).shift
  await ledger().action({action:'memory',key,confirm:true,version:0,enabled:true,rules:'test style',lessons:'',style:''})
  const reloaded=ledger()
  assert(reloaded.context(key,'task').includes('test style'))
  assert.equal(reloaded.context(other.key,'task'),'task')
  const a={id:'a',number:1,provider:'Codex',busy:true,project:local,changed:['a.js']}
  const b={...a,id:'b',provider:'Claude',number:2}
  assert.equal(conflicts([a,{...b,worktree:{id:'test'}}]).length,0)
  assert.equal(conflicts([a,{...b,project:other}]).length,0)
  assert.equal(conflicts([a,b]).length,1)
  assert.deepEqual(addresses([a,b],t=>t.id==='a'?'小李':'王工','小李 整理文档，2号 写测试').map(r=>r.candidates[0].id),['a','b'])
  assert.match(approvalLine({status:'等待确认',approvals:[{at:1000}]},181001),/3 分钟/)
  assert.match(money({total:1000000},3),/^≈/)
  assert.equal(money({total:100}),'费用未知')
  console.log('PASS 01/08/10/13/14 stored memory after reload, other project, names and IDs, file isolation, approval clock, pricing')
  await command('memory',{confirm:false},409)
  await command('memory',{version:0,rules:'use git',style:'clear',lessons:'test regression',enabled:true})
  const saved=await pick(await run('brief'))
  assert(saved.text.includes('use git')&&saved.text.includes('test regression'))
  await command('memory',{version:0,rules:'',style:'',lessons:''},409)
  await command('memory',{version:1,rules:'',style:'',lessons:'',enabled:false})
  assert(!(await pick(await run('brief'))).text.includes('use git'))
  console.log('PASS 14 project context, stale write and clearing')
  const bid=await job((await command('bid',{text:'shift-file:bid',providers:who})).id)
  assert.equal(bid.status,'待裁决',JSON.stringify(bid).slice(0,640))
  assert.equal(new Set(bid.members.map(m=>m.branch)).size,2)
  assert.equal(bid.base,git('rev-parse','HEAD'))
  assert.equal(git('status','--porcelain'),'')
  await command('choose',{id:bid.id,member:bid.members[1].id})
  await command('choose',{id:bid.id,member:bid.members[0].id},409)
  console.log('PASS 09 isolated bids, shared base, one winner')
  const id=await run('shift-file:review')
  await pick(id)
  const proof=createHash('sha256').update('shift-test.js\n@@ -1 +1 @@\n-return 1\n+return obj.x').digest('hex')
  await command('review',{providers:who,id,round:1,proof:'changed'},409)
  const check=await job((await command('review',{providers:who,id,round:1,proof})).id)
  assert.deepEqual(check.members.map(m=>m.verdict),['返工','通过'])
  assert.equal((await command('alerts')).length,1)
  await command('choose',{id:check.id,member:check.members[0].id})
  assert.equal((await command('alerts')).length,0)
  console.log('PASS 03/04/12 review evidence, disagreement, adjudication')
  await fallback()
  const plan={provider:'Codex',text:'shift-step:a\nshift-step:b\nshift-step:c',unit:'total',cap:45,until:Date.now()+35000}
  const night=await job((await command('night',plan)).id)
  assert.equal(night.used,50)
  assert.equal(night.members.filter(m=>m.done).length,2)
  const usd=await job((await command('night',{...plan,unit:'cost',cap:.01,provider:'DeepSeek'})).id)
  assert.equal(usd.used,.01);assert.equal(usd.members.filter(m=>m.id).length,1)
  const missing=await job((await command('night',{...plan,text:'no-price\nsecond'})).id)
  assert(missing.status.includes('用量'))
  const end=await job((await command('night',{...plan,text:'long',until:Date.now()+1000})).id)
  assert(end.status.includes('截止'))
  assert((await command('status')).events.some(e=>e.type==='开工'))
  console.log('PASS 07/13/15 event log, live tokens, night budget, unknown cost and deadline')
 }
}catch(e){console.error(e.message);throw e}finally{
 await browser?.close()
 if(child&&!child.exitCode&&child.exitCode!==0&&!child.signalCode){const closed=once(child,'exit');child.kill();await closed}
 await rm(root,{force:true,recursive:true,maxRetries:2}).catch(e=>console.warn(e.message))
}

async function browserTest(p){
 const errors=[],sends=[]
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack?.slice(0,280))})
 p.on('request',r=>{if(r.url().includes('/steer/'))sends.push([r.url(),r.postData()])})
 p.on('dialog',d=>d.accept())
 p.setDefaultTimeout(18000)
 const shot=async name=>{if(process.env.SYA_SHOTS)await p.screenshot({path:join(process.env.SYA_SHOTS,name+'.jpg'),quality:93})}
 await p.addInitScript(()=>{if(window!==window.top||location.protocol!=='http:')return;localStorage.officeTour='1';localStorage.officeLanguage='zh-CN';localStorage.officeQuality='0'})
 await p.route('**/room.js',async r=>{
  const res=await r.fetch()
  await r.fulfill({response:res,body:(await res.text()).replace('taskBoard=taskPanel(data=>{',[
   'window.qa={get board(){return taskBoard},get studio(){return company.studio},get meeting(){return meeting},',
   'get arrival(){return drink.reporter},get queue(){return drink.reportQueue},',
   'get charges(){return company.charges()},reopen:(id)=>quickEmployee.open(id),',
   'attention:()=>currentSeats().some(s=>s.actor.userData.bossNear), visitWorker,',
   "fire(){incident(null,'枪声',5);highlight('枪声')},",
   'get argument(){return exchange.current?.dispute&&exchange.current.b},get pair(){return exchange.current},',
   'framePair(){const {visitor:v,host:h}=exchange.current;cam.position.set((v.at.x+h.at.x)/2+2.61,1.58,(v.at.z+h.at.z)/2+2.08);yaw=.898;pitch=-.09}}',
   'taskBoard=taskPanel(data=>{'].join('\n'))})
 })
 await p.goto(base)
 await p.waitForFunction(()=>window.qa?.board?.connected()&&qa.board.projects().length>0,null,{timeout:75000})
 const getButton=(value,area='#coBody')=>p.locator(area).getByRole('button',{name:value,exact:true}).first()
 const click=(value,area)=>getButton(value,area).click()
 const tab=label=>p.locator('#company button[data-shift="'+label+'"]').click()
 const enter=async()=>{await p.keyboard.press('F6');await p.waitForSelector('#company[open] .shiftTabs')}
 const close=async()=>{await p.click('#coExit');await p.waitForSelector('#company',{state:'hidden'})}
 try{
  const one=await run('shift-file:hold 1'),two=await run('shift-file:hold 2')
  await p.waitForFunction(id=>qa.studio.clash(id),one)
  await enter()
  await p.waitForSelector('.shiftResults article')
  assert((await p.innerText('.shiftResults')).includes('shift-test.js'))
  console.log('PASS 10 active same-file warning')
  const choice=p.locator('.shiftResults select').first()
  await choice.selectOption({label:'直脾气'})
  await tab('voice')
  await p.fill('#shiftSpeech','Codex 改前端，Codex 改后端')
  await click('识别收件人')
  assert(!await p.inputValue('#shiftTo0'))
  await click('核对并发送')
  assert.equal(sends.length,0)
  await p.selectOption('#shiftTo0',one)
  await p.selectOption('#shiftTo1',two)
  await shot('voice')
  await click('核对并发送')
  await p.waitForFunction(()=>document.querySelector('#coStatus').textContent.includes('已提交'))
  assert.equal(sends.length,2)
  assert.equal(sends.find(([url])=>url.includes(one))[1],'改前端')
  assert.equal(sends.find(([url])=>url.includes(two))[1],'改后端')
  await tab('live')
  await p.waitForSelector('.shiftResults select')
  assert.equal(await choice.inputValue(),'直脾气')
  console.log('PASS 02 / 08 personality retained, ambiguous recipients blocked, two exact steers')
  await tab('backup')
  await p.selectOption('#shiftOriginal',one)
  assert.equal(await p.inputValue('#shiftFallback'),'DeepSeek')
  await click('授权一次接力')
  await click('撤销授权')
  await getButton('撤销授权').waitFor({state:'hidden'})
  console.log('PASS 11 grant and revoke a fallback tool through the office')
  await tab('memory')
  await p.fill('#shiftMemory0','使用简体中文')
  await p.check('#shiftRemember')
  await click('保存记忆')
  await p.waitForFunction(()=>document.querySelector('#coStatus').textContent==='已保存')
  await p.uncheck('#shiftRemember')
  await click('保存记忆')
  await tab('bid');await p.fill('#shiftBid','shift-file:bid')
  await click('开始竞标')
  await getButton('选用这个分支').waitFor({timeout:42000})
  await shot('bid')
  await click('选用这个分支')
  await p.locator('.shiftResults').getByText('已选定',{exact:true}).first().waitFor()
  await close()
  const approval=await run('approval-check')
  await p.waitForFunction(id=>qa.board.get(id)?.approvals?.length&&[qa.arrival,...qa.queue].includes(id),approval)
  await p.evaluate(id=>qa.reopen(id),approval)
  await p.waitForSelector('.talkProof:visible')
  assert((await p.innerText('.talkProof')).includes('等你批'))
  await shot('approval')
  await click('查看这条审批','#employeeMenu')
  await p.waitForSelector('dialog[open] button')
  await p.keyboard.press('Escape')
  await api('command',{id:approval,ref:1,action:'stop'})
  console.log('PASS 01 / 06 evidence, direct approval and visitor queue')
  const author=await run('shift-file:review')
  await p.waitForFunction(id=>qa.board.get(id)?.patch&&qa.board.get(id)?.status==='已完成',author)
  await enter();await tab('review')
  await p.selectOption('#shiftReview',author)
  await click('召集审查')
  await getButton('采纳意见').waitFor()
  await p.waitForFunction(()=>qa.board.all().some(t=>qa.studio.report(t.id)?.caseId))
  await shot('review')
  await close()
  await p.waitForFunction(()=>qa.argument,null,{timeout:30000})
  await p.waitForFunction(()=>qa.pair?.time>.3,null,{timeout:65000})
  await p.evaluate(()=>qa.framePair())
  await p.waitForSelector('#exchange:not([hidden])')
  await shot('dispute')
  await enter();await tab('review')
  await click('进入会议室')
  await p.waitForFunction(()=>qa.meeting?.docket?.evidence?.includes('shift-test.js'))
  await p.waitForTimeout(800);await shot('conference')
  await enter()
  await click('采纳意见')
  await getButton('反馈给原作者').waitFor()
  await close();await p.keyboard.press('g')
  console.log('PASS 03 / 04 / 09 / 12 / 14 bid winner, complaint, review screen, decision and memory')
  await enter();await tab('replay')
  await click('开启精彩片段')
  await close()
  await p.evaluate(id=>qa.visitWorker(id),one)
  await p.waitForTimeout(1400)
  await p.evaluate(()=>qa.fire())
  await p.waitForFunction(()=>qa.attention())
  await p.waitForTimeout(2550)
  await enter();await tab('replay')
  await p.waitForSelector('canvas.shiftCanvas')
  const download=p.waitForEvent('download')
  await click('导出集锦')
  const video=await download
  assert.equal(await video.failure(),null)
  const player=await browser.newPage()
  const bytes=await readFile(await video.path())
  assert(bytes.length>1024,'Invalid video file: '+bytes.length+' bytes')
  assert.deepEqual(await player.evaluate(bytes=>new Promise(resolve=>{
   const v=document.createElement('video')
   v.onloadeddata=()=>resolve([v.videoWidth,v.videoHeight])
   v.onerror=()=>resolve([v.error?.message,bytes.length])
   v.src=URL.createObjectURL(new Blob([bytes],{type:'video/webm'}))
   v.load()
  }),new Uint8Array(bytes)),[960,540])
  await player.close()
  if(process.env.SYA_SHOTS)await video.saveAs(join(process.env.SYA_SHOTS,video.suggestedFilename()))
  await click('停止捕捉')
  console.log('PASS 05 / 07 nearby reaction, actual rolling capture and video export')
  await tab('night')
  await p.fill('#shiftTasks','shift-step:first\nshift-step:second')
  await p.fill('#shiftCap','50')
  await shot('night')
  await click('启动夜班')
  await p.waitForSelector('.shiftResults article')
  await p.goto('about:blank')
  const night=await until(async()=> (await command('status')).groups.find(j=>j.kind==='夜班'&&!j.running))
  assert.equal(night.used,50)
  await p.goto(base)
  await p.waitForFunction(()=>window.qa?.board?.connected()&&qa.board.all().some(t=>t.usage?.total===25),null,{timeout:75000})
  await enter();await click('查看交班摘要')
  await p.locator('.shiftResults').getByText(/50 \/ 50/).waitFor()
  assert(await p.evaluate(()=>qa.charges.total>=50))
  await getButton('查看会话').waitFor()
  await p.locator('.shiftResults article').first().scrollIntoViewIfNeeded()
  await shot('morning')
  console.log('PASS 13 / 15 usage aggregation and night shift with the office page closed')
  assert.deepEqual(errors,[])
 }catch(e){
  console.log(await p.evaluate(()=>[document.querySelector('dialog[open]')?.innerText.slice(-350),qa.pair?.age,qa.pair?.time,qa.arrival,[qa.pair?.visitor,qa.pair?.host].map(m=>m&&[m.phase,m.activity,m.at,m.goal,m.path?.length,m.visiting])]))
  await shot('failed');throw e
 }
}
