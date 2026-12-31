// Browser-level fixture. Discovery is off and the server runs an isolated local transport.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdir,mkdtemp,rm} from 'node:fs/promises'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright-core'
import {diagnose,sessionState,sessionLabel} from './session-state.js'

for(const [t,state] of [
 [{status:'工作中',busy:true},'work'],
 [{status:'工作中',busy:true,approvals:[{key:'one'}]},'wait'],
 [{status:'已完成',round:2,delivery:{round:1,review:'accepted'}},'review'],
 [{status:'已完成',review:'closed'},'idle'],
 [{status:'已完成',review:'accepted'},'idle'],
 [{status:'已停止'},'issue'],[{status:'多个来源'},'issue'],
 [{status:'工作中',busy:true,officeSignal:'10 分钟未观察到新输出'},'issue']
])assert.equal(sessionState(t),state)
assert.equal(sessionLabel({status:'已完成'},false),'空闲')
for(const [problem,cause] of [['insufficient_quota','quota'],['429 too many requests','rate'],['401 unauthorized','auth'],['EACCES permission denied','permission'],['ECONNRESET','network'],['Build failed','unknown']]){
 assert.equal(diagnose({status:'出错',problem}).kind,cause)
 assert.equal(diagnose({status:'已完成',answer:problem}),null)
}
assert.equal(diagnose({status:'工作中',updatedAt:1},600000),null)
assert.equal(diagnose({status:'工作中',updatedAt:1},600001).kind,'stall')
assert.equal(diagnose({status:'工作中',updatedAt:1},600001,20),null)
assert.equal(diagnose({status:'等待确认',busy:true,updatedAt:1},600001).kind,'approval')
assert.equal(diagnose({status:'工作中',officeSignal:'相同错误连续出现 3 次'}).kind,'loop')
console.log('PASS five states, turn-scoped review, causes, configurable stall diagnosis and no answer false positives')

const root=await mkdtemp(join(tmpdir(),'office-inbox-'))
const dirs=['Harbor','Maple'].map(name=>join(root,name))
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
 const run=async(project,text)=>(await api('command',{action:'run',provider:'Codex',project,text})).id
 const review=await run(a,'第一轮交付')
 const issue=await run(b,'error-check')
 const permission=await run(a,'approval-check')
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 const page=await browser.newPage({viewport:{width:1400,height:880}})
 const errors=[],marks=[]
 page.setDefaultTimeout(18000)
 page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
 page.on('request',r=>{
  if(r.url()===base+'/desk/project'&&r.postDataJSON()?.action==='accept')marks.push(r.postDataJSON())
 })
 await page.addInitScript(()=>{if(self!==top)return;localStorage.officeTour='1';localStorage.officeQuality='1'})
 await page.goto(base)
 const count=n=>page.waitForFunction(n=>{
  const el=document.querySelector('#attention')
  return n?el.textContent===n+' 项待处理'&&!el.hidden:el.hidden&&document.querySelector('#openOps').dataset.attention==='false'
 },n,{timeout:80000})
 const rows=page.locator('#opsList button')
 const item=(kind,text)=>page.locator('#opsList button[data-kind='+kind+']').filter({hasText:text})
 const action=name=>page.locator('#opsDetail').getByRole('button',{name,exact:true}).click()
 const history=()=>page.click('[data-ops=deliveries]')
 const pending=()=>page.click('[data-ops=issues]')
 const scope=key=>page.selectOption('#opsProject',key)
 const accepted=async()=>!!(await api('projects',{key:a})).reports.find(r=>r.id===review&&r.round===1)?.accepted
 await count(3)
 await page.click('#attention')
 await page.waitForSelector('#ops[open]')
 assert.deepEqual(await rows.evaluateAll(bs=>bs.map(b=>b.dataset.kind)),['approval','issue','delivery'])
 assert.match(await page.innerText('#opsDetail'),/node --test/)
 if(process.env.SYA_TEST_SHOTS)await page.screenshot({path:join(process.env.SYA_TEST_SHOTS,'inbox.jpg'),quality:94})
 await page.waitForSelector('#opsDetail [data-cause=approval]')
 await page.click('#opsNext')
 await page.waitForSelector('#opsDetail [data-cause=unknown]')
 assert.equal(await rows.first().getAttribute('data-kind'),'issue')
 assert.equal((await api('snapshot')).tasks.find(t=>t.id===permission).approvals.length,1)
 assert.equal(marks.length,0)
 await scope(b)
 assert.equal(await rows.count(),1)
 assert.match(await page.innerText('#opsDetail'),/Maple/)
 await action('查看会话')
 await page.waitForSelector('aside:not([hidden])')
 assert.equal(await page.getAttribute('#taskRows [aria-pressed=true]','data-task'),issue)
 assert.equal(await page.innerText('#taskPhase'),'异常')
 for(const [id,state] of [[issue,'issue'],[permission,'wait'],[review,'review']]){
  const button=page.locator('#filters [data-status='+state+']')
  await button.click()
  assert.equal(await page.locator('#taskRows button').count(),1)
  assert.equal(await page.locator('#taskRows button').getAttribute('data-task'),id)
 }
 await page.click('#filters [data-status=all]')
 await page.click('#close')
 await page.click('#attention')
 await scope(a)
 assert.equal(await rows.count(),2)
 await item('delivery','第一轮交付').click()
 await action('验收通过')
 await count(2)
 assert.equal(await rows.count(),1)
 assert(await accepted())
 assert.deepEqual(marks,[{action:'accept',key:a,ref:review+'/1',accepted:true}])
 console.log('PASS approval priority, exception routing, project scope and matching current-turn acceptance')

 await page.reload()
 await count(2)
 await page.click('#attention')
 assert.equal(await item('delivery','第一轮交付').count(),0)
 await history()
 await item('delivery','第一轮交付').click()
 await action('撤销验收')
 await count(3)
 assert(!await accepted())
 await pending()
 await item('delivery','第一轮交付').click()
 await page.evaluate(()=>{window.oldAccept=document.querySelector('#opsDetail .ink')})
 await api('command',{action:'steer',id:review,ref:1,text:'第二轮交付'})
 await item('delivery','第二轮交付').waitFor()
 assert.equal(await item('delivery','第一轮交付').count(),0)
 await page.evaluate(()=>window.oldAccept.click())
 assert.equal(marks.length,2)
 await history()
 await item('delivery','第一轮交付').click()
 assert.match(await page.innerText('#opsDetail'),/历史交付/)
 assert.equal(await page.locator('#opsDetail .ink').count(),0)
 console.log('PASS acceptance after reload, revocation, archived rounds and stale action rejection')

 await pending()
 await item('approval','Harbor').click()
 page.once('dialog',d=>d.accept())
 await action('允许一次')
 await item('delivery','approval-check').waitFor()
 assert.equal(await item('approval','Harbor').count(),0)
 await page.waitForSelector('#opsList button[data-kind=issue][aria-pressed=true]')
 assert.equal(await page.locator('#opsDetail [data-cause]').getAttribute('data-cause'),'unknown')
 assert.equal(await rows.count(),3)
 assert(!(await api('projects',{key:a})).reports.find(r=>r.id===permission).accepted)
 await api('command',{action:'close',id:issue,ref:1})
 await count(2)
 await page.waitForSelector('#opsList button[data-kind=delivery][aria-pressed=true]')
 for(const text of ['第二轮交付','approval-check']){
  await item('delivery',text).click()
  await action('验收通过')
  await item('delivery',text).waitFor({state:'detached'})
 }
 await count(0)
 assert.equal(await rows.count(),0)
 assert.match(await page.innerText('#opsDetail'),/暂无待处理事项/)
 assert.equal(marks.length,4)
 console.log('PASS granting permission never accepts the result, empty queue after resolving all items')
 // A separate client has no shared localStorage and updates only the service.
 const mark=accepted=>api('project',{key:a,action:'accept',ref:review+'/2',accepted})
 await mark(false)
 await count(1)
 await item('delivery','第二轮交付').waitFor()
 await mark(true)
 await count(0)
 assert.equal(await rows.count(),0)
 assert.deepEqual(errors,[])
 console.log('PASS another client can revoke and restore review through the live service')
 const external={id:'manual',provider:'Codex',status:'已完成',project:{key:a,name:'Harbor'},turnKey:'one',busy:false,answer:'External delivery'}
 let activity=[external]
 await page.route('**/activity',r=>activity?r.fulfill({json:{agents:activity}}):r.fulfill({status:503}))
 await page.evaluate(()=>{
  window.exits=[]
  window.addEventListener('office-external-left',e=>window.exits.push(e.detail))
 })
 await page.waitForSelector('#opsList button[data-kind=delivery]')
 await action('验收通过')
 await count(0)
 await page.waitForSelector('#taskRows [data-task=manual][data-state=idle]',{state:'attached'})
 external.turnKey='two'
 await count(1)
 await page.waitForSelector('#taskRows [data-task=manual][data-state=review]',{state:'attached'})
 external.status='出错';external.problem='ECONNRESET';external.updatedAt=Date.now()-20000
 await page.waitForSelector('#opsDetail [data-cause=network]')
 assert.deepEqual(errors,[])
 console.log('PASS external acceptance, new round and network diagnosis reflected in both workbench and inbox')
 await run(b,'approval-check')
 await count(2)
 await run(a,'approval-check')
 await count(3)
 await run(b,'error-check')
 await count(4)
 const order=()=>rows.evaluateAll(items=>items.map(el=>el.dataset.kind+'/'+el.querySelector('bdi').textContent))
 assert.deepEqual(await order(),['approval/Maple','approval/Harbor','issue/Harbor','issue/Maple'])
 // A list update should never replace a visible request while it is being read.
 assert.equal(await page.locator('#opsList [aria-pressed=true]').getAttribute('data-kind'),'issue')
 await pending()
 assert.match(await page.innerText('#opsDetail'),/Maple/)
 await page.click('#opsNext')
 assert.match(await page.innerText('#opsDetail'),/Harbor/)
 assert.equal((await api('snapshot')).tasks.filter(t=>t.approvals?.length).length,2)
 console.log('PASS oldest-first sorting for equal priority, preserved current item and explicit deferral')
 activity=null
 await count(3)
 assert.deepEqual(await page.evaluate(()=>window.exits),[])
 activity=[external]
 await count(4)
 activity=[]
 await count(3)
 assert.deepEqual(await page.evaluate(()=>window.exits),['manual'])
 assert.deepEqual(errors,[])
 console.log('PASS failed discovery is not an external exit, later removal emits exactly once')
}finally{
 await browser?.close()
 server.kill()
 await rm(root,{recursive:true,force:true,maxRetries:4})
}
