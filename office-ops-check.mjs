// These checks use disposable fixtures and never attach to an existing session.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright-core'
import {verdict,activity,queuedSend,patrolOrder,dispatchLedger,recommend} from './work-rules.js'
import {conflicts} from './social.js'
import {deskFocus,poseInterval} from './performance.js'
import {dependencies} from './dependencies.mjs'

const pending={id:'a',project:{key:'p',cwd:'D:/Root'},busy:true,number:1,mode:'queue',status:'工作中'}
assert.equal(queuedSend(pending),true)
assert.equal(activity({...pending,queued:2}),'工作中 · 排队 2')
assert.equal(activity({...pending,busy:false,status:'待命'}),'等待输入')
assert.equal(verdict({passed:2,failed:1}).key,'fail')
const log=dispatchLedger()
log.sent('a',pending,'fix',3)
const second={...pending,messages:[{at:5,role:'user',text:'fix'}]}
log.sent('a',second,'fix',6)
assert.equal(log.read(second)[0].label,'已入队 · 等待接收')
assert.equal(log.read(second)[1].label,'会话已收到')
assert.deepEqual(patrolOrder(['work','review','idle','issue','wait'].map(id=>({id})),t=>t.id),['wait','issue','review','work'])
const peer={...pending,id:'b',changed:['src/../test.js']}
assert.deepEqual(conflicts([{...pending,editing:['d:\\Root\\Test.js']},peer]),[{file:'test.js',ids:['a','b']}])
assert.deepEqual(conflicts([{...pending,changed:['test.js']},{...peer,worktree:{id:'other'}}]),[])
assert.equal(recommend('fix', [pending,peer],[{id:'b',history:[{status:'已完成',skill:'修复排障'}]}]).t,peer)
const sticky=deskFocus(),desk={},person={employee:{live:'p'}},monitor={desk,screenId:'p'}
assert.equal(sticky(0,person,desk,'p'),person)
assert.equal(sticky(90,monitor,desk,'p'),person)
assert.equal(sticky(146,monitor,desk,'p'),monitor)
assert.equal(sticky(150,person,desk,'z'),person)
assert.equal(poseInterval(4,0,60,false),0)
assert(poseInterval(16,1,60,false)>poseInterval(16,1,10,false))
assert.equal(poseInterval(24,2,60,true),0)
const mock=new Map(['a','b','c'].map((id,i)=>[id,{...pending,id,round:2,number:i+1,busy:!i}]))
const sequence=dependencies({get:id=>mock.get(id),report:()=>null,over:()=>false,send:()=>assert.fail()})
assert.throws(()=>sequence.sequence({key:'p',source:{id:'a',round:2},reviewer:{id:'b',round:2,text:'read'},tester:{id:'c',round:1,text:'test'},accept:false}))
assert.equal(sequence.list('p').length,0)
console.log('PASS 04/05/06/07/13/18/19/21 queue, receipt isolation, ranking, rollback, target, conflict, experience and LOD')
const root=await mkdtemp(join(tmpdir(),'office-ops-'))
const dirs=['Harbor','Maple'].map(n=>join(root,n))
for(const dir of dirs)await mkdir(dir)
await mkdir(join(dirs[0],'play'))
await writeFile(join(dirs[0],'play/index.html'),'<p>Test build</p>')
const socket=createServer().listen(0,'127.0.0.1')
await once(socket,'listening')
const port=socket.address().port
socket.close()
const base='http://127.0.0.1:'+port
const server=spawn(process.execPath,['fixture.mjs',...dirs.map(d=>'--project='+d)],{windowsHide:true,env:{...process.env,SYA_PORT:String(port),SYA_ACTIVITY:'off',SYA_PREVIEWS:'on'},stdio:['ignore','pipe','inherit']})
async function api(path,data={}){
 const response=await fetch(base+'/desk/'+path,{method:'POST',headers:{Origin:base,'Content-Type':'text/plain'},body:JSON.stringify(data)})
 const value=await response.json()
 assert(response.ok,value.error)
 return value
}
let browser,p
try{
 await once(server.stdout,'data')
 const [{key:a},{key:b}]=(await api('snapshot')).projects
 const run=async(project,text)=>(await api('command',{action:'run',provider:'Codex',project,text})).id
 const since=Date.now()-500
 const upstream=await run(a,'approval-check'),reviewer=await run(a,'修复排障'),tester=await run(a,'测试界面')
 const failed=await run(b,'qa-failed')
 await run(b,'monitor-check')
 for(let i=0;i<50&&!(await api('projects',{key:b})).reports.some(t=>t.id===failed);i++)await new Promise(resolve=>setTimeout(resolve,100))
 await assert.rejects(api('project',{action:'accept',key:b,ref:failed+'/1',accepted:true}),/测试失败/)
 browser=await chromium.launch({headless:true,channel:process.env.SYA_BROWSER||'msedge'})
 p=await browser.newPage({viewport:{width:1366,height:768},locale:'zh-CN'})
 p.setDefaultTimeout(16000)
 const errors=[],requests=[]
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,320))})
 p.on('request',r=>{if(/\/(steer|continue|stop|decision)\//.test(r.url()))requests.push(r.url())})
 const shot=async name=>{if(process.env.SYA_TEST_SHOTS)await p.screenshot({path:join(process.env.SYA_TEST_SHOTS,'new-'+name+'.jpg'),quality:90})}
 let accept=false
 const dialogs=[]
 p.on('dialog',d=>{dialogs.push(d.message());return accept?d.accept():d.dismiss()})
 await p.addInitScript(()=>{if(self!==top)return;localStorage.officeTour='1';localStorage.officeQuality='0'})
 await p.route('**/room.js',async route=>{
  const res=await route.fetch()
  await route.fulfill({response:res,body:(await res.text()).replace('taskBoard=taskPanel(data=>{',`
   window.qa={get board(){return taskBoard}, menu(id,right){quickEmployee.open(id,right?{x:360,y:300}:undefined)},
    watch(id){toolsUI.watchDesk(id)},hit(id){return recallWorker(currentSeats().find(s=>s.id===id).m)},
    status(id){const actor=currentSeats().find(s=>s.id===id)?.actor;const pose=actor?.userData.deskPose;return {stage:pose?.stage,drive:pose?.drive}},
    get floor(){return building.floor()},overview(){company.show('overview','')}}
   taskBoard=taskPanel(data=>{`)})
 })
 await p.goto(base)
 await p.waitForFunction(()=>window.qa?.board.connected()&&qa.board.all().length===5,null,{timeout:90000})
 const project=async(key,tab,ref)=>p.evaluate(detail=>window.dispatchEvent(new CustomEvent('office-projects',{detail})),{key,tab,ref})
 const click=async id=>p.evaluate(id=>document.getElementById(id).click(),id)
 const close=()=>p.keyboard.press('Escape')
 const button=(container,name)=>p.locator(container).getByRole('button',{name,exact:true})
 await click('rounds')
 await p.waitForSelector('#fieldPatrol:visible')
 assert.equal(await p.textContent('#fieldHandle'),'审批')
 await p.waitForFunction(id=>qa.status(id).stage==='wait'&&qa.status(id).drive===0,upstream)
 await p.waitForTimeout(700)
 await shot('patrol-approval')
 await p.click('#fieldHandle')
 await p.waitForSelector('#opsDetail:visible')
 await close()
 await p.waitForSelector('#fieldPatrol:visible')
 await button('#fieldPatrol','退出').click()
 console.log('PASS 06/09/14 patrol prioritized approval, stopped typing, paused after checking the worker')
 await click('openOps')
 await p.locator('#opsList [data-kind="delivery"]').filter({hasText:'qa-failed'}).click()
 await p.waitForSelector('#opsDetail [data-verdict=fail]')
 await shot('review-inbox')
 await button('#opsDetail','验收通过').click()
 assert.match(dialogs.pop(),/测试失败/)
 assert(!(await api('projects',{key:b})).reports.find(t=>t.id===failed).accepted)
 await close()
 await project(b,3,failed+'/1')
 await button('.prReviewDecisions','接受').click()
 assert.match(dialogs.pop(),/测试失败/)
 await p.locator('#prCenter pre').filter({hasText:'test failed'}).first().evaluate(n=>window.getSelection().selectAllChildren(n))
 await p.click('#prQuote')
 assert.match(await p.inputValue('#prRevision'),/test failed/)
 await close()
 assert.equal(requests.length,0)
 console.log('PASS 01/08 same failed test in both views, server guard, quoting a real terminal selection')
 const menu=async right=>{
  await p.evaluate(([id,right])=>qa.menu(id,right),[tester,right])
  const actions=await p.locator('#employeeMenu .employeeActions button').allTextContents()
  await close()
  return actions
 }
 assert.deepEqual(await menu(false),await menu(true))
 await p.evaluate(id=>qa.menu(id,true),tester)
 await button('#employeeMenu','同项目新开会话').click()
 assert.equal(await p.evaluate(()=>qa.board.selected()),'')
 assert.equal(await p.inputValue('#workspace'),a)
 await p.click('#close')
 await click('playOnly')
 await p.evaluate(id=>qa.hit(id),tester)
 assert.equal(requests.length,0)
 accept=true;await click('playOnly')
 await p.evaluate(id=>qa.hit(id),upstream)
 assert.equal(requests.length,0)
 assert((await api('snapshot')).tasks.find(t=>t.id===upstream).approvals.length)
 console.log('PASS 02/03/10/22 matching menus, explicit new session, practice hit, blocked worker never auto-approved')
 await project(a,0)
 await button('#prCenter','＋ 新建待办').click()
 await p.fill('#prText','修复输入错误')
 await p.click('#prSuggest')
 assert.equal(await p.inputValue('#prOwner'),reviewer)
 await close()
 await project(a,10)
 await p.click('#prSequence')
 await p.selectOption('#prSource',upstream)
 assert.match(await p.innerText('#prSourceTask'),/第 1 轮.*approval-check/)
 await p.selectOption('#prReviewer',reviewer)
 await p.selectOption('#prTester',tester)
 await shot('sequence')
 await button('#prCenter','确认安排').click()
 await p.waitForFunction(()=>document.querySelectorAll('#prCenter .prStep').length===2)
 await close()
 const token=(await api('snapshot')).tasks.find(t=>t.id===upstream).approvals[0].key
 await api('command',{action:'decision',id:upstream,ref:1,text:JSON.stringify({key:token,action:'allow'})})
 await p.waitForFunction(id=>qa.board.get(id).delivery?.round===2,tester)
 assert((await api('projects',{key:a})).dependencies.every(t=>t.state==='done'))
 assert.match(await p.evaluate(id=>qa.board.get(id).delivery.request,tester),/上游交付/)
 console.log('PASS 07/19 project-specific recommendation and three-session chain with decision gate')
 await p.evaluate(id=>qa.watch(id),tester)
 await p.fill('#deskCommand input','desk-test')
 await p.click('#deskSend')
 await p.waitForFunction(id=>qa.board.get(id).delivery?.round===3,tester)
 assert.equal(await p.evaluate(id=>qa.board.get(id).round,reviewer),2)
 await p.waitForFunction(()=>document.querySelector('#deskCommand output').textContent.includes('已执行'))
 await shot('live-desk')
 await p.click('#deskDecision')
 assert.equal(await p.inputValue('#prReview'),tester+'/3')
 await close()
 console.log('PASS 11 direct message from desk, then correct review round')
 await project(a,6)
 await p.locator('#briefMembers [data-person="'+tester+'"] input').first().check()
 await p.click('#briefUpdate')
 await p.waitForFunction(id=>qa.board.get(id).delivery?.round===4,tester)
 assert.match(await p.evaluate(id=>qa.board.get(id).delivery.request,tester),/当前阻塞/)
 await close()
 await p.evaluate(since=>window.dispatchEvent(new CustomEvent('office-brief',{detail:{since,until:Date.now()}})),since)
 await p.locator('#officeTools .toolsRows button').filter({hasText:'desk-test'}).first().waitFor()
 await close()
 await p.evaluate(()=>qa.overview())
 await p.waitForSelector('#coLevels button')
 await shot('levels')
 await p.locator('#coLevels button').filter({hasText:'Maple'}).click()
 await p.waitForFunction(key=>qa.floor===key,b)
 console.log('PASS 15/17/20 meeting questions, recap since departure and direct project floor')
 assert.deepEqual(errors,[])
}catch(e){
 await p?.screenshot({path:'dist/ops-failed.jpg'})
 throw e
}finally{
 await browser?.close()
 if(server.exitCode===null){const done=once(server,'exit');server.kill();await done}
 await rm(root,{recursive:true,force:true,maxRetries:5})
}
