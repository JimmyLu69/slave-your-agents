import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdtemp,rm,mkdir,writeFile} from 'node:fs/promises'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {spawn} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const free=createServer().listen(0,'127.0.0.1')
await once(free,'listening')
const port=free.address().port
free.close()
const tmp=await mkdtemp(join(tmpdir(),'office-portrait-'))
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
 p.on('console',msg=>{
  if(msg.type()==='error'&&/Shader Error|VALIDATE_STATUS|GL_INVALID_OPERATION/.test(msg.text()))errors.push(msg.text().slice(0,2300))
 })
 p.on('pageerror',e=>{console.log(e.stack?.slice(0,300));errors.push(e)})
 p.on('response',r=>{if(r.status()>=400)console.log(r.status(),r.url())})
 await p.route('**/room.js',async r=>{
  const res=await r.fetch()
  await r.fulfill({response:res,body:(await res.text()).replace('taskBoard=taskPanel(data=>{','window.qa={T,renderer,drink,cam,drawRig,scene,pause(){cancelAnimationFrame(frameHandle)}};taskBoard=taskPanel(data=>{')})
 })
 await p.route('**/rig.js',async r=>{
  const res=await r.fetch()
  await r.fulfill({response:res,body:(await res.text()).replace('alex.visible=!!drink.hasLead','alex.visible=true').replace('staff.update(t,dt,cam)','if(window.qa){Object.assign(window.qa,{pose,b,legs,takes,gait,locomotion,balance,rest,desk:desks[14],serveArm,cup,poseForearms});return}')})
 })
 await p.goto('http://127.0.0.1:'+port+'/')
 const ready=()=>p.waitForFunction(()=>window.qa&&document.querySelector('#workspace').options.length===2,null,{timeout:60000})
 await ready()

 // Run only the display rig. No connected session is needed or controlled.
 const {frames,results}=await p.evaluate(()=>{
  const {T,renderer,scene,cam,drawRig}=qa,actor=drawRig.actor,head=actor.userData.lip.mesh
  qa.pause()
  const v=(...xyz)=>new T.Vector3(...xyz)
  const view=new T.PerspectiveCamera(31,1,.004,65),frames={}
  renderer.setPixelRatio(1)
  renderer.setSize(640,640)
  const frame=t=>{
   drawRig.render(renderer,cam,t,1/30,false,false,true)
   actor.visible=true
   actor.userData.detail(.5,2)
   actor.userData.lip.cards.visible=true
   actor.updateMatrixWorld(true)
   head.userData.animate(t,false,.5,qa.pose,cam)
  }
  qa.drink.workPhase='code'
  frame(0)
  cam.position.copy(head.localToWorld(v(140,10,570)))
  let strokes=0
  qa.pose.elapsed=2
  for(let i=1;i<=45;i++){
   frame(i/30)
   if(qa.desk.keyboard.active){
    const {active,caps,depth,travel}=qa.desk.keyboard
    if(!Number.isFinite(caps.instanceMatrix.array[16*active.i+13])||depth<=0||depth>travel)throw Error('Invalid key travel')
    strokes++
   }
  }
  const snap=(name,from,to)=>{
   view.position.copy(from)
   view.lookAt(to)
   renderer.render(scene,view)
   frames[name]=renderer.domElement.toDataURL('image/jpeg',.95).split(',')[1]
  }
  const front=()=>head.localToWorld(v(174,40,605))
  for(let i=0;i<16;i++)head.userData.animate(1.51+i*.02,true,.5,qa.pose,cam)
  snap('face',front(),head.localToWorld(v(0,-5,0)))
  const hand=actor.getObjectByName('RightHand')||actor.getObjectsByProperty('isBone',true).find(o=>o.name.endsWith('RightHand'))
  const tip=actor.getObjectByName('RightHandMiddle4').getWorldPosition(v())
  const point=hand.getWorldPosition(v()).lerp(tip,.63)
  const elbow=qa.b.RightForeArm.getWorldPosition(v())
  snap('arm',elbow.clone().add(v(.435,.424,.119)),elbow)
  snap('hands',point.clone().add(v(-.192,.37,.053)),point)
  qa.pose.elapsed=39.85
  for(let i=46;i<=85;i++)frame(i/30)
  const index=actor.getObjectByName('RightHandIndex4')
  const delta=actor.userData.portrait.worldToLocal(index.getWorldPosition(v()))
  if(!Number.isFinite(delta.length())||delta.distanceTo(v(-.051,.109,.098))>.016||head.userData.gaze.blink<.94||qa.pose.drive>.01)throw Error('Eye touch or blink out of sync')
  if(qa.pose.rub<.97)throw Error('Rest gesture missing')
  snap('side',head.localToWorld(v(-627,0,45)),head.localToWorld(v(0,-45,0)))
  snap('rub',head.localToWorld(v(-350,0,662)),head.localToWorld(v(0,-45,0)))
  actor.userData.style({frames:'on'})
  frame(86/30)
  const glasses=actor.userData.portrait.worldToLocal(index.getWorldPosition(v()))
  if(glasses.y<.125)throw Error('Temple gesture overlaps the glasses')
  for(const finger of ['Index','Middle','Ring','Pinky']){
   for(const n of [2,3,4]){
    const p=actor.userData.portrait.worldToLocal(qa.b['RightHand'+finger+n].getWorldPosition(v()))
    if(p.x>-.07&&p.y>.077&&p.y<.13&&p.z<.11)throw Error('Lens overlap: '+finger+n+' '+p.toArray())
   }
  }
  snap('frames',head.localToWorld(v(-368,0,721)),head.localToWorld(v(0,-45,0)))
  actor.userData.style({})
  for(let i=87;i<=158;i++)frame(i/30)
  if(qa.pose.rub>.01)throw Error('Did not resume work after blink')
  if(qa.pose.fatigue<=0||!actor.userData.folds.toArray().every(Number.isFinite))throw Error('Missing posture response')
  actor.userData.physics={dir:v(.4,0,-.6),age:0,force:.9}
  let startled=false
  for(let i=159;i<207;i++){
   frame(i/30)
   if(qa.pose.shock>.9&&head.userData.gaze.blink>.9)startled=true
  }
  if(!startled||actor.userData.physics||qa.pose.shock)throw Error('Flinch did not recover')
  const {b,legs,takes,gait,locomotion,balance,rest,serveArm,cup,poseForearms}=qa
  const pos=o=>o.getWorldPosition(v())
  const axis=v(0,1,0)
  let planted=0,slip=0,previous=[]
  for(let i=0;i<220;i++){
   const dt=1/60,ds=(i<90?1.3:3.4)*dt
   const yaw=Math.min(1.36,Math.max(0,i-130)*.027)
   const local=x=>x.applyAxisAngle(axis,yaw)
   actor.rotation.y=yaw
   const g=gait(actor,legs,takes,ds,dt)
   actor.position.add(local(v(0,0,ds)))
   actor.position.y=legs.ground+g.bob
   for(const key of ['Spine1','Neck'])b[key].quaternion.copy(rest[key])
   balance(b,rest,g,local,0)
   locomotion(actor,b,legs,g,0)
   for(const [k,f] of g.feet.entries()){
    const ankle=pos(k?b.RightFoot:b.LeftFoot)
    if(!Number.isFinite(ankle.length())||Math.abs(f.pivot)>.431)throw Error('Invalid foot solve')
    const flat=g.weight===1&&f.planted&&Math.abs(f.roll)<.001
    if(flat&&previous[k]){
     slip=Math.max(slip,Math.hypot(ankle.x-previous[k].x,ankle.z-previous[k].z))
     planted++
    }
    previous[k]=flat?ankle:null
   }
  }
  actor.position.set(0,.004,1.5)
  actor.rotation.y=0
  cup.visible=true
  cup.position.copy(pos(b.RightArm)).add(v(.02,-.15,.32))
  cup.pour('water',.8,6)
  for(const scale of [.64,.78]){
   cup.scale.set(scale,1,scale)
   serveArm(actor,n=>b['Right'+n],cup,{approach:0,reach:1})
   poseForearms(b)
   actor.updateMatrixWorld(true)
   if(!Number.isFinite(pos(index).length())||pos(index).distanceTo(cup.position)>.13)throw Error('Grip missed cup')
   if(scale===.64)snap('cup',cup.position.clone().add(v(-.29,.21,.37)),cup.position)
  }
  const boss=qa.drink.avatar,skin=boss.getObjectByName('MI_Face')
  for(let o=skin;o;o=o.parent)o.visible=true
  actor.visible=false;cup.visible=false
  boss.position.set(0,0,3)
  boss.rotation.y=0
  boss.updateMatrixWorld(true)
  const target=skin.getWorldPosition(v())
  snap('boss',target.clone().add(v(.16,.02,.65)),target)
  return {frames,results:{strokes,planted,slip}}
 })
 if(process.env.SYA_TEST_SHOTS)for(const [name,data] of Object.entries(frames)){
  await writeFile(join(process.env.SYA_TEST_SHOTS,'ui-'+name+'.jpg'),Buffer.from(data,'base64'))
 }
 console.log(results)
 assert(results.planted>20&&results.slip<.005)
 assert(results.strokes>0)
 assert.equal(errors.length,0,errors.join('\n'))
 console.log('PASS: '+Object.keys(frames).join(', '))
}finally{
 server.kill()
 await browser?.close()
 await rm(tmp,{recursive:true,force:true,maxRetries:8})
}
