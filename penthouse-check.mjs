import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdtemp,rm,mkdir} from 'node:fs/promises'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {spawn} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const listener=createServer().listen(0,'127.0.0.1')
await once(listener,'listening')
const port=listener.address().port
listener.close()
const tmp=await mkdtemp(join(tmpdir(),'office-penthouse-'))
const dirs=['Maple','Harbor','Clay'].map(name=>join(tmp,name))
for(const dir of dirs)await mkdir(dir)
const server=spawn(process.execPath,['fixture.mjs',...dirs.map(path=>'--project='+path)],{env:{...process.env,SYA_PORT:port,SYA_ACTIVITY:'off'},windowsHide:true})
const output=process.env.SYA_SHOTS
let browser
try{
 await once(server.stdout,'data')
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 const p=await browser.newPage({viewport:{width:output?1560:1096,height:output?960:700}})
 p.setDefaultTimeout(60000)
 const errors=[]
 p.on('pageerror',e=>{console.log(e.stack?.slice(0,460));errors.push(e.message)})
 p.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,400));console.log(errors.at(-1))}})
 await p.addInitScript(()=>{if(top===self){localStorage.officeTour='1';localStorage.officeQuality='2'}})
 await p.route('**/room.js',async r=>{
  const res=await r.fetch()
  await r.fulfill({response:res,body:(await res.text()).replace('taskBoard=taskPanel(data=>{',`
  window.qa={get building(){return building},get board(){return taskBoard},get sliding(){return !!transit},get frame(){return renderer.info.render.frame},get level(){return atrium.level},get y(){return cam.position.y},get x(){return cam.position.x},get z(){return cam.position.z},get target(){return target?.type},get calls(){return renderer.info.render.calls},get staff(){return staff.team},scene,free,drink,cam,skyOffice,skyX,renderer,setQuality,company:()=>company,targetName:()=>target?.name,turn(a,h){yaw=a;pitch=h},view(x,z,a,h){cam.position.set(x,1.58,z);yaw=a;pitch=h},go(n){routeButtons[n].click()}}
  taskBoard=taskPanel(data=>{`)})
 })
 await p.goto('http://127.0.0.1:'+port+'/')
 await p.waitForFunction(()=>window.qa?.building&&qa.board.projects().length===3)
 const wait=async()=>p.waitForFunction(n=>qa.frame>n+2,await p.evaluate(()=>qa.frame))
 const snap=async name=>{
  await wait()
  console.log(name,await p.evaluate(()=>[qa.level,qa.x,qa.y,qa.z,qa.target,qa.calls]))
  if(output)await p.screenshot({path:join(output,name+'.jpg'),quality:94})
 }

 // Simulate an isolated source and check a live count change on the screen.
 const projects=await p.evaluate(()=>qa.board.projects())
 let count=5
 await p.route('**/activity',r=>r.fulfill({json:{agents:Array.from({length:8},(_,i)=>({
  id:'office-'+i,provider:i%2?'Codex':'Claude',project:projects[i%3],
  busy:i<count,status:i<count?'工作中':'已完成',model:'test',title:'Private floor'
 }))}}))
 await p.waitForFunction(()=>qa.board.all().length===8)
 const map=async text=>{
  await p.keyboard.press('m')
  await p.click('#allPlaces')
  await p.locator('#destinations button').filter({hasText:text}).click()
  await wait()
 }
 const press=key=>p.keyboard.press(key)
 const view=async(name,x,z,a,h)=>{
  await p.evaluate(([x,z,a,h])=>qa.view(qa.skyX+x,z,a,h),[x,z,a,h])
  assert(await p.evaluate(()=>qa.free(qa.x,qa.z)),'blocked approach '+name)
  await snap(name)
 }
 const close=async()=>{await p.click('#coExit');await wait()}
 const page=async name=>p.waitForSelector('#company[open][data-page="'+name+'"]',{timeout:7000})
 const arrived=()=>p.waitForFunction(()=>!qa.sliding&&!document.querySelector('#liftTrip').open)
 const check=async(type)=>{
  const item=await p.evaluate(()=>[qa.target,qa.targetName(),qa.x,qa.z])
  console.log(item)
  assert.equal(item[0],type)
 }
 await map('私人电梯')
 await snap('gate')
 await check('privateLift')
 await press('e')
 await p.waitForFunction(()=>qa.sliding)
 if(output){await p.waitForTimeout(1150);await snap('lift')}
 await arrived()
 assert(await p.evaluate(()=>qa.building.inPrivateOffice()&&qa.building.level()===72&&qa.free(qa.x,qa.z)))
 await snap('arrival')
 assert.match(await p.innerText('.floorTitle small'),/72 F/)
 await press('v')
 await p.keyboard.down('Shift');await p.keyboard.down('w')
 try{await p.waitForFunction(()=>qa.z<.515,null,{timeout:16500});await p.waitForTimeout(425)}
 finally{await p.keyboard.up('w');await p.keyboard.up('Shift')}
 assert(await p.evaluate(()=>qa.z>.266&&qa.free(qa.x,qa.z)))
 await press('v')
 const meter=()=>p.evaluate(()=>qa.skyOffice.root.children.find(o=>o.material?.map?.image.width===1664).material.map.version)
 const first=await meter()
 count=6
 await p.waitForFunction(()=>qa.board.all().filter(t=>t.busy).length===6)
 await p.waitForFunction(old=>qa.skyOffice.root.children.find(o=>o.material?.map?.image.width===1664).material.map.version>old,first)
 assert(await p.evaluate(()=>!qa.free(qa.skyX,-1.75)&&!qa.free(qa.skyX,7.22)&&!qa.free(qa.skyX+10.6,0)))
 if(output){
  await view('studio',-3.263,2.977,-.65,-.097)
  await view('lounge',4.364,2.647,-.443,-.196)
  await view('desk',1.115,1.423,.41,-.122)
  await view('vista',3.917,-5.039,0,-.071)
  await view('far',-8.97,.883,-.827,-.107)
 }
 await map('顶层指挥中心')
 await snap('control')
 await check('annex')
 await press('e');await page('overview');await close()
 await view('finance',-8.24,-2.742,0,-.463)
 await press('e');await page('finance');await close()
 await view('cameras',-3.48,-2.742,0,-.466)
 await press('e');await page('cctv');await close()
 await view('mic',1.284,-.194,0,-.425)
 await check('radio')
 await press('e');await page('radio');await close()
 await view('chair',0,.713,0,-.416)
 await check('rest')
 await press('e');await page('overview');await close()
 await snap('seat')
 await press('v');await snap('third')
 await press('v');await press('e');await wait()
 assert(await p.evaluate(()=>!qa.drink.action))
 await view('sofa',6.43,-2.749,0,-.262)
 await check('rest')
 await press('e');await wait();await press('v')
 await p.waitForTimeout(1140)
 await snap('lounge-seat')
 await press('e');await press('v')
 await map('私人电梯')
 await check('privateLift')
 await press('e');await p.waitForFunction(()=>qa.sliding);await press('Escape');await arrived()
 await snap('back')
 assert.match(await p.innerText('.floorTitle small'),/68 F/)
 assert(await p.evaluate(()=>qa.level===68&&!qa.building.inPrivateOffice()&&!qa.skyOffice.root.visible&&qa.free(qa.x,qa.z)))
 await map('顶层指挥中心')
 await arrived();await wait()
 await check('annex')
 await p.evaluate(()=>qa.company().show('lift',''))
 await p.locator('#coBody .coBlock').filter({hasText:'Harbor'}).getByRole('button').click()
 await arrived();await wait()
 assert(await p.evaluate(()=>!qa.building.inPrivateOffice()&&qa.level===70&&qa.free(qa.x,qa.z)))
 await p.evaluate(()=>qa.company().show('lift',''))
 await p.locator('#coBody .coBlock').filter({hasText:'老板私人楼层'}).getByRole('button').click()
 await arrived();await wait()
 assert(await p.evaluate(()=>qa.building.inPrivateOffice()&&qa.building.level()===72))
 assert.deepEqual(errors,[])
 console.log('PASS private elevator, live company overview, microphone, seating, express return, directory and project recovery')
}finally{
 await browser?.close()
 server.kill()
 await rm(tmp,{recursive:true,force:true})
}