// End-to-end checks against the isolated office fixture, never the user's agents.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdir,mkdtemp,rm} from 'node:fs/promises'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright-core'
import {operations} from './operations.mjs'
import {awayReport,recordingFeed} from './away.mjs'

const history=[{at:99,status:'出错'},{at:98,status:'已完成',cost:.017},{at:97,status:'已停止',cost:0},{at:96,status:'已完成',cost:1}]
const ledgers=new Map([['secret',{people:{one:{history}}}]])
const {projects,...report}=awayReport(ledgers,[{status:'等待确认',project:{key:'secret'}}],96,99)
assert.deepEqual(report,{since:96,until:99,done:1,failed:1,stopped:1,known:2,unknown:1,cost:.017,limited:false,waiting:1})
assert.equal(projects.length,1);assert.equal(projects[0].cost,report.cost)
assert.equal(awayReport(ledgers,[],0,96).done,1)
assert.throws(()=>awayReport(ledgers,[],'bad'))
const project={key:'secret',name:'secret',cwd:'secret'}
const view=recordingFeed()
const task={id:'secret',name:'secret',provider:'secret',model:'secret',project,log:'secret',image:{url:'secret'},status:'secret',approvals:[{title:'secret'}]}
const masked=view({workspaces:[{project}],tasks:[task]})
assert(!JSON.stringify(masked).includes('secret'))
assert.equal(masked.tasks[0].status,'等待确认')
assert.equal(view({workspaces:[],tasks:[{...task,id:'other'},task]}).tasks[1].name,masked.tasks[0].name)
{
 const key='b'.repeat(20)
 const ops=operations({projects:[{key}],available:{},fixture:true})
 ops.init({snapshot:()=>({tasks:[]})},()=>{})
 const seat={id:'f',project:{key},provider:'Codex',number:1,usage:{cost:1},status:'已完成'}
 for(let turn=1;turn<=3;turn++){
  seat.round=turn;seat.startedAt=turn*10;seat.endedAt=seat.startedAt+1
  ops.begin(seat,'test')
  if(turn===1)seat.usage={cost:1.25}
  if(turn===3)ops.measured(seat,{cost:0})
  ops.finish(seat)
 }
 const recap=ops.away([],0)
 assert.equal(recap.done,3);assert.equal(recap.known,2);assert.equal(recap.unknown,1)
 assert.equal(recap.cost,.25)
}
console.log('PASS exact time boundaries, priced and unknown costs, anonymous IDs and explicit feed fields')

const root=await mkdtemp(join(tmpdir(),'office-focus-'))
const dirs=['SecretHarbor','SecretMaple'].map(name=>join(root,name))
for(const path of dirs)await mkdir(path)
const free=createServer().listen(0,'127.0.0.1')
await once(free,'listening')
const port=free.address().port
free.close()
const base='http://127.0.0.1:'+port
const server=spawn(process.execPath,['fixture.mjs',...dirs.map(p=>'--project='+p)],{
 env:{...process.env,SYA_PORT:port,SYA_ACTIVITY:'off',SYA_PREVIEWS:'off'},windowsHide:true,stdio:['ignore','pipe','inherit']
})
let browser
async function api(path,data={}){
 const response=await fetch(base+'/desk/'+path,{method:'POST',headers:{Origin:base,'Content-Type':'text/plain'},body:JSON.stringify(data)})
 const value=await response.json()
 assert(response.ok,value.error)
 return value
}
try{
 await once(server.stdout,'data')
 const [{key:a},{key:b}]=(await api('snapshot')).projects
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 const p=await browser.newPage({viewport:{width:1400,height:880}})
 const errors=[],requests=[]
 const snap=async name=>{
  if(process.env.SYA_TEST_SHOTS)await p.screenshot({path:join(process.env.SYA_TEST_SHOTS,'focus-'+name+'.jpg'),quality:90})
 }
 p.setDefaultTimeout(24000)
 p.on('pageerror',e=>{if(!errors.includes(e.message)){console.error(e);errors.push(e.message)}})
 p.on('request',r=>requests.push(new URL(r.url()).pathname))
 await p.addInitScript(()=>{
  if(self!==top||location.protocol!=='http:')return
  localStorage.officeTour='1';localStorage.officeQuality='0'
  if(localStorage.officeRecording!=='1')return
  window.canvasLeaks=[]
  const proto=CanvasRenderingContext2D.prototype
  for(const fn of ['fillText','strokeText']){
   const orig=proto[fn]
   proto[fn]=function(...args){
    if(/Secret|approval-check|error-check|node --test/.test(args[0]))window.canvasLeaks.push(args[0])
    return orig.apply(this,args)
   }
  }
 })
 await p.goto(base)
 await p.waitForSelector('#pendingEntry:enabled',{timeout:90000})
 await p.click('#pendingEntry')
 await p.waitForSelector('#ops[open] .opsEmpty')
 await p.keyboard.press('Escape')
 await p.setViewportSize({width:390,height:844})
 assert(await p.locator('#guide').evaluate(n=>n.getBoundingClientRect().right<=innerWidth+1&&n.scrollWidth<=innerWidth))
 await p.setViewportSize({width:1400,height:880})
 await p.goto(base+'/manage')
 await p.waitForSelector('#workspace')
 assert(!await p.isVisible('#awayDigest'))
 await p.goto('about:blank')
 const run=async(project,text)=>(await api('command',{action:'run',provider:'Codex',project,text})).id
 const first=await run(a,'SecretInstruction')
 await run(b,'error-check')
 await run(a,'approval-check')
 for(let i=0;i<80;i++){
  const {tasks}=await api('snapshot')
  if(['等待确认','出错','已完成'].every(status=>tasks.some(t=>t.status===status)))break
  await new Promise(r=>setTimeout(r,125))
 }
 await p.goto(base+'/manage')
 await p.waitForSelector('#awayDigest')
 const summary=await p.innerText('#awayDigest')
 for(const text of ['已完成 1','出错 1','待审批 1','费用未知 2'])assert.ok(summary.includes(text),summary)
 await p.click('#awayDigest summary')
 assert.equal(await p.locator('#awayDigest bdi').count(),2)
 assert.match(await p.innerText('#awayDigest details'),/SecretHarbor/)
 await snap('digest')
 await p.click('#digestNext')
 await p.waitForSelector('#filters [data-status=pending][aria-pressed=true]')
 await p.click('#readDigest')
 assert(await p.isVisible('#awayDigest'))
 await p.click('#awayDigest>button')
 await p.evaluate(id=>{
  localStorage.setItem('office-staff:'+id,JSON.stringify({name:'SecretEmployee'}))
  localStorage.setItem('office-tickets-v1',JSON.stringify([{project:'secret',projectName:'SecretCard',text:'SecretNote',lane:0}]))
 },first)
 console.log('PASS actual ledger digest across a closed page, approvals and unknown cost')
 const checkLeaks=async()=>{
  assert.doesNotMatch(await p.locator('body').textContent(),/Secret|error-check|approval-check|node --test/)
  assert.deepEqual(await p.evaluate(()=>window.canvasLeaks),[])
  assert.deepEqual(requests.filter(path=>/^\/(events|build|activity|reports|desk\/(snapshot|command|project|projects)|run|steer|continue|stop|diagnostics)(\/|$)/.test(path)),[])
 }
 const levels=await p.evaluate(()=>localStorage.getItem('office-levels'))
 requests.length=0
 await p.click('#recording')
 await p.waitForSelector('.recording #people button')
 assert(!await p.isVisible('#send'))
 assert(!await p.isVisible('#openProjects'))
 assert.match(await p.innerText('#people'),/Project 0/)
 await snap('private')
 await checkLeaks()
 console.log('PASS masked management dashboard, no unmasked transport or actions')
 await p.click('#fullMode')
 await p.waitForSelector('#state[data-online=true]',{timeout:90000})
 await p.waitForFunction(()=>document.querySelector('#tally').dataset.count==='0 / 3')
 assert.equal(await p.innerText('#attention'),'3 项待处理')
 await snap('private-office')
 await p.click('#state')
 await p.waitForSelector('#safeRoster[open]')
 assert.equal(await p.locator('#safeTeam>div').count(),3)
 await p.keyboard.press('Escape')
 await p.click('#map')
 await p.waitForSelector('#tour:not([hidden])')
 await checkLeaks()
 assert.equal(await p.evaluate(()=>localStorage.getItem('office-levels')),levels)
 await p.locator('#islands .occupied').first().click()
 await p.waitForSelector('#employeeLabels>div[data-provider=Codex]:visible')
 const badge=await p.locator('#employeeLabels>div[data-provider=Codex]:visible b').first().innerText()
 assert.match(badge,/^#0[123]$/)
 await snap('private-desk')
 await checkLeaks()
 console.log('PASS masked 3D projects, floor labels, employee list, overhead labels and canvas text')
 const settings=async()=>{
  await p.click('#officeMore summary')
  await p.click('[aria-controls=systemTools]')
 }
 await p.click('#officeMore summary')
 await p.click('#recording')
 await p.waitForSelector('html:not(.recording) #quickTask:enabled',{timeout:90000})
 await p.waitForSelector('#state[data-online=true]')
 const entries=()=>p.locator('#guide>button:visible').evaluateAll(rows=>rows.map(r=>r.id))
 assert.deepEqual(await entries(),['quickTask','attention','state','openProjects'])
 await snap('compact')
 await p.click('#attention')
 await p.waitForSelector('#ops[open] #opsList button')
 await p.keyboard.press('Escape')
 await p.click('#state')
 await p.waitForSelector('aside:not([hidden]) #taskRows button')
 await p.keyboard.press('Escape')
 await p.click('#openProjects')
 await p.waitForSelector('#prCenter[open] .prClose')
 await p.click('#prCenter .prClose')
 await p.keyboard.press('Tab')
 await p.waitForSelector('aside:not([hidden])')
 await p.keyboard.press('Escape')
 await p.keyboard.press('m')
 await p.waitForSelector('#tour:not([hidden])')
 await p.keyboard.press('Escape')
 await settings()
 await p.click('#simpleHud')
 assert.deepEqual(await entries(),['quickTask','openProjects','map'])
 assert(await p.isVisible('header #state'))
 await snap('classic')
 await settings()
 await p.click('#simpleHud')
 await p.click('#quickTask')
 await p.waitForSelector('aside:not([hidden]) #run')
 await p.keyboard.press('Escape')
 await p.keyboard.press('F9')
 await p.waitForSelector('body.immersive',{state:'attached'})
 await p.keyboard.press('F9')
 await p.waitForSelector('#guide')
 assert.deepEqual(errors,[])
 console.log('PASS four primary actions, classic HUD, task launcher, F9 and exiting privacy')
}finally{
 await browser?.close()
 server.kill()
 await rm(root,{force:true,recursive:true,maxRetries:5,retryDelay:180})
}
