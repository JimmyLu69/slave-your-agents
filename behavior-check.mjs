import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdtemp,rm,mkdir,writeFile} from 'node:fs/promises'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {spawn} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const listener=createServer().listen(0,'127.0.0.1')
await once(listener,'listening')
const port=listener.address().port
listener.close()
const tmp=await mkdtemp(join(tmpdir(),'office-behavior-'))
const dir=join(tmp,'Lighthouse')
await mkdir(dir)
const server=spawn(process.execPath,['fixture.mjs','--project='+dir],{env:{...process.env,SYA_PORT:port,SYA_ACTIVITY:'off'},windowsHide:true})
const output=process.env.SYA_SHOTS
let browser
try{
 await once(server.stdout,'data')
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 const p=await browser.newPage({viewport:{width:1380,height:880}})
 p.setDefaultTimeout(75000)
 const errors=[]
 p.on('pageerror',e=>{console.log(e.stack?.slice(0,460));errors.push(e.message)})
 p.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,400));console.log(errors.at(-1))}})
 await p.addInitScript(()=>{if(top===self){localStorage.officeTour='1';localStorage.officeQuality='2'}})
 await p.route('**/room.js',async r=>{
  const res=await r.fetch()
  await r.fulfill({response:res,body:(await res.text()).replace('taskBoard=taskPanel(data=>{',`
  window.qa={get board(){return taskBoard},scene,drink,cam,pool,drawRig,renderer,desks,T,staff,props,pause(){cancelAnimationFrame(frameHandle)}}
  taskBoard=taskPanel(data=>{`)})
 })
 await p.goto('http://127.0.0.1:'+port+'/')
 await p.waitForFunction(()=>window.qa?.board?.projects().length===1)
 const project=await p.evaluate(()=>qa.board.projects()[0])
 await p.route('**/activity',r=>r.fulfill({json:{agents:Array.from({length:4},(_,i)=>({
  id:'activity-'+i,provider:i%2?'Codex':'Claude',project,
  busy:true,status:'工作中',model:'test',title:'Lighthouse / Week 04'
 }))}}))
 await p.waitForFunction(()=>qa.board.all().length===4&&qa.drink.hasLead&&qa.staff.team.length===3)
 const {frames,checks}=await p.evaluate(shots=>{
  const {T,renderer,scene,cam,drawRig,drink,desks,staff}=qa
  qa.pause()
  const frames={},checks={}
  const V=T.Vector3,v=(...xyz)=>new V(...xyz)
  const render=renderer.render.bind(renderer)
  // Drive the real rigs at a fixed cadence, then render selected states.
  renderer.setPixelRatio(1)
  renderer.setSize(1400,910)
  const view=new T.PerspectiveCamera(44,1400/910,.011,90)
  const leader=drawRig.actor,d=desks[14],b=drawRig.member.joints
  const sign=d.reverse?-1:1
  const pos=j=>j.getWorldPosition(v())
  const shot=(name,from,at,fov=44)=>{
   if(!shots)return
   view.fov=fov;view.updateProjectionMatrix();view.position.copy(from)
   view.lookAt(at)
   qa.props.tick(0,.017,cam,2)
   drink.avatar.visible=false
   render(scene,view)
   frames[name]=renderer.domElement.toDataURL('image/jpeg',.965).split(',')[1]
  }
  cam.position.set(.4,1.54,-.21)
  cam.lookAt(v(0,1.18,-1.88))
  const tick=(t,dt)=>{
   renderer.render=()=>{}
   try{drawRig.render(renderer,cam,t,dt,false,false,true)}finally{renderer.render=render}
   leader.updateMatrixWorld(true)
   for(const m of staff.team)m.actor.updateMatrixWorld(true)
  }
  // Clear seat transfers before observing the next activity.
  for(let i=0;i<40;i++)tick(1+i*.1,.1)
  const pose=leader.userData.deskPose
  const stage=(name,n,t)=>{
   drink.workPhase=name
   for(let i=0;i<25;i++){
    pose.elapsed=n-.96+i/25
    tick(t-.96+i/25,1/25)
   }
   const bounds=[]
   for(const actor of [leader,...staff.team.map(m=>m.actor)]){
    actor.traverseVisible(m=>{
     if(!m.isSkinnedMesh)return
     const max=v(-999,-999,-999),min=v(999,999,999),q=v()
     for(let i=0;i<m.geometry.attributes.position.count;i+=3){
      m.getVertexPosition(i,q).applyMatrix4(m.matrixWorld)
      min.min(q);max.max(q)
     }
     if(max.distanceTo(min)>4)bounds.push([m.name,actor.id,min.toArray(),max.toArray()])
    })
   }
   const point=key=>pos(b['RightHand'+key]).toArray().map(x=>+x.toFixed(3))
   const item=pose.item
   checks[n]={bounds,faces:staff.team.map(m=>m.actor.userData.lip.mesh.userData.gaze.squint),kind:pose.habit,blend:pose.blend,stretch:pose.stretch,item:item?.visible?pos(item).toArray():null,drive:pose.drive,
    wrist:point(''),index:point('Index4'),middle:point('Middle4'),thumb:point('Thumb4'),pinky:point('Pinky4'),mouse:[d.mouse?.position.x,d.mouse?.position.z,d.mouseButton?.position.y]}
   if(item?.visible){
    const offsets={}
    for(const k of ['Index','Middle','Pinky','Thumb'])for(const i of [1,2,3,4]){
     const q=b['RightHand'+k+i]
     if(q)offsets[k+i]=item.worldToLocal(pos(q)).toArray().map(x=>Math.round(x*1000))
    }
    checks[n].offsets=offsets
   }
  }
  stage('read',3,8)
  shot('reading',v(.78,1.41,-2.19),v(.071,1.146,-1.73),48)
  shot('document',v(.38,1.48,-1.414),v(0,1.08,-1.917),47)
  stage('review',9,12.02)
  shot('mouse',v(.613,1.185,-1.986),v(.318,.848,-2.05),40)
  stage('code',48,14)
  shot('phone',v(.836,1.425,-2.172),v(.024,1.18,-1.62),48)
  shot('phone-side',v(.532,1.387,-1.79),v(.056,1.32,-1.66),53)
  stage('code',58,16)
  shot('stretch',v(1.24,1.582,-2.17),v(0,1.313,-1.63),52)
  stage('work',2,21.2+(67-d.pod.id*8.73)%67)
  checks.partner=staff.team.map(m=>({id:m.live,idx:m.d.index,kind:m.actor.userData.deskPose?.habit,side:m.actor.userData.deskPose?.side,phase:m.phase}))
  const partner=staff.team.find(m=>m.actor.userData.deskPose?.habit==='discuss')
  if(partner){
   shot('discuss',v(partner.d.x*.5,1.61,.755),v(partner.d.x*.5,1.08,-1.85),55)
   shot('discuss-side',v(partner.d.x*.5,1.66,-2.396),v(partner.d.x*.52,1.23,-1.62),98)
  }
  d.projectKey='unrelated-project'
  stage('work',4,72.3)
  checks.isolated=!pose.habit
  stage('wait',32,79)
  checks.released=!leader.children.some(o=>o.name.startsWith('desk-')&&o.visible)&&!pose.habit&&!d.mouseOwner
  return {frames,checks}
 },!!output)
 if(output){
  await mkdir(output,{recursive:true})
  for(const [file,data] of Object.entries(frames))await writeFile(join(output,file+'.jpg'),Buffer.from(data,'base64'))
 }
 for(const n of [2,3,9,32,48,58]){
  assert.deepEqual(checks[n].bounds,[])
  assert(checks[n].faces.every(x=>Number.isFinite(x)&&Math.abs(x)<1))
  assert(checks[n].index.every(Number.isFinite))
 }
 for(const finger of ['Index4','Middle4','Pinky4']){
  assert(checks[3].offsets[finger][2]<-6)
  assert(checks[48].offsets[finger][2]>=10)
 }
 assert(checks[3].offsets.Thumb4[2]>10)
 const {index,mouse:[x,z,y]}=checks[9]
 assert(y<.834)
 const delta=Math.hypot(index[0]-.328-x,index[1]-y-.018,index[2]+2.113-z)
 assert(delta<.008,'off-button by '+delta+' m')
 assert(checks.isolated)
 console.log('PASS paired desks, project isolation, grip and fingertip contact; button error (mm)',(delta*1e3).toFixed(2))
 assert.deepEqual(errors,[])
 assert.equal(checks[3].kind,'document')
 assert.equal(checks[9].kind,'mouse')
 assert.equal(checks[48].kind,'phone')
 assert(checks[58].stretch>.87)
 assert.equal(checks[2].kind,'discuss')
 assert.equal(checks.partner.filter(m=>m.kind==='discuss').length,1)
 assert(checks.released)
 console.log('PASS work habits on office rigs')
}finally{
 await browser?.close()
 server.kill()
 await rm(tmp,{recursive:true,force:true})
}
