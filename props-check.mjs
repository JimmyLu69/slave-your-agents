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
const tmp=await mkdtemp(join(tmpdir(),'office-props-'))
const dirs=['Maple','Harbor','Clay'].map(name=>join(tmp,name))
for(const dir of dirs)await mkdir(dir)
const server=spawn(process.execPath,['fixture.mjs',...dirs.map(path=>'--project='+path)],{env:{...process.env,SYA_PORT:port,SYA_ACTIVITY:'off'},windowsHide:true})
const output=process.env.SYA_SHOTS
let browser
try{
 await once(server.stdout,'data')
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 const p=await browser.newPage({viewport:{width:output?1560:1096,height:output?960:700}})
 p.setDefaultTimeout(30000)
 const errors=[]
 p.on('pageerror',e=>{console.log(e.stack?.slice(0,460));errors.push(e.message)})
 p.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,400));console.log(errors.at(-1))}})
 await p.addInitScript(()=>{if(top===self){localStorage.officeTour='1';localStorage.officeQuality='2'}})
 await p.route('**/room.js',async r=>{
  const res=await r.fetch()
  await r.fulfill({response:res,body:(await res.text()).replace('taskBoard=taskPanel(data=>{',`
  window.qa={get building(){return building},get board(){return taskBoard},get sliding(){return !!transit},get frame(){return renderer.info.render.frame},get level(){return atrium.level},get y(){return cam.position.y},get x(){return cam.position.x},get z(){return cam.position.z},get target(){return target?.name},get calls(){return renderer.info.render.calls},get staff(){return staff.team},scene,free,drink,cam,desks,hardware,props,trace,hitResult,renderer,setQuality,turn(a,h){yaw=a;pitch=h},orbit(a){orbit=a},
   bat(id){
    const d=desks[id],screen=d.displays.find(m=>m.screen.position.x>d.x+.6)
    useGear()
    const direction=screen.screen.position.clone().sub(cam.position).normalize()
    drink.limitSwing(cam.position.clone().addScaledVector(direction,.65),direction,true,.47)
    const cracked=props.broken.has(screen)
    stow()
    return cracked
   },view(x,z,a,h){cam.position.set(x,1.58,z);yaw=a;pitch=h},go(n){routeButtons[n].click()}}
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
 const key=k=>p.keyboard.press(k)
 const look=async (id,x=0,z=2.06,a=0,h=-.216)=>{
  await p.evaluate(([i,x,z,a,h])=>{
   const d=qa.desks[i],s=d.reverse?-1:1
   qa.view(d.x+s*x,d.z+s*z,a+(s===1?0:Math.PI),h)
  },[id,x,z,a,h])
  await wait()
 }
 const fire=async (id,part)=>p.evaluate(([id,part])=>{
  const d=qa.desks[id]
  const q=part==='monitor'?d.mainDisplay.position.clone():part==='case'?d.caseUnit.bounds.center.clone():d.mainDisplay.position.clone().set(d.x,.73,d.z+.93)
  const ray=q.clone().sub(qa.cam.position).normalize()
  const hit=qa.trace(qa.cam.position,ray,6)
  qa.hitResult(hit,true)
  return [hit?.object?.name,hit?.point?.toArray(),qa.props.broken.size,qa.props.smoke.size,qa.props.fallen.size]
 },[id,part])
 const d=16
 assert.deepEqual(errors,[])
 await look(d,.39,2.22,.18,-.288)
 await snap('start')
 await key('q')
 await p.waitForFunction(()=>qa.desks[16].chair.position.z>.05)
 await snap('push')
 await key(']');await key(']');await key(']')
 await p.waitForFunction(()=>qa.desks[16].rise>=.299)
 assert(await p.evaluate(()=>Math.abs(qa.desks[16].mainDisplay.position.y-1.463)<.001&&Math.abs(qa.desks[16].caseUnit.transform.elements[13]-1.088)<.001))
 await snap('standing')
 await key('[');await key('[');await key('[')
 await p.waitForFunction(()=>qa.desks[16].rise<.001)
 await look(d,.765,1.54,0,-.85)
 await snap('drawer-front')
 await key('e')
 await p.waitForFunction(()=>qa.desks[16].drawers.some(x=>x.t>.96))
 await snap('drawer-open')
 await key('e')
 await look(d,.33,2.13,.14,-.2)
 await key('x'); await snap('carry')
 assert(await p.evaluate(()=>!!qa.props.carried))
 await look(d,1.4,2.35,.5,-.18)
 await key('v');await wait()
 await p.evaluate(()=>qa.orbit(1.24))
 await snap('carry3')
 await p.evaluate(()=>qa.orbit(-1.63))
 await snap('carry-side')
 await key('v');await wait()
 await look(22,-.11,2,-.12,-.28)
 await key('x'); await snap('move')
 assert(await p.evaluate(()=>!qa.props.carried&&qa.desks[16].displays.some(r=>r.target===qa.desks[22])))
 await key('Backspace')
 await look(d,.57,1.54,.22,-.3)
 console.log('hit',await fire(d,'monitor'))
 await snap('shards')
 console.log('smoke',await fire(d,'case'))
 await p.waitForTimeout(670)
 await snap('smoke')
 await look(d,.96,2.22,.37,-.29)
 await snap('smoke2')
 await look(d,1.46,1.16,.59,-.09)
 await snap('smoke-detail')
 assert(await p.evaluate(()=>qa.props.broken.size&&qa.props.smoke.size&&qa.props.pages.length))
 await look(d,1.08,2.58,.46,-.42)
 console.log('tip',await fire(d,'chair'))
 await p.waitForTimeout(850)
 await snap('tip')
 assert(await p.evaluate(()=>qa.props.fallen.size))
 await key('Backspace')
 await p.waitForFunction(()=>!qa.props.broken.size&&!qa.props.smoke.size&&!qa.props.pages.length&&!qa.props.fallen.size)
 await snap('repair')

 await look(d,1.49,2.71,.65,-.45)
 await p.evaluate(()=>{
  const v=qa.desks[16].mainDisplay.position.clone()
  qa.props.shock(v.set(2.25,.25,-1.09))
 })
 await p.waitForFunction(()=>qa.props.fallen.size&&qa.props.smoke.size&&qa.props.broken.size)
 await p.waitForFunction(()=>qa.props.fallen.get(qa.desks[16])?.angle>1.5)
 await snap('blast')
 await look(d,2.08,2.08,.94,-.42)
 await snap('blast-side')
 assert(await p.evaluate(()=>qa.desks[16].chairLimit[3]>1&&qa.props.pages.length<=36))
 await look(d,.32,2.25,.11,-.31)
 await key('Backspace')
 await p.waitForFunction(()=>!qa.props.fallen.has(qa.desks[16]))
 assert(await p.evaluate(()=>Math.abs(qa.desks[16].chairLimit[3]-.59)<.001))
 await key('x')
 await p.waitForFunction(()=>!!qa.props.carried)
 assert(await p.evaluate(()=>qa.building.cross(69)))
 await p.waitForFunction(()=>!qa.props.carried&&!qa.props.smoke.size&&!qa.props.broken.size&&!qa.props.fallen.size)
 assert(await p.evaluate(()=>!qa.desks[16].displays.some(u=>u.moved)))
 assert(await p.evaluate(()=>qa.building.cross(68)))
 await p.evaluate(()=>qa.go(18));await wait()
 await key('1');await wait()
 await look(d,.704,.93,0,-.36)
 assert(await p.evaluate(id=>qa.bat(id),d))
 await snap('bat-crack')
 await key('Backspace')
 await look(17,.22,2.14,.11,-.22)
 await key(']')
 await p.waitForFunction(()=>qa.desks[17].rise>.09)
 await key('x')
 await p.waitForFunction(()=>!!qa.props.carried)
 const project=await p.evaluate(()=>qa.board.projects()[0])
 await p.route('**/activity',r=>r.fulfill({json:{agents:Array.from({length:6},(_,i)=>({id:'desk-'+i,provider:'Codex',project,busy:true,status:'工作中',model:'test',title:'Fixture'}))}}))
 await p.waitForFunction(()=>qa.desks[17].occupant&&qa.desks[17].rise===0&&!qa.props.carried)
 await key(']');await key('x')
 await wait()
 assert(await p.evaluate(()=>!qa.props.carried&&qa.desks[17].rise===0))
 await snap('occupied')

 assert.deepEqual(errors,[])
 console.log('PASS: movable monitors, desktop assemblies, impact response, chair collision, smoke, paper and repair')
}finally{
 await browser?.close()
 server.kill()
 await rm(tmp,{recursive:true,force:true})
}