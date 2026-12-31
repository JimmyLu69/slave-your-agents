// The probe exists only in the intercepted script, never in the shipped office.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {createServer} from 'node:net'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright-core'
import {viewMotion} from './view-input.js'

const motion=viewMotion()
const sample=(movementX,movementY=0,timeStamp=10)=>({movementX,movementY,timeStamp})
assert.equal(motion.read(sample(-735,300),true),null)
assert.equal(motion.read(sample(NaN,0),true),null)
assert.deepEqual(motion.read(sample(5,-3),true),{dx:5,dy:-3})
const batch=Array.from({length:40},(_,i)=>sample(12,-2,11+i))
batch.splice(20,0,sample(1800,550,31))
assert.deepEqual(motion.read({getCoalescedEvents:()=>batch},true),{dx:480,dy:-80})
assert.equal(motion.read(sample(200,0,500),true),null)
motion.reset({clientX:230,clientY:51})
assert.deepEqual(motion.read({clientX:221,clientY:54,movementX:998},false),{dx:-9,dy:3})
motion.reset()
assert.equal(motion.read({clientX:810,clientY:44},false),null)
console.log('PASS cursor warp rejection, coalesced fast motion, absolute fallback and re-entry')

const tmp=await mkdtemp(join(tmpdir(),'office-view-'))
const free=createServer().listen(0,'127.0.0.1')
await once(free,'listening')
const port=free.address().port
free.close();await once(free,'close')
const server=spawn(process.execPath,['server.mjs','--project='+tmp],{
 env:{...process.env,SYA_PORT:port,SYA_ACTIVITY:'off',SYA_PREVIEWS:'off'},windowsHide:true,stdio:['ignore','pipe','inherit']
})
let browser
try{
 await once(server.stdout,'data')
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 const p=await browser.newPage({viewport:{width:1280,height:760}})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.addInitScript(()=>{if(top===self){localStorage.officeTour='1';localStorage.officeQuality='0'}})
 await p.route('**/room.js',async r=>{
  const res=await r.fetch()
  await r.fulfill({response:res,body:(await res.text())+`
   window.viewTest={
    canvas,firstOrbit(x,y){lastMode='';this.move(x,y,4);thirdView(1/60)},
    read:()=>({yaw,pitch,orbit,drag:!!drag,locked,freeMouse,pending:!!lockRequest,ui:!!uiActive()}),
    move(dx,dy,buttons=0,x=440,y=330){
     const args={pointerId:1,isPrimary:true,pointerType:'mouse',clientX:x,clientY:y,buttons,bubbles:true,movementX:dx,movementY:dy}
     canvas.dispatchEvent(new PointerEvent('pointermove',args))
     canvas.dispatchEvent(new MouseEvent('mousemove',args))
    },
    headings(){
     const old=[cam.position.clone(),yaw,pitch,drink.third,drink.action,drink.kind,drink.stairs,drink.gear,drink.rise,orbit,elevation,drag]
     const sample=new T.Vector3(),cases={}
     const check=(key,angle)=>{
      const view=thirdView(1/60)
      const heading=view.getWorldDirection(sample)
      const delta=Math.atan2(-heading.x,-heading.z)-angle
      const error=Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)))
      cases[key]=Math.max(cases[key]||0,error*180/Math.PI)
     }
     drink.third=true;drink.gear=drink.kind=drink.stairs=null;drink.rise=0
     cam.position.set(-4.94,1.58,.45)
     drag=false;orbit=0
     for(const type of ['free','rest','lift','eat','wash','run','toilet','executive','drink','free']){
      drink.action=['free','drink'].includes(type)?null:{type,sit:1}
      drink.kind=type==='drink'?'water':null
      for(let i=0;i<36;i++)check(type,yaw=i*.18)
     }
     // Check an actual held orbit and the first second after release.
     drag={orbit:true};orbit=Math.PI;check('held',yaw)
     drag=false
     for(let i=0;i<60;i++)thirdView(1/60)
     check('released',yaw)
     orbit=0
     for(const d of [-1,1])for(let i=0;i<=16;i++){
      drink.stairs=stairs.at(i/16);drink.stairs.dir=d
      const p=drink.stairs.pos
      drink.rise=p.y;cam.position.set(p.x,p.y+1.58,p.z)
      for(let j=0;j<24;j++)check('stairs',yaw=p.yaw+j*Math.PI/12)
     }
     cam.position.copy(old[0])
     ;[,yaw,pitch,drink.third,drink.action,drink.kind,drink.stairs,drink.gear,drink.rise,orbit,elevation,drag]=old
     lastMode='';chaseReach=Infinity
     return cases
    },
    scan(){
     const old=[...cam.position.toArray(),yaw,pitch,drink.third]
     let turns=0,worst=0,vertical=0
     drink.third=true;orbit=0;elevation=.23
     const dir=new T.Vector3()
     for(const [x,z] of [[5.77,-7.81],[-4.94,.45],[.1,.42],[20.2,4],[14,-12],[6,-.6]]){
      if(!free(x,z,true))throw Error('Probe point no longer accessible '+x+' '+z)
      cam.position.set(x,1.58,z)
      let prev,tilt
      for(let i=0;i<=628;i++){
       yaw=(i-314)/100
       thirdView(1/60).getWorldDirection(dir)
       const a=Math.atan2(-dir.x,-dir.z),b=Math.asin(dir.y)
       if(i){
        worst=Math.max(worst,Math.abs(Math.atan2(Math.sin(a-prev),Math.cos(a-prev))))
        vertical=Math.max(vertical,Math.abs(b-tilt));turns++
       }
       prev=a;tilt=b
      }
     }
     cam.position.fromArray(old);yaw=old[3];pitch=old[4];drink.third=old[5]
     return {turns,worst,vertical}
    }
   }
  `})
 })
 await p.goto('http://127.0.0.1:'+port)
 await p.waitForFunction(()=>window.viewTest&&!viewTest.read().ui,null,{timeout:60000})
 const read=()=>p.evaluate(()=>viewTest.read())
 const near=(actual,wanted)=>assert(Math.abs(actual-wanted)<1e-6,actual+' != '+wanted)
 const still=(a,b)=>{near(a.yaw,b.yaw);near(a.pitch,b.pitch);near(a.orbit,b.orbit)}
 const start=await read()
 await p.mouse.click(227,290)
 await p.waitForFunction(()=>viewTest.read().locked)
 await p.mouse.move(235,294)
 const after=await read()
 near(after.yaw,start.yaw-8*.00235);near(after.pitch,start.pitch-4*.00235)
 await p.evaluate(()=>viewTest.move(1024,-601))
 still(after,await read())
 await p.keyboard.press('v')
 await p.mouse.down({button:'middle'})
 // Deliberately exercise the first frame between switching views and rendering.
 await p.evaluate(()=>{viewTest.firstOrbit(15,2)})
 const orbit=await read()
 near(orbit.orbit,-15*.007);near(orbit.yaw,after.yaw)
 await p.mouse.up({button:'middle'})
 await p.waitForFunction(()=>!viewTest.read().orbit,null,{timeout:6000})
 await p.keyboard.press('v')
 await p.keyboard.press('Tab')
 await p.waitForSelector('aside:not([hidden])')
 await p.waitForFunction(()=>!document.pointerLockElement)
 await p.keyboard.press('Escape')
 await p.mouse.move(430,340)
 await p.evaluate(()=>document.dispatchEvent(new Event('pointerlockerror')))
 still(after,await read())
 assert(!(await read()).freeMouse)
 console.log('PASS real lock, one turn per event, third-person orbit, Tab release and stale lock errors')

 // An ordinary drag turns the avatar. Only the middle button can
 // leave the character facing the viewer while it is held.
 await p.keyboard.press('v')
 await p.mouse.down({button:'right'})
 await p.mouse.move(440,350)
 const drag=await read()
 near(drag.yaw,after.yaw-10*.005);near(drag.pitch,after.pitch-10*.005);near(drag.orbit,0)
 await p.evaluate(()=>viewTest.move(74,0,0,514,350))
 assert(!(await read()).drag);still(drag,await read())
 await p.mouse.up({button:'right'})
 await p.keyboard.press('v')
 for(const type of ['lostpointercapture','pointercancel']){
  await p.mouse.down({button:'right'})
  assert((await read()).drag)
  await p.evaluate(type=>{
   viewTest.canvas.dispatchEvent(new PointerEvent(type,{pointerId:1,pointerType:'mouse',isPrimary:true}))
   viewTest.move(72,31,2)
  },type)
  assert(!(await read()).drag);still(drag,await read())
  await p.mouse.up({button:'right'})
 }
 console.log('PASS released buttons, lost capture and cancelled dragging')

 await p.evaluate(()=>viewTest.canvas.requestPointerLock=()=>Promise.reject(Error('denied')))
 await p.mouse.click(420,330)
 assert((await read()).freeMouse)
 await p.evaluate(()=>{viewTest.move(640,310,0,435,330);viewTest.move(900,0,0,440,330)})
 const fallback=await read()
 near(fallback.yaw,drag.yaw-5*.00235)
 // Move real focus into an iframe, as when entering a game on the game wall.
 await p.evaluate(()=>{
  const frame=document.createElement('iframe')
  document.body.append(frame)
  frame.contentWindow.focus()
  frame.remove();viewTest.canvas.focus()
  viewTest.move(765,300)
 })
 assert(!(await read()).freeMouse);still(fallback,await read())
 await p.evaluate(()=>viewTest.canvas.requestPointerLock=()=>new Promise((_,fail)=>window.rejectLock=fail))
 await p.mouse.click(425,330)
 assert((await read()).pending)
 await p.keyboard.press('m');await p.keyboard.press('Escape')
 await p.evaluate(()=>rejectLock(Error('late denial')))
 await p.mouse.move(472,351)
 const restored=await read()
 assert(!restored.freeMouse&&!restored.pending&&!restored.locked&&!restored.ui)
 still(fallback,restored)
 console.log('PASS denied lock, focus loss, map and late browser rejection')
 const headings=await p.evaluate(()=>viewTest.headings())
 console.log('Third-person heading error in degrees',headings)
 assert(headings.held>170&&headings.released<1)
 for(const [name,angle] of Object.entries(headings))if(name!=='held')assert(angle<50,name+' '+angle)
 const scan=await p.evaluate(()=>viewTest.scan())
 assert.equal(scan.turns,3768)
 assert(scan.worst<.01001&&scan.vertical<.12,JSON.stringify(scan))
 assert.deepEqual(errors,[])
 console.log('PASS camera near walls and desks',scan)
}finally{
 await browser?.close()
 if(server.exitCode===null){const done=once(server,'exit');server.kill();await done}
 await rm(tmp,{recursive:true,force:true,maxRetries:3})
}
