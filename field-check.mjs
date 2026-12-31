// These checks use disposable fixtures and never attach to an existing session.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright-core'
import {preferredLanguage} from './language.js'
import {testEvidence} from './work-records.mjs'
import {receipts,hitSummary,journal} from './field-tools.js'
import {partners,reaction} from './social.js'

for(const [lang,expected] of Object.entries({'zh-HK':'zh-TW','zh-Hans':'zh-CN','en-GB':'en','pt-PT':'pt-BR','ar-EG':'ar','he-IL':'he','de-DE':'de'}))
 assert.equal(preferredLanguage([lang]),expected)
assert.equal(preferredLanguage(['xx','ja-JP']),'ja')
console.log('PASS 04 region, fallback and script matching')
for(const command of ['echo npm test','npm test || true','node --test --help','git status','pytest --collect-only'])
 assert.equal(testEvidence(null,command,0),null)
assert.equal(testEvidence(null,'"C:\\Tools\\pwsh.exe" -Command \u0027node --test round.cjs\u0027',0).passed,1)
assert.equal(testEvidence(null,"/bin/bash -lc 'npm test || true'",0),null)
assert.deepEqual(testEvidence(testEvidence(null,'node --test',1),'npm test',0),{failed:1,passed:1,unknown:0})
const groups=[],mark=receipts(rows=>groups.push(hitSummary(rows)),20)
const late=mark('one');mark('two')('已入队');mark('three')('未发送')
await new Promise(r=>setTimeout(r,35))
assert.equal(groups.length,0);late('已发送');late('未发送')
assert.deepEqual(groups,['命中 3  ·  已发送 1  ·  已入队 1  ·  未发送 1'])
console.log('PASS 09 async receipts, queued, rejected and sent, one batch')
const sample={id:'a',project:{key:'A'},terminal:'private'}
const history=journal()
history.observe([sample]);history.observe([{...sample,project:{key:'B'},terminal:'new'}])
assert.equal(history.read(sample).length,0)
assert.deepEqual(partners(sample,[{key:'A',lines:['a','b','b'].map(id=>({id}))},{key:'B',lines:['a','b'].map(id=>({id}))}]),[['b',1]])
assert(reaction({type:'谨慎',press:3})>reaction({type:'冷幽默',press:3}))
const root=await mkdtemp(join(tmpdir(),'office-field-'))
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
 const first=await run(a,'long'),second=await run(b,'long'),tested=await run(a,'monitor-check')
 const untested=await run(a,'preview'),failed=await run(b,'qa-failed'),approval=await run(b,'layout-multiple-approvals')
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 p=await browser.newPage({viewport:{width:1366,height:768},locale:'zh-CN'})
 p.setDefaultTimeout(16000)
 const errors=[],requests=[]
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,320))})
 p.on('request',r=>{if(/\/(steer|continue|stop|decision)\//.test(r.url()))requests.push(r.url())})
 const shot=async name=>{if(process.env.SYA_TEST_SHOTS)await p.screenshot({path:join(process.env.SYA_TEST_SHOTS,'new-'+name+'.jpg'),quality:90})}
 await p.addInitScript(()=>{if(self!==top)return;localStorage.officeTour='1';localStorage.officeQuality='0';window.framesDrawn=0;window.officeFrame=()=>framesDrawn++})
 await p.route('**/room.js',async route=>{
  const r=await route.fetch()
  await route.fulfill({response:r,body:(await r.text()).replace('taskBoard=taskPanel(data=>{',`
   window.qa={get board(){return taskBoard},get gain(){return gain},get pos(){return cam.position.toArray()},get frame(){return renderer.info.render.frame},
    get patrol(){
     const id=field?.watching
     if(!id)return false
     const m=staff.team.find(m=>m.live===id)
     const actor=m?m.actor:drawRig.actor
     const p=actor.position.clone();p.y=m&&m.phase!=='work'?1.65:1.21;p.project(cam)
     const hud=document.getElementById('fieldPatrol').getBoundingClientRect()
     return actor.visible&&Math.abs(p.x)<.94&&(1-p.y)*innerHeight/2>hud.bottom&&Math.abs(p.y)<.97&&p.z>0&&p.z<1
    },
    get buffers(){return desks.map(d=>[d.pod.active,d.tag.map.image.width,d.nameplate.map.image.width,d.mainDisplay.material.map.image.width,d.real])},
    menu(id){quickEmployee.open(id)},blast(){
     for(const seat of currentSeats().filter(s=>s.id).slice(0,3))recallWorker(seat.m)
    }}
   taskBoard=taskPanel(data=>{`)})
 })
 await p.goto(base)
 await p.waitForFunction(()=>window.qa?.board.connected()&&qa.board.all().length===6,null,{timeout:95000})
 await p.waitForSelector('#state:enabled')
 const buffers=await p.evaluate(()=>qa.buffers)
 const cold=buffers.filter(([on,t,n,w])=>!on&&t===1&&n===1&&w===1)
 assert(cold.length>0)
 assert(buffers.some(([on])=>on))
 for(const [on,t,n,w,main] of buffers)if(on){
  assert.equal(t,768);assert.equal(n,1024)
  if(!main)assert.equal(w,512)
 }
 console.log('PASS 02 active desks at full resolution, deferred desks',cold.length,'of',buffers.length)
 const click=id=>p.evaluate(id=>document.getElementById(id).click(),id)
 const close=()=>p.keyboard.press('Escape')
 const menu=async id=>{await p.click('#officeMore summary');await p.click('#'+id)}
 assert.deepEqual(await p.evaluate(()=>qa.gain),{normal:1,aim:1,third:1})
 await p.evaluate(()=>{
  for(const [id,value] of Object.entries({normal:65,aim:35,third:185})){
   const n=document.getElementById('look-'+id);n.value=value;n.dispatchEvent(new Event('input'))
  }
 })
 assert.deepEqual(await p.evaluate(()=>qa.gain),{normal:.65,aim:.35,third:1.85})
 assert.equal(await p.evaluate(()=>localStorage['officeLook-aim']),'35')
 console.log('PASS 05 independent and persisted look, aim and orbit')
 await click('connectionHelp')
 await p.waitForSelector('#availableTools .toolEntry',{state:'attached'})
 await p.evaluate(()=>document.getElementById('connectDetails').open=true)
 await p.click('#recheck');await p.waitForSelector('#recheck:enabled')
 assert.match(await p.textContent('#availableTools'),/可发消息.*可中断/)
 assert.match(await p.textContent('#availableTools'),/登录状态未知/)
 await shot('diagnostics');await close()
 console.log('PASS 10 rescan and truthful per-session capabilities')
 await p.click('#state')
 await p.waitForSelector('body[data-scene-paused=true]')
 assert.match(await p.textContent('#attention'),/项待处理/)
 assert.match(await p.textContent('#filters [data-status=wait]'),/1 人/)
 assert.match(await p.textContent('#taskRows button[data-task="'+approval+'"]'),/×2/)
 console.log('PASS 06 one person and two separate decisions')
 const before=await p.evaluate(()=>qa.frame)
 const incoming=await run(b,'arrived-during-pause')
 await p.waitForFunction(id=>qa.board.get(id)?.status==='已完成',incoming)
 assert.equal(await p.evaluate(()=>qa.frame),before)
 await p.evaluate(id=>qa.board.select(id),tested)
 await p.click('#taskReplay')
 await p.waitForSelector('#workReplay[open]')
 assert.match(await p.innerText('#workReplay'),/终端/)
 assert.match(await p.innerText('#workReplay'),/代码差异/)
 await p.locator('#workReplay .journalSteps button').filter({hasText:'代码差异'}).click()
 assert.match(await p.innerText('#workReplay pre'),/floor = 68/)
 await p.locator('#workReplay .fieldControls button').click()
 await p.waitForFunction(()=>document.querySelector('#workReplay .fieldControls button').innerText==='暂停')
 await p.locator('#workReplay .fieldControls button').click()
 await shot('replay');await p.locator('#workReplay .fieldTop button').click()
 console.log('PASS 11 work replay includes real event samples scoped to the right desk')
 await p.click('#close')
 await p.waitForFunction(old=>qa.frame>old,before)
 console.log('PASS 15 renderer stopped, live completion received, renderer resumed')
 await menu('exhibit')
 await p.waitForSelector('#deliveryHall [data-kind=Web]')
 await p.waitForSelector('#deliveryHall img')
 await shot('hall')
 await p.locator('#deliveryHall [data-kind=Web]').first().click()
 await p.frameLocator('#playback iframe').getByText('Test build').waitFor()
 await p.click('#exitBuild')
 console.log('PASS 12 web, pictures and archive, isolated project opened')
 await menu('rounds')
 await p.waitForSelector('#fieldPatrol:visible')
 await p.waitForFunction(()=>qa.patrol)
 await p.locator('#fieldPatrol').getByText('暂停').click()
 assert(!await p.evaluate(()=>qa.patrol))
 await p.locator('#fieldPatrol').getByText('继续').click()
 const home=await p.evaluate(()=>qa.pos)
 await p.locator('#fieldPatrol').getByText('下一位').click()
 await p.waitForFunction(x=>qa.pos.some((n,i)=>n!==x[i]),home)
 await p.waitForFunction(()=>qa.patrol)
 await shot('patrol')
 await p.keyboard.press('w')
 await p.waitForSelector('#fieldPatrol',{state:'hidden'})
 assert.equal(requests.length,0)
 console.log('PASS 13 moves across active desks and yields to manual movement')
 await p.evaluate(id=>qa.menu(id),second)
 await p.selectOption('#replyStyle','谨慎')
 await close()
 await p.evaluate(id=>qa.menu(id),second)
 assert.equal(await p.inputValue('#replyStyle'),'谨慎')
 await close()
 console.log('PASS 14 personality, response variation and shared-workflow counts')
 async function review(id,key,verdict){
  await p.evaluate(detail=>window.dispatchEvent(new CustomEvent('office-projects',{detail})),{key,tab:3,ref:id+'/1'})
  await p.waitForSelector('.prEvidence[data-verdict='+verdict+']')
 }
 await review(tested,a,'pass');assert.equal(await p.locator('#prRetest').count(),0);await close()
 await review(failed,b,'fail');await close()
 await review(untested,a,'unknown')
 await shot('review')
 p.once('dialog',d=>d.accept())
 await p.click('#prRetest')
 await p.waitForFunction(id=>qa.board.get(id).round===2,untested)
 assert.equal(await p.evaluate(id=>qa.board.get(id).round,tested),1)
 await close()
 console.log('PASS 07 reported success, failure, unverified and confirmed targeted retest')
 await p.evaluate(()=>{localStorage.officeSafeHits='1';qa.blast()})
 await p.waitForSelector('#hitReport:visible')
 assert.match(await p.innerText('#hitReport'),/命中 3.*未发送 3/)
 assert.equal(requests.length,0)
 console.log('PASS 09 scene batch and safety switch')
 assert.deepEqual(errors,[])
} catch(e){
 if(p&&process.env.SYA_TEST_SHOTS)await p.screenshot({path:join(process.env.SYA_TEST_SHOTS,'field-failure.jpg')})
 throw e
}finally{
 await browser?.close()
 if(server.exitCode===null){const done=once(server,'exit');server.kill();await done}
 await rm(root,{recursive:true,force:true,maxRetries:5})
}
