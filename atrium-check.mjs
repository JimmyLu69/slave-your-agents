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
const tmp=await mkdtemp(join(tmpdir(),'office-atrium-'))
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
  window.qa={get building(){return building},get board(){return taskBoard},get sliding(){return !!transit},get frame(){return renderer.info.render.frame},get level(){return atrium.level},get y(){return cam.position.y},get x(){return cam.position.x},get z(){return cam.position.z},get target(){return target?.type},get calls(){return renderer.info.render.calls},get staff(){return staff.team},scene,free,drink,cam,stairs,atrium,interiors,renderer,setQuality,turn(a,h){yaw=a;pitch=h},view(x,z,a,h){cam.position.set(x,1.58,z);yaw=a;pitch=h},go(n){routeButtons[n].click()}}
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
 const go=async i=>{await p.evaluate(n=>qa.go(n),i);await wait()}
 const walk=async (key,test)=>{
  await p.keyboard.down('Shift')
  await p.keyboard.down(key)
  try{await p.waitForFunction(test,null,{timeout:60000})}
  catch(e){await snap('blocked');throw e}
  finally{await p.keyboard.up(key);await p.keyboard.up('Shift')}
 }
 assert.deepEqual(errors,[])
 const look=async(name,...args)=>{
  await p.evaluate(([x,z,a,h])=>qa.view(x,z,a,h),args)
  await snap(name)
 }
 const key=k=>p.keyboard.press(k)
 const map=async s=>{
  await key('m')
  await p.locator('#destinations button').filter({hasText:s}).click()
  await wait()
 }
 const ride=async floor=>{
  await go(40)
  assert.equal(await p.evaluate(()=>qa.target),'panorama')
  await key('e')
  await p.locator('#coBody .coBlock').filter({hasText:floor+'F'}).getByRole('button').click()
  await p.waitForFunction(()=>qa.sliding)
  await p.waitForFunction(()=>Math.abs(qa.atrium.lift.car.position.y/3.76+68-qa.level)>.31)
  if(output){
   await snap('cab'+floor)
   await p.waitForTimeout(810)
   await snap('rising'+floor)
  }
  await p.waitForFunction(n=>qa.level===n&&!document.querySelector('#liftTrip').open&&!qa.sliding,floor)
  assert(await p.evaluate(()=>qa.free(qa.x,qa.z)&&Math.abs(qa.atrium.lift.car.position.y/3.76+68-qa.level)<.001))
 }
 await snap('start')
 if(output){
  await look('height',-.58,-9.97,-2.26,.86)
  await look('eye',5.43,-6.45,1.54,.36)
  await look('spiral',-6.39,-9.44,2.24,.34)
  await look('spiralfront',-17.61,-7.6,-1.57,.22)
  await look('glass',9,-7.82,-1.42,.19)
  await look('coffee',-5.85,1.42,Math.PI,.13)
  await look('pit',6.14,-8.1,-1.96,-.38)
 }
 await go(41);await snap('studio68')
 await go(42)
 await p.evaluate(()=>qa.turn(Math.PI,-.25))
 await p.keyboard.down('w')
 try{await p.waitForFunction(()=>qa.z> -7.05,null,{timeout:9000})}finally{await p.keyboard.up('w')}
 await snap('seat')
 assert(await p.evaluate(()=>qa.drink.rise<0&&qa.target==='rest'))
 await key('e');await p.waitForFunction(()=>qa.drink.action?.type==='rest')
 await snap('resting')
 await key('Escape');await p.waitForFunction(()=>!qa.drink.action)
 await map('旋转楼梯 · 上行')
 await snap('approach')
 await walk('w',()=>!!qa.drink.stairs&&qa.drink.rise>1.06)
 await key('v');await snap('climb')
 assert(await p.evaluate(()=>qa.drink.avatar.visible&&Math.abs(qa.drink.avatar.position.y-qa.drink.rise)<.42))
 await walk('w',()=>qa.level===69&&!qa.drink.stairs)
 await key('v')
 await snap('landing69')
 assert(await p.evaluate(()=>qa.building.floor()===qa.building.directory().find(f=>f.num===69).key))
 await go(36)
 await walk('w',()=>qa.level===70&&!qa.drink.stairs)
 await snap('landing70')
 await go(39)
 await walk('w',()=>qa.level===69&&!qa.drink.stairs)
 assert(await p.evaluate(()=>qa.free(qa.x,qa.z)&&qa.drink.rise===0))
 await go(41);await snap('studio69')
 await go(38)
 assert(await p.evaluate(()=>!qa.free(0,-7.3)&&qa.free(5.45,-7.3)&&qa.free(-7.02,-7.3)))
 await p.evaluate(()=>qa.turn(0,-.28))
 await walk('w',()=>qa.z< -10.02)
 await snap('crossed')
 if(output){
  await look('overlook',5.45,-8.61,1.88,-.51)
  await look('overview',-7,-8.84,-1.87,-.39)
  await look('downstairs',-7,-8.84,1.93,-.45)
 }
 await ride(71);await go(41);await snap('studio71')
 await ride(70);await go(41);await snap('studio70')
 await go(37);await snap('mouth')
 assert.equal(await p.evaluate(()=>qa.target),'tube')
 await key('e')
 await p.waitForFunction(()=>qa.sliding)
 if(output){
  await p.waitForTimeout(2090)
  await snap('inside')
  await p.waitForTimeout(1300)
  await snap('inside2')
 }
 await p.waitForFunction(()=>!qa.sliding)
 await snap('exit')
 assert(await p.evaluate(()=>qa.level===68&&qa.building.floor()===''&&qa.x>=2.9&&qa.y===1.58&&qa.free(qa.x,qa.z)))
 await go(37);await key('v');await key('e')
 await p.waitForFunction(()=>qa.sliding)
 await p.waitForTimeout(1400)
 assert(await p.evaluate(()=>qa.drink.avatar.visible))
 if(output){
  await snap('seated')
  await p.waitForTimeout(1480);await snap('coil')
  await p.waitForTimeout(1590);await snap('bend')
 }
 await key('Escape')
 await wait()
 assert(await p.evaluate(()=>qa.level===68&&!qa.sliding&&qa.free(qa.x,qa.z)&&qa.drink.third&&qa.drink.avatar.visible))
 await snap('exit-third')
 await key('v')
 await go(26)
 assert(await p.evaluate(()=>qa.level===68&&qa.target==='project'))
 // Check that a tall directory never becomes 60 copies of the scene.
 const peak=await p.evaluate(()=>{
  const floors=Array.from({length:60},(_,i)=>({num:68+i,key:'p'+i,name:'Desk '+i}))
  const peaks=[0,0,0]
  for(const q of [0,2])for(const floor of [68,69,71,87,105,127,85,69,68]){
   qa.atrium.sync(floors,[],floor,q)
   const decks=qa.atrium.core.children.filter(o=>o.name==='project-deck')
   peaks[q]=Math.max(peaks[q],decks.filter(o=>o.visible).length)
   peaks[1]=Math.max(peaks[1],decks.length)
  }
  qa.atrium.sync(qa.building.directory(),qa.board.all(),68,2)
  return peaks
 })
 console.log('60 floors: low detail window, pool, high detail window',peak)
 assert(peak[0]===3&&peak[1]<=7&&peak[2]===5)
 // Existing installs may have removed the original project on 69F.
 await p.evaluate(()=>localStorage.setItem('office-levels',JSON.stringify(['retired-project'])))
 await p.reload()
 await p.waitForFunction(()=>window.qa?.building&&qa.board.projects().length===3)
 await go(18)
 await p.keyboard.press('2')
 await wait()
 assert(await p.evaluate(()=>qa.drink.gear?.id===1))
 await go(37)
 assert(await p.evaluate(()=>qa.level===69&&qa.target==='tube'&&qa.building.floor()==='@gallery69'))
 await p.keyboard.press('e')
 await p.waitForFunction(()=>qa.sliding)
 assert(await p.evaluate(()=>!qa.drink.gear.item.visible))
 await p.waitForFunction(()=>!qa.sliding)
 await wait()
 assert(await p.evaluate(()=>qa.level===68&&qa.drink.gear?.id===1&&qa.drink.gear.item.visible))
 assert.deepEqual(errors,[])
 console.log('PASS: stairs, bridge, slide, cancellation, elevator, vacant 69F and held item')
}finally{
 await browser?.close()
 server.kill()
 await rm(tmp,{recursive:true,force:true})
}