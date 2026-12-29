// Real WebGL, local fixture processes and a deterministic clock for long routes.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,rm} from 'node:fs/promises'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {spawn} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {morale} from './company.js'
const startedAt=Date.UTC(2026,11,30)
const backwards=morale({busy:true,startedAt},Date.UTC(2026,5,2))
assert.deepEqual(backwards,morale({busy:true,startedAt},startedAt))
assert.equal(morale({busy:true,startedAt},startedAt+45*60000).tension,1)
const root=await mkdtemp(join(tmpdir(),'office-rhythm-check-'))
const dirs=['Harbor','Paper','Bridge'].map(s=>join(root,s))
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
  window.qa={staff,drawRig,cam,life,drink,hemi,daylight,atrium,reportPad,toggleMeeting,leaveMeeting,
  get meeting(){return meeting},get building(){return building},get visit(){return visit},
  get rhythm(){return rhythm},get board(){return taskBoard},freeze(){
   cancelAnimationFrame(frameHandle);cam.position.set(0,1.58,2.41);yaw=0;cam.lookAt(0,1.24,1);cam.updateMatrixWorld()
   this.frame=performance.now()/1000
  },step(n,dt=1/30){
   for(let i=0;i<n;i++){
    for(const door of drink.liftDoors)door.move(dt)
    visitors(this.frame*1000)
    tickMeeting(this.frame*1000)
    drink.camera=gatheringCamera()
    drawRig.transitFrame(drink.camera||cam,this.frame+=dt,dt,busy,'test')
   }
  },async lighting(hour){
   const date=new Date(2026,5,2,hour)
   while(loadingView)await new Promise(done=>setTimeout(done,20))
   await updateView(date);daylight(date);officeLight()
   cam.position.set(3.66,1.66,.12);cam.lookAt(-.76,1.38,-4.08);cam.updateMatrixWorld()
   this.stamp??=Date.now()+90000
   for(let i=0;i<30;i++)life.tick(cam,2,dayLevel,0,this.stamp+=310,rhythm)
   this.step(2)
   return staff.team.filter(m=>m.actor.visible).map(m=>({
    height:m.joints.Head.getWorldPosition(m.at.clone()).y,
    tension:m.actor.userData.deskPose.tension
   }))
  },draw(){
   const eye=drink.camera||cam
   updateLocation(this.frame*1000)
   if(meeting)document.querySelector('#prompt').hidden=true
   atrium.visibleFrom(eye);roomVisibility(eye);updateSeats(eye);hardware.update(eye,0);renderer.render(scene,eye)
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
   await p.screenshot({path:join(process.env.SYA_TEST_SHOTS,'rhythm-'+name+'.jpg'),quality:90})
  }
 }
 const run=async (i,text)=>{
  const id=await p.evaluate(([i,text])=>qa.board.hire(qa.board.projects()[i].key,'Codex','Member '+i,'',text),[i,text])
  await p.waitForFunction(([id,text])=>text==='long'?qa.board.get(id)?.busy:qa.board.get(id)?.status==='已完成',[id,text])
  return id
 }
 const first=await run(0,'monitor-check')
 const details=await p.evaluate(id=>{
  qa.drink.reportQueue=[id]
  for(let i=0;i<1700&&!qa.drink.arrival;i++)qa.step(1)
  qa.step(40)
  const {root,holder}=qa.reportPad
  if(!holder)return {phase:qa.drawRig.status,queue:qa.drink.reportQueue,location:qa.drawRig.at,visit:qa.visit?.met}
  const from=qa.drawRig.member.joints
  const hands=['Left','Right'].map(side=>root.worldToLocal(from[side+'HandMiddle1'].getWorldPosition(root.position.clone())).toArray())
  return {ok:qa.drink.arrival&&root.visible&&holder===qa.drawRig.actor,hands,image:qa.board.get(id)?.delivery?.image?.url}
 },first)
 assert(details.ok&&details.image,JSON.stringify(details))
 assert(details.hands.every(([x,y,z],i)=>Math.abs(x-(i?-.152:.152))<.016&&Math.abs(y)<.105&&Math.abs(z)<.014),JSON.stringify(details))
 await p.waitForFunction(()=>{
  const g=qa.reportPad.face.map.image.getContext('2d')
  return g.getImageData(227,407,1,1).data[0]!==250
 })
 await snap('tablet')
 await p.evaluate(()=>{
  qa.cam.position.z-=.43;qa.cam.position.y=1.39
  qa.cam.lookAt(qa.reportPad.root.position);qa.cam.updateMatrixWorld()
 })
 await snap('tablet-detail')
 await p.evaluate(()=>{
  qa.drink.reporter=null;qa.step(1)
 })
 assert(await p.evaluate(()=>!qa.reportPad.root.visible&&!qa.reportPad.holder))
 console.log('PASS 08 delivered image, response and hand-held tablet cleared on dismissal')
 const second=await run(1,'long'),third=await run(2,'long')
 const profiles=await p.evaluate(()=>{
  qa.step(1200)
  const active=qa.life.zones[4],dining=qa.life.zones.find(z=>z.lamp&&z.x===-16),coffee=qa.life.zones.find(z=>z.lamp&&z.x===-8)
  let stamp=Date.now()
  return [8,12,16,20,2].map(hour=>{
   const date=new Date(2026,5,2,hour)
   qa.daylight(date)
   for(let i=0;i<30;i++)qa.life.tick(qa.cam,2,hour<18&&hour>5?1:0,0,stamp+=310,qa.rhythm)
   return {street:qa.rhythm.street,warm:active.material.color.r,coffee:coffee.lamp.intensity,dining:dining.lamp.intensity,ambient:qa.hemi.intensity}
  })
 })
 const [morning,lunch,day,late,night]=profiles
 assert(morning.street>day.street&&morning.coffee>day.coffee&&lunch.dining>day.dining&&late.warm>night.warm&&night.street<day.street&&night.ambient<late.ambient)
 if(process.env.SYA_TEST_SHOTS)for(const [hour,name] of [[8,'morning'],[12,'lunch'],[20,'late'],[2,'night']]){
  await p.clock.setFixedTime(new Date(2026,5,2,hour))
  const poses=await p.evaluate(h=>qa.lighting(h),hour)
  assert(poses.length&&poses.every(m=>m.height>.93&&m.height<1.92&&Math.abs(m.tension)<=1),JSON.stringify(poses))
  await snap(name)
 }
 console.log('PASS 10 local breakfast, lunch, overtime and quiet hours')
 const trip=await p.evaluate(()=>{
  const {board,staff,building}=qa
  const all=board.all().map(t=>t.id)
  const go=building.cross(69)
  qa.toggleMeeting()
  const j=[...qa.meeting.guests.values()]
  return {go,ids:qa.meeting.ids,all,routes:j.map(j=>[j.id,j.home,j.queue.map(q=>q.kind)])}
 })
 assert.deepEqual(new Set(trip.all),new Set([first,second,third]))
 assert(trip.go&&trip.ids.length===3&&new Set(trip.ids).size===3&&trip.routes.length===2)
 assert(trip.routes.some(a=>a[2].includes('stairs'))&&trip.routes.some(a=>a[2].includes('lift')),JSON.stringify(trip))
 const travel=async(kind,progress)=>{
  const reached=await p.evaluate(([kind,progress])=>{
   for(let i=0;i<500&&qa.meeting.gathering;i++){
    qa.step(1)
    const current=[...qa.meeting.guests.values()].find(j=>j.pose?.kind===kind&&j.pose.u>=progress&&j.rig.actor.visible)
    if(current)return {home:current.home,kind:current.pose.kind,floor:current.pose.floor,visible:current.rig.actor.visible}
   }
   return [...qa.meeting.guests.values()].map(j=>[j.id,j.history,j.pose?.kind])
  },[kind,progress])
  assert(reached.visible&&reached.floor>69&&reached.floor<reached.home,JSON.stringify(reached))
  await snap(kind)
 }
 await travel('lift',.54)
 await travel('stairs',.59)
 const assembled=await p.evaluate(()=>{
  for(let i=0;i<1100&&qa.meeting.gathering;i++)qa.step(1)
  qa.cam.lookAt(54,1,0);qa.cam.updateMatrixWorld()
  qa.step(65)
  return [...qa.meeting.guests.values()].map(j=>({seated:j.meeting.sit,visible:j.rig.actor.visible,route:j.history,x:j.rig.actor.position.x,goal:j.meeting.at.x}))
 })
 assert(assembled.every(a=>a.seated===1&&a.visible&&a.route.includes('walk')&&a.x===a.goal),JSON.stringify(assembled))
 await snap('meeting')
 await p.evaluate(()=>{qa.leaveMeeting();qa.step(1)})
 assert(await p.evaluate(()=>!qa.drink.traffic.jobs.size&&qa.board.all().length===3&&qa.atrium.level===69&&!qa.staff.team.length))
 await p.evaluate(()=>{qa.toggleMeeting();qa.step(20)})
 await p.keyboard.press('Escape')
 assert(await p.evaluate(()=>!qa.meeting.gathering&&[...qa.meeting.guests.values()].every(g=>g.seated)))
 await p.evaluate(()=>{qa.leaveMeeting();qa.step(1)})
 // Now call a single other team from above. Closing the meeting during
 // stair ascent should immediately return the view without sending commands.
 const ascent=await p.evaluate(id=>{
  const active=qa.building.cross(71)
  qa.toggleMeeting(new Set([id]),'Paper')
  const j=qa.meeting.guests.get(id)
  for(let i=0;i<400&&j?.pose?.kind!=='stairs';i++)qa.step(1)
  qa.step(102)
  const result={active,visible:j?.rig.actor.visible,at:j?.pose?.floor,kind:j?.pose?.kind,count:qa.meeting.count}
  qa.leaveMeeting();qa.step(1)
  return {...result,trips:qa.drink.traffic.jobs.size}
 },second)
 assert(ascent.active&&ascent.visible&&ascent.kind==='stairs'&&ascent.count===1&&ascent.at>70&&ascent.at<71&&!ascent.trips,JSON.stringify(ascent))
 console.log('PASS 09 session IDs across three floors, stairs both ways, lift, assigned seats, skip and dismissal')
 // A new document captures the actual protection setting on import. Guard
 // even against a stray unredacted object, without using any real data.
 const privacy=await browser.newPage()
 await privacy.route('**/private-fixture',r=>r.fulfill({body:'<!doctype html>',contentType:'text/html'}))
 await privacy.goto('http://127.0.0.1:'+port+'/private-fixture')
 const masked=await privacy.evaluate(async()=>{
  localStorage.officeRecording='1'
  const {deliveryTablet}=await import('/office-life.js')
  const calls=[]
  const pad=deliveryTablet({scene:{add(){}},mesh(){},box(){},panel(){
   return {map:{image:document.createElement('canvas')}}
  }})
  pad.face.map.image.getContext('2d').fillText=s=>calls.push(s)
  pad.offer({},{status:'已完成',provider:'Codex',project:{name:'PRIVATE'},answer:'secret'},'待验收')
  return calls
 })
 assert.deepEqual(masked,['Codex','待验收'])
 await privacy.close()
 console.log('PASS 08 recording mode does not paint delivery content')
 assert.deepEqual(errors,[])
}finally{
 await browser?.close();server.kill()
 await rm(root,{recursive:true,force:true,maxRetries:5})
}
