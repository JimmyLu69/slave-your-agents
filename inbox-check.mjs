// Browser-level fixture. Discovery is off and the server runs an isolated local transport.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdir,mkdtemp,rm} from 'node:fs/promises'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright-core'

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
  return n?el.textContent===n+' 待处理'&&!el.hidden:el.hidden&&document.querySelector('#openOps').dataset.attention==='false'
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
 await scope(b)
 assert.equal(await rows.count(),1)
 assert.match(await page.innerText('#opsDetail'),/Maple/)
 await action('查看会话')
 await page.waitForSelector('aside:not([hidden])')
 assert.equal(await page.getAttribute('#taskRows [aria-pressed=true]','data-task'),issue)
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
 assert.equal(await rows.count(),3)
 assert(!(await api('projects',{key:a})).reports.find(r=>r.id===permission).accepted)
 await api('command',{action:'close',id:issue,ref:1})
 await count(2)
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
}finally{
 await browser?.close()
 server.kill()
 await rm(root,{recursive:true,force:true,maxRetries:4})
}
