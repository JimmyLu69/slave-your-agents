// Isolated local workers, a real WebGL scene and a fixed clock for the long desk transitions.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,rm} from 'node:fs/promises'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {spawn} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const root=await mkdtemp(join(tmpdir(),'office-life-check-'))
const dirs=['HarborGame','PaperDesign','BridgeSDK'].map(s=>join(root,s))
for(const dir of dirs)await mkdir(dir)
const free=createServer().listen(0,'127.0.0.1')
await once(free,'listening')
const port=free.address().port
free.close()
const server=spawn(process.execPath,['fixture.mjs',...dirs.map(dir=>'--project='+dir)],{env:{...process.env,SYA_ACTIVITY:'off',SYA_PORT:port},windowsHide:true,stdio:['ignore','pipe','inherit']})
let p,browser
try{
 await once(server.stdout,'data')
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 p=await browser.newPage({viewport:{width:1280,height:800}})
 const errors=[]
 p.on('pageerror',e=>{console.error(e.stack?.slice(0,430));errors.push(e.message)})
 p.on('console',m=>{if(m.type()==='error'&&/GL_INVALID|VALIDATE_STATUS|Shader Error/.test(m.text()))errors.push(m.text().slice(0,200))})
 p.setDefaultTimeout(70000)
 await p.route('**/room.js',async r=>{
  const res=await r.fetch()
  await r.fulfill({response:res,body:(await res.text()).replace('taskBoard=taskPanel(data=>{',`
  window.qa={staff,drawRig,cam,scene,life,drink,desks,renderer,fixed,get board(){return taskBoard},freeze(){
   cancelAnimationFrame(frameHandle);cam.position.set(13.02,1.53,.63);cam.lookAt(14.51,.95,3.5);cam.updateMatrixWorld()
   this.frame=performance.now()/1000
  },step(n,dt=1/30){
   for(let i=0;i<n;i++){
    for(const door of drink.liftDoors)door.move(dt)
    drawRig.transitFrame(cam,this.frame+=dt,dt,busy,'test')
   }
  },draw(){roomVisibility(cam);updateSeats(cam);hardware.update(cam,0);renderer.render(scene,cam)},setStyle(id,value){
   if(value)deskPrefs[id]=value;else delete deskPrefs[id]
   refreshDesks()
  }}
  taskBoard=taskPanel(data=>{`)})
 })
 await p.goto('http://127.0.0.1:'+port+'/')
 await p.waitForFunction(()=>window.qa?.board?.connected()&&qa.board.projects().length===3)
 await p.click('#enterOffice')
 await p.evaluate(()=>qa.freeze())
 const snap=async name=>{
  if(process.env.SYA_TEST_SHOTS){
   await p.evaluate(()=>qa.draw())
   await p.screenshot({path:join(process.env.SYA_TEST_SHOTS,'life-'+name+'.jpg'),quality:90})
  }
 }
 const hire=async i=>{
  const id=await p.evaluate(i=>qa.board.hire(qa.board.projects()[i].key,'Codex','Member '+i,'','long'),i)
  await p.waitForFunction(id=>qa.board.get(id)?.canSteer,id)
  return id
 }
 const first=await hire(0),second=await hire(1),third=await hire(2)
 const tick=n=>p.evaluate(n=>qa.step(n),n)
 assert.equal(await p.evaluate(()=>qa.staff.arrivals.size),3)
 await tick(24)
 await snap('arrival')
 assert(await p.evaluate(()=>qa.drink.liftDoors.every(d=>d.t>.9)&&qa.drink.lead.z>2.5))
 const result=await p.evaluate(()=>{
  let threshold=false,maxStep=0,previous
  const crossings=new Set()
  for(let i=0;i<1800&&qa.staff.arrivals.size;i++){
   const passenger=qa.drink.doorPassenger
   const at=passenger?.m?.at||qa.drawRig.at
   // At high FPS a passenger can spend multiple frames clearing the sill.
   const crossing=passenger&&at.z<2.1&&at.z>1.75
   if(crossing&&at.z<1.88)crossings.add(passenger.id)
   qa.step(1,crossing?1/120:1/[24,30,60,45][i%4])
   if(crossing&&qa.drink.doorPassenger!==passenger&&at.z>1.755)throw Error('lift closed before lobby')
   const q=qa.drink.lead
   if(previous)maxStep=Math.max(maxStep,q.distanceTo(previous))
   previous=q.clone()
   if(q.z<2&&q.x>13)threshold=true
  }
  return {threshold,maxStep,crossings:crossings.size,waiting:qa.staff.arrivals.size,lead:qa.drawRig.status,door:qa.drink.liftDoors[0].open,
   members:qa.staff.team.map(m=>({phase:m.phase,position:m.at.toArray(),goal:m.home.toArray()}))}
 })
 assert(result.crossings===3&&result.threshold&&result.maxStep<.15&&!result.waiting&&!result.door&&result.lead==='在岗'&&result.members.every(m=>m.phase==='work'),JSON.stringify(result))
 console.log('PASS 06 staggered arrival (24–120 FPS), lift door, foot travel and seating for three sessions')
 const styles=await p.evaluate(()=>{
  const active=qa.desks.filter(d=>d.real||d.occupant)
  const current=active.map(d=>d.finish).sort()
  qa.setStyle(14,'walnut')
  const chosen=qa.fixed.finish
  qa.setStyle(14,'')
  return {current,chosen,restored:qa.fixed.finish}
 })
 assert.deepEqual(styles,{current:['ink','oak','snow'],chosen:'walnut',restored:'ink'})
 const seen=await p.evaluate(id=>{
  const {fixed:d,cam,life,scene}=qa
  cam.position.set(d.x+.25,1.55,d.z+1.09);cam.lookAt(d.x-.4,.81,d.z+.17);cam.updateMatrixWorld()
  const time=qa.board.get(id).hiredAt||Date.now(),count=k=>scene.getObjectByName('Office / '+k)?.count||0
  const tick=t=>{life.tick(cam,2,1,0,time+t);return ['game','design','code','pages','coffee','note','phone'].map(count)}
  const early=tick(0),later=tick(77000),final=tick(260000)
  life.preference(id,{prop:'none'})
  const none=tick(260100)
  life.preference(id,{prop:'auto'})
  const restored=tick(260200)
  const visible=Object.fromEntries(['game','design','code'].map((kind,i)=>{
   const s=qa.desks.find(d=>d.finish===['ink','snow','oak'][i]&&(d.real||d.occupant))
   cam.position.set(s.x,1.6,s.z+(s.reverse?-1:1));cam.lookAt(s.x,.85,s.z);cam.updateMatrixWorld()
   return [kind,tick(260500+i*200)[i]]
  }))
  cam.position.set(d.x-1.07,1.4,d.z+.55);cam.lookAt(d.x-.43,.83,d.z+.085);cam.updateMatrixWorld()
  tick(261100)
  return {early,later,final,none,restored,visible}
 },first)
 assert(seen.early[0]&&seen.early.slice(3).every(n=>n===0),JSON.stringify(seen))
 assert(seen.later[3]&&Object.values(seen.visible).every(n=>n>=1)&&seen.final.slice(3).every(n=>n>=1)&&!seen.none[0]&&seen.restored[0],JSON.stringify(seen))
 console.log('PASS 08/09 project-driven desks, manual overrides, papers, cups, notes and personal objects')
 await snap('desk')
 const light=await p.evaluate(()=>{
  const {life,cam}=qa,z=life.zones[4],other=life.zones[0]
  let time=Date.now()+280000
  function tick(day){
   for(let i=0;i<25;i++)life.tick(cam,2,day,0,time+=300)
   return [z.people,z.power,z.material.color.b,other.power]
  }
  const day=tick(1),night=tick(0)
  cam.position.set(0,1.58,8);const south=tick(0)
  return {day,night,south,lamp:life.zones[12].lamp.intensity,unlit:life.zones[10].lamp.intensity}
 })
 assert(light.day[0]===4&&light.day[1]>light.day[3]&&light.day[2]!==light.night[2]&&light.lamp>light.unlit&&light.south[0]===3,JSON.stringify(light))
 console.log('PASS 10 day/night tint, occupied pods and vacancy dimming without new point lights')
 await p.evaluate(id=>qa.board.send('stop',id),third)
 await p.waitForFunction(id=>!qa.board.get(id).busy,third)
 await p.evaluate(id=>qa.board.send('close',id),third)
 await p.waitForFunction(id=>!qa.board.get(id),third)
 const pack=await p.evaluate(()=>{
  const e=qa.staff.commuters[0]
  if(!e)return {}
  qa.cam.position.set(e.start.x+1.18,1.66,e.start.z+1.24);qa.cam.lookAt(e.start.x,1,e.start.z);qa.cam.updateMatrixWorld()
  qa.step(8)
  const pos=e.folder.position.clone()
  qa.step(13)
  const knee=e.j.LeftLeg.getWorldPosition(e.start.clone())
  const kneeForward=(knee.z-e.start.z)*(e.desk?.reverse?1:-1)
  return {folder:e.folder.position.distanceTo(pos),box:e.box.visible,desk:!!e.desk,seated:e.body.position.distanceTo(e.start)<.1,kneeForward}
 })
 assert(pack.box&&pack.folder>.1&&pack.desk&&pack.seated&&pack.kneeForward>.28,JSON.stringify(pack))
 await snap('packing')
 const left=await p.evaluate(()=>{
  const e=qa.staff.commuters[0]
  qa.cam.position.set(13.02,1.53,.63);qa.cam.lookAt(14.51,.95,3.5);qa.cam.updateMatrixWorld()
  for(let i=0;i<1000&&qa.staff.commuters.length;i++)qa.step(1)
  return e.boarding&&!e.body.parent&&!e.folder.parent&&!e.box.parent&&qa.board.all().length===2
 })
 assert(left)
 console.log('PASS 06 ordinary close, pack belongings, board and clean up')
 let agents=[await p.evaluate(()=>({id:'other',provider:'Codex',busy:true,status:'工作中',project:qa.board.projects()[1],startedAt:Date.now()}))]
 await p.route('**/activity',r=>r.fulfill({json:{agents}}))
 await p.waitForFunction(()=>qa.staff.arrivals.has('other'))
 const joined=await p.evaluate(()=>{
  for(let i=0;i<1200&&qa.staff.arrivals.has('other');i++)qa.step(1)
  const m=qa.staff.team.find(m=>m.live==='other')
  return {phase:m?.phase,remaining:m?.path.length,position:m?.at.toArray(),goal:m?.home.toArray()}
 })
 assert.equal(joined.phase,'work',JSON.stringify(joined))
 agents=[]
 await p.waitForFunction(()=>qa.staff.commuters.some(e=>e.id==='other'))
 console.log('PASS 06 newly detected external session and confirmed disappearance')
 assert.deepEqual(errors,[])
}finally{
 await browser?.close();server.kill()
 await rm(root,{recursive:true,force:true,maxRetries:5})
}
