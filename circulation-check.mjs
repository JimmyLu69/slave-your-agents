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
  window.qa={get building(){return building},get board(){return taskBoard},get sliding(){return !!transit},get frame(){return renderer.info.render.frame},get level(){return atrium.level},get y(){return cam.position.y},get x(){return cam.position.x},get z(){return cam.position.z},get target(){return target?.type},get calls(){return renderer.info.render.calls},get staff(){return staff.team},scene,free,drink,cam,pool,drawRig,stairs,atrium,interiors,renderer,setQuality,turn(a,h){yaw=a;pitch=h},view(x,z,a,h){cam.position.set(x,1.58,z);yaw=a;pitch=h},go(n){routeButtons[n].click()}}
  taskBoard=taskPanel(data=>{`)})
 })
 await p.route('**/circulation.js',async r=>{
  const res=await r.fetch()
  await r.fulfill({response:res,body:(await res.text()).replace('   move(j,dt,transit)','   for(let k=0;k<(window.steps??1)&&j.queue.length;k++)move(j,dt,transit)')})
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
 assert.deepEqual(errors,[])
 const look=async(name,...args)=>{
  await p.evaluate(([x,z,a,h])=>qa.view(x,z,a,h),args)
  await snap(name)
 }
 const key=k=>p.keyboard.press(k)
 const projects=await p.evaluate(()=>qa.board.projects())
 console.log('projects',projects.map(p=>p.name))
 let live=false
 const count=8
 await p.route('**/activity',r=>r.fulfill({json:{agents:Array.from({length:count},(_,i)=>({
  id:'deck-'+i,provider:i%2?'Codex':'Claude',project:projects[i%3],
  busy:i<4||live,status:i<4||live?'工作中':'已完成',model:'test',title:'Local office test'
 }))}}))
 await p.waitForFunction(()=>qa.board.all().length===8)
 await snap('company')
 await go(38)
 await look('colleagues',-7.02,-9.21,-1.92,.206)
 await look('neighbours',-7.02,-8.42,-2.15,.322)
 await look('above',-4.28,-10.29,-2.834,.493)
 await look('desk',-6.96,-8.83,-2.355,.467)
 assert(await p.evaluate(()=>qa.pool.some(m=>m.actor.visible&&m.visitorTask?.busy&&m.actor.position.y>3&&m.actor.position.y<4)))
 await look('below',-6.94,-8.4,-2.53,-.57)
 await go(30)
 await p.evaluate(()=>qa.drink.traffic.cancel())
 const state=()=>p.evaluate(()=>[...qa.drink.traffic.jobs.values()].map(j=>[j.id,j.pose?.kind,j.pose?.u,j.history,j.queue.length,j.pose?.x,j.pose?.z,j.pose?.floor]))
 const start=async mode=>{
  await p.evaluate(()=>qa.drink.traffic.cancel())
  await key('m')
  if(!await p.isVisible('#excursionKind'))await p.click('#trips summary')
  await p.selectOption('#excursionKind',mode)
  if(await p.isDisabled('#excursionStart'))console.log('disabled',await p.locator('#excursionState').textContent())
  await p.click('#excursionStart',{timeout:3000})
  await wait()
  if(!await p.evaluate(()=>qa.drink.traffic.jobs.size))throw Error(mode+' '+await p.locator('#excursionState').textContent())
  console.log(mode,await state())
 }
 const phase=async(kind,min=0)=>{
  try{
   await p.waitForFunction(([kind,min])=>{
    const j=[...qa.drink.traffic.jobs.values()][0]
    if(j?.pose?.kind===kind&&j.pose.u>=min){window.steps=0;return true}
    return false
   },[kind,min],{timeout:55000})
  }catch(e){console.log('stuck',await state());throw e}
  console.log('arrived',await state())
 }
 const speed=async n=>p.evaluate(n=>window.steps=n,n)
 await speed(0);await start('slide')
 await speed(11)
 await phase('stairs',.36)
 await look('taking-stairs',-6.55,-7.24,1.51,.19)
 await look('on-stairs',-7.02,-9.42,2.23,.24)
 await speed(9)
 await phase('slide',.45)
 await look('rider',-6.51,-9.47,-1.89,.26)
 await look('rider2',.64,-8.5,1.91,.26)
 await speed(12)
 await p.waitForFunction(()=>!qa.drink.traffic.jobs.size)
 await start('lift')
 await speed(3);await phase('lift',.30)
 await look('traveller',9.78,-7.9,-1.44,.23)
 await speed(12);await phase('visit',.05)
 await speed(0);await start('visit')
 await speed(11);await phase('visit',.03)
 await speed(0);await p.evaluate(()=>qa.drink.traffic.cancel())
 await go(38);await start('coffee')
 await speed(10);await phase('coffee',.50)
 await go(30);await speed(1);await wait();await speed(0)
 await look('cup',-4.72,2.28,2.12,-.153)
 await look('cup-side',-7.82,2.51,-2.08,-.11)
 assert(await p.evaluate(()=>[...qa.drink.traffic.jobs.values()].every(j=>j.rig.actor.visible&&j.rig.cup.visible&&j.pose.device)))
 await speed(0);await start('meet')
 await speed(18);await phase('meet',.04)
 await speed(15)
 await p.waitForFunction(()=>{if([...qa.drink.traffic.jobs.values()].filter(j=>j.pose?.kind==='meet').length===2){window.steps=0;return true}return false},null,{timeout:42000})
 const dest=await p.evaluate(()=>[...qa.drink.traffic.jobs.values()][0].pose.floor)
 await p.evaluate(n=>qa.building.cross(n),dest)
 await look('meet',-16.03,-8.8,-.04,-.265)
 assert(await p.evaluate(()=>qa.drink.traffic.jobs.size===2&&[...qa.drink.traffic.jobs.values()].every(j=>j.rig.actor.visible&&Math.abs(j.rig.actor.position.y)<.33)))
 await look('meet-side',-17.55,-9.01,-.82,-.29)
 assert.deepEqual(errors,[])
 live=true
 await p.waitForFunction(()=>!qa.drink.traffic.jobs.size)
 console.log('PASS all employee routes and recall, no simulated users in normal gameplay')
 assert.deepEqual(errors,[])
}finally{
 await browser?.close()
 server.kill()
 await rm(tmp,{recursive:true,force:true})
}