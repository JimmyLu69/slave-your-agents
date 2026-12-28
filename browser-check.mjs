import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdtemp,rm,mkdir} from 'node:fs/promises'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {spawn} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const free=createServer().listen(0,'127.0.0.1')
await once(free,'listening')
const port=free.address().port
free.close()
const tmp=await mkdtemp(join(tmpdir(),'office-browser-'))
const dirs=['Maple','Harbor'].map(name=>join(tmp,name))
for(const dir of dirs)await mkdir(dir)
const server=spawn(process.execPath,['fixture.mjs',...dirs.map(path=>'--project='+path)],{env:{...process.env,SYA_PORT:port,SYA_ACTIVITY:'off'},windowsHide:true})
let browser
try{
 await once(server.stdout,'data')
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 const p=await browser.newPage({viewport:{width:1440,height:940}})
 p.setDefaultTimeout(18000)
 const errors=[]
 p.on('pageerror',e=>{console.log(e.stack?.slice(0,300));errors.push(e)})
 p.on('response',r=>{if(r.status()>=400)console.log(r.status(),r.url())})
 await p.route('**/room.js',async r=>{
  const res=await r.fetch()
  await r.fulfill({response:res,body:(await res.text()).replace('taskBoard=taskPanel(data=>{','window.qa={staff,converse};taskBoard=taskPanel(data=>{')})
 })
 await p.goto('http://127.0.0.1:'+port+'/')
 const ready=()=>p.waitForFunction(()=>window.qa&&document.querySelector('#workspace').options.length===2,null,{timeout:60000})
 await ready()
 const active=n=>p.waitForFunction(n=>document.querySelectorAll('#taskRows .running').length===n,n)
 await p.keyboard.press('Tab')
 await p.waitForSelector('aside:not([hidden])')
 const newJob=async(i,count)=>{
  await p.click('#newTask')
  await p.selectOption('#workspace',{index:i})
  await p.fill('aside textarea','long')
  await p.click('#run')
  await active(count)
  await p.waitForFunction(()=>document.querySelector('aside pre').textContent.includes('fixture long'))
 }
 await newJob(0,1)
 await newJob(0,2)
 await newJob(1,3)
 const ids=await p.locator('#taskRows button').evaluateAll(bs=>bs.map(b=>b.dataset.task))
 const select=async n=>p.click('[data-task="'+ids[n]+'"]')
 const seats=await p.evaluate(()=>qa.staff.team.filter(m=>m.live).map(m=>[m.live,m.project.name,m.reserved.zone]))
 console.log('Seats:',seats.map(r=>r.slice(1)))
 assert.equal(seats.length,2)
 assert.equal(seats.find(r=>r[0]===ids[1])[2],2)
 assert.notEqual(seats.find(r=>r[0]===ids[2])[2],2)
 await select(1);await p.fill('aside textarea','check only B')
 await p.click('#steer')
 await p.waitForFunction(()=>document.querySelector('aside pre').textContent.includes('fixture check only B'))

 await select(0)
 assert(!(await p.innerText('aside pre')).includes('only B'))
 await p.click('#stop')
 await active(2)
 await p.click('#resume')
 await p.waitForFunction(()=>document.querySelector('aside pre').textContent.includes('fixture 继续干活'))
 await p.reload();await ready();await active(2)
 await p.evaluate(id=>qa.converse(qa.staff.team.find(m=>m.live===id)),ids[2])
 assert.equal(await p.getAttribute('#taskRows [aria-pressed=true]','data-task'),ids[2])
 await p.click('#stop');await active(1)
 await select(1);await p.click('#stop');await active(0)
 for(const n of [0,1,2]){await select(n);await p.click('#closeTask')}
 // Simulate both desktop capability levels without addressing a real thread.
 const project={name:'Desktop fixture',key:'desktop-test'}
 let busy=true,stops=0
 await p.route('**/activity',route=>route.fulfill({json:{agents:[
  {id:'queue-fallback',provider:'Codex',project,control:true,desktop:true,mode:'queue',busy:true,version:'old',status:'工作中'},
  {id:'desktop-job',provider:'Codex',project,control:true,desktop:true,mode:'queue',busy,desktopStop:busy,version:busy?'one':'two',status:busy?'工作中':'已停止'}
 ]}}))
 await p.route('**/stop/desktop-job/one',route=>{busy=false;stops++;return route.fulfill({body:'desktop-job'})})
 await p.click('[data-task="queue-fallback"]')
 assert(await p.isHidden('#stop'))
 assert(await p.isVisible('#openDesktop'))
 await p.click('[data-task="desktop-job"]')
 await p.click('#stop')
 await p.waitForSelector('#resume:not([hidden])')
 assert.equal(stops,1)
 assert(await p.isHidden('#stop'))
 assert(await p.isHidden('#openDesktop'))
 assert(!errors.length)
 console.log('PASS: Tab x3, grouping, controls, refresh, seat dialogue, close and Desktop control states')
}finally{
 server.kill()
 await browser?.close()
 await rm(tmp,{recursive:true,force:true,maxRetries:8})
}
