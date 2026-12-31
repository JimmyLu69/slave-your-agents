// Browser-level fixture. Discovery is off and the server runs an isolated local transport.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdir,mkdtemp,rm} from 'node:fs/promises'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright-core'
const root=await mkdtemp(join(tmpdir(),'office-actions-'))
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
 const permission=await run(a,'approval-check')
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 const p=await browser.newPage({viewport:{width:1440,height:880}})
 const errors=[],traffic=[]
 const shot=async name=>{
  if(process.env.SYA_SHOTS)await p.screenshot({path:join(process.env.SYA_SHOTS,name+'.jpg'),quality:94})
 }
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack?.slice(0,300))})
 p.on('request',r=>{if(/\/(steer|continue|stop|decision)\//.test(r.url()))traffic.push(r.url())})
 p.setDefaultTimeout(25000)
 await p.addInitScript(()=>{if(top===self){localStorage.officeTour='1';localStorage.officeQuality='2'}})
 await p.route('**/room.js',async r=>{
  const res=await r.fetch()
  await r.fulfill({response:res,body:(await res.text()).replace('taskBoard=taskPanel(data=>{',`
   window.qa={get board(){return taskBoard},get level(){return building.floor()},get state(){return [cam.position.x,cam.position.z,yaw,pitch,!!drink.third]},get visit(){return visit?.id},cam,drink,drawRig,staff,free,
   hit(kind){const object=drawRig.actor,hit={object,point:object.position.clone()};if(kind==='blast')react(hit,null,false,true);else hitResult(hit,kind==='ranged')},
   face(id){target=id===taskBoard.lead()?{name:'Alex'}:{employee:staff.team.find(m=>m.live===id)}}}
   taskBoard=taskPanel(data=>{`)})
 })
 const ready=async()=>p.waitForFunction(()=>window.qa?.board?.connected()&&qa.board.projects().length===2,null,{timeout:90000})
 await p.goto(base);await ready()
 const waitForArrival=()=>p.waitForFunction(id=>qa.drink.arrival&&qa.drink.reporter===id,permission,{timeout:70000})
 await waitForArrival()
 assert.equal(await p.evaluate(()=>!!qa.drink.knocking),false)
 await shot('help')
 await p.keyboard.press('e')
 await p.waitForSelector('#ops[open] #opsDetail')
 assert.match(await p.innerText('#opsDetail'),/node --test/)
 assert.deepEqual(traffic,[])
 p.once('dialog',d=>d.accept())
 await p.locator('#opsDetail').getByText('允许一次',{exact:true}).click()
 await p.waitForFunction(id=>qa.board.get(id)?.status==='已完成'&&!qa.visit,permission)
 await p.keyboard.press('Escape')
 console.log('PASS 07 employee walks to the player outside the executive office and asks, user decides')
 const command=async text=>{
  await p.keyboard.press('Control+k')
  await p.fill('#commandMenu input',text)
 }
 await command('')
 await shot('palette')
 await p.fill('#commandMenu input','健身房')
 await p.keyboard.press('Enter')
 await p.waitForFunction(()=>Math.abs(qa.cam.position.x-6.75)<.2)
 await command('Maple')
 // Delayed close from the previous search must not clear the reopened list.
 await p.dispatchEvent('#commandMenu','close')
 await p.click('#commandList [data-type=project]')
 await p.waitForSelector('#prScope')
 assert.equal(await p.inputValue('#prScope'),b)
 await p.click('.prClose')
 await command('项目设置')
 await p.keyboard.press('Enter')
 await p.waitForSelector('#prCenter [data-view="4"].sel')
 await p.click('.prClose')
 await command('Codex')
 await p.keyboard.press('Enter')
 await p.waitForSelector('aside:not([hidden])')
 assert.equal(await p.evaluate(()=>qa.board.selected()),permission)
 await p.keyboard.press('Escape')
 console.log('PASS 03 employee, project, function and location resolve through Ctrl K')
 await p.click('#officeMore summary')
 await p.click('[aria-controls=systemTools]')
 await p.click('#safeHits')
 assert.equal(await p.getAttribute('#safeHits','aria-pressed'),'true')
 await p.click('#officeMore summary')
 p.once('dialog',d=>d.dismiss())
 await p.click('#safeHits')
 assert.equal(await p.getAttribute('#safeHits','aria-pressed'),'true')
 const before=traffic.length
 for(const kind of ['ranged','melee','blast']){
  await p.evaluate(kind=>qa.hit(kind),kind)
  await p.waitForTimeout(1880)
 }
 assert.equal(traffic.length,before)
 assert.equal(await p.evaluate(id=>qa.board.get(id).round,permission),1)
 console.log('PASS 15 safe mode blocks direct, melee and blast recalls')
 const other=await run(b,'long')
 await p.waitForFunction(id=>qa.board.get(id)?.busy,other)
 await p.evaluate(id=>qa.board.select(id),permission)
 await command('70F')
 await p.locator('#commandList [data-type=place]').first().click()
 await p.waitForFunction(key=>qa.level===key,b)
 await command('健身房')
 await p.keyboard.press('Enter')
 await p.keyboard.press('v')
 await p.waitForFunction(()=>qa.drink.third&&qa.free(qa.cam.position.x,qa.cam.position.z,true))
 const memorized=await p.evaluate(()=>qa.state)
 await p.reload();await ready()
 await p.waitForFunction(([key,id])=>qa.level===key&&qa.board.selected()===id&&qa.drink.third,[b,permission])
 assert.deepEqual(await p.evaluate(()=>qa.state),memorized)
 assert.equal(await p.getAttribute('#safeHits','aria-pressed'),'true')
 assert.equal(await p.evaluate(()=>JSON.stringify(localStorage['office-scene-v1']).includes('approval-check')),false)
 await p.evaluate(()=>localStorage.setItem('office-scene-v1',JSON.stringify({floor:'missing',x:900,z:99,pitch:0,yaw:0})))
 await p.addInitScript(()=>{if(top===self)localStorage.setItem('office-scene-v1',JSON.stringify({floor:'missing',x:900,z:99,pitch:0,yaw:0}))})
 await p.reload();await ready()
 assert.equal(await p.evaluate(()=>qa.level),'')
 assert(await p.evaluate(()=>qa.free(qa.cam.position.x,qa.cam.position.z,true)))
 console.log('PASS 05 floor, pose, camera, selected employee and hit safety survive reload, missing project falls back')
 const face=async id=>{
  await p.evaluate(id=>{qa.face(id);document.querySelector('#prompt').click()},id)
  await p.waitForSelector('#employeeMenu[open]')
 }
 await face(other)
 await shot('employee')
 await p.locator('.employeeActions').getByText('追加任务').click()
 await p.fill('#employeeMenu textarea','核对登录按钮')
 await p.click('#employeeMenu button[type=submit]')
 await p.waitForFunction(id=>qa.board.get(id).messages.some(m=>m.text==='fixture 核对登录按钮'),other)
 await face(other)
 p.once('dialog',d=>d.accept())
 await p.locator('.employeeActions').getByText('中断工作').click()
 await p.waitForFunction(id=>qa.board.get(id)?.status==='已停止',other)
 assert.equal(await p.evaluate(id=>qa.board.get(id).round,permission),1)
 await face(other)
 assert(await p.locator('.employeeActions').getByText('中断工作').isDisabled())
 await p.click('#employeeMenu .employeeActions .mainAction')
 assert.equal(await p.evaluate(()=>qa.board.selected()),other)
 console.log('PASS 04 workbench, steer and interrupt target the right turn, independent of hit safety')
 await p.keyboard.press('Escape')
 await face(permission)
 await p.locator('.employeeActions').getByText('追加任务').click()
 await p.fill('#employeeMenu textarea','本轮草稿')
 await api('command',{action:'steer',id:permission,ref:1,text:'新轮次'})
 await p.waitForSelector('#employeeMenu button[type=submit]:disabled')
 assert.match(await p.innerText('#employeeMenu output'),/会话已变化/)
 assert(!await p.evaluate(id=>qa.board.get(id).messages.some(m=>m.text==='本轮草稿'),permission))
 console.log('PASS 04 a new turn invalidates the open composer without leaking its draft')
 await p.goto(base+'/manage')
 await p.waitForSelector('#workspace:not([hidden])')
 await command('Maple');await shot('search')
 await p.keyboard.press('Enter')
 await p.waitForSelector('#prScope')
 assert.equal(await p.inputValue('#prScope'),b)
 assert.deepEqual(errors,[])
 console.log('PASS 03 local management mode search works without a 3D scene')
}finally{
 await browser?.close();server.kill()
 await rm(root,{recursive:true,force:true,maxRetries:5})
}
