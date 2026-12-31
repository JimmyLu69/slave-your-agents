// Browser-level fixture. Discovery is off and the server runs an isolated local transport.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdir,mkdtemp,rm} from 'node:fs/promises'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright-core'
const root=await mkdtemp(join(tmpdir(),'office-interactions-'))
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

 const person=await run(a,'long')
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 const p=await browser.newPage({viewport:{width:1280,height:760}})
 const errors=[],traffic=[]
 const shot=async name=>{
  const folder=process.env.SYA_TEST_SHOTS||process.env.SYA_SHOTS
  if(folder)await p.screenshot({path:join(folder,'hud-'+name+'.jpg'),quality:93,animations:'disabled'})
 }
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack?.slice(0,450))})
 p.on('request',r=>{if(/\/(run|steer|continue|stop|decision)\//.test(r.url()))traffic.push([r.url(),r.postData()])})
 p.setDefaultTimeout(25000)
 await p.addInitScript(()=>{if(top===self)localStorage.officeQuality='0'})
 await p.route('**/room.js',async r=>{
  const res=await r.fetch()
  await r.fulfill({response:res,body:(await res.text()).replace('taskBoard=taskPanel(data=>{',`
   window.qa={
    get board(){return taskBoard},get aimed(){return aimHeld},get idle(){return hudQuiet},
    visitWorker,equip(){target=rackSpot;equip(1)},stow,drink,
    get freeMouse(){return freeMouse},
    center(){return badges.pick(innerWidth/2,innerHeight/2)},
    head(id,align){
     const {actor,m}=currentSeats().find(s=>s.id===id)
     const h=m?.joints.Head||actor.getObjectByName('Head')||actor.getObjectByName('mixamorigHead')
     const pos=h.getWorldPosition(new T.Vector3())
     if(align){
      pos.sub(cam.position)
      yaw=Math.atan2(-pos.x,-pos.z)
      pitch=Math.atan2(pos.y,Math.hypot(pos.x,pos.z))
      return
     }
     pos.project(drink.camera||cam)
     const x=(pos.x+1)*innerWidth/2,y=(1-pos.y)*innerHeight/2
     return {x,y,hit:badges.pick(x,y),ready:document.elementFromPoint(x,y)===canvas&&(!m||m.phase==='work'),visible:actor.visible,blocked:!!uiActive()}
    }
   }
   taskBoard=taskPanel(data=>{`)})
 })
 const ready=async()=>p.waitForFunction(id=>window.qa?.board?.connected()&&qa.board.get(id),person,{timeout:90000})
 await p.goto(base);await ready()
 await p.waitForSelector('#welcome.firstVisit[open] #goBoard:enabled')
 const coworker=await run(a,'long')
 assert.equal(await p.locator('#startSteps > *').count(),3)
 assert(await p.isVisible('#welcome .liveTip'))
 await shot('start')
 await p.setViewportSize({width:390,height:844})
 await shot('compact')
 await p.selectOption('#welcome [data-language]','ar')
 await p.waitForFunction(()=>document.documentElement.dir==='rtl')
 assert(await p.evaluate(()=>[...document.querySelectorAll('#startSteps>button,#connectDetails>summary')].every(b=>b.scrollWidth<=b.clientWidth+2)))
 await shot('rtl')
 await p.selectOption('#welcome [data-language]','zh-CN')
 await p.waitForFunction(()=>document.documentElement.lang==='zh-CN')
 await p.setViewportSize({width:1280,height:760})
 await p.click('#connectDetails summary')
 await p.waitForSelector('#availableTools .toolEntry')
 await p.click('#connectDetails summary')
 await p.click('#viewResults')
 await p.waitForSelector('#ops[open]')
 assert.equal(traffic.length,0)
 await p.evaluate(()=>localStorage.removeItem('officeTour'))
 await p.reload();await ready()
 await p.click('#goBoard:enabled')
 await p.waitForSelector('aside:not([hidden]) #dispatch:not([hidden])')
 assert.equal(traffic.length,0)
 await p.keyboard.press('Escape')
 await p.waitForSelector('aside',{state:'hidden'})
 assert.equal(await p.evaluate(()=>localStorage.officeTour),'1')
 const fromProject=()=>p.evaluate(id=>{
  const event=new CustomEvent('office-session',{detail:id})
  event.returnToProject=()=>qa.returned=(qa.returned||0)+1
  dispatchEvent(event)
 },person)
 await fromProject()
 await p.waitForSelector('#boardBack:not([hidden])')
 await p.keyboard.press('Escape')
 assert.equal(await p.evaluate(()=>qa.returned),1)
 await fromProject()
 await p.click('#close')
 assert.equal(await p.evaluate(()=>qa.returned),1)
 console.log('PASS 18 onboarding diagnostics, dispatch draft and results without sending a task')
 await p.evaluate(id=>qa.visitWorker(id),person)
 await p.waitForFunction(id=>qa.head(id).hit===id,person)
 await p.waitForFunction(()=>qa.idle&&getComputedStyle(document.getElementById('guide')).visibility==='hidden')
 assert(await p.isVisible('#prompt'))
 assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('#prompt')).opacity),'1')
 await shot('idle')
 await p.mouse.move(640,380)
 await p.waitForFunction(()=>!qa.idle)
 console.log('PASS 12 idle HUD fades, nearby actions remain visible, mouse movement restores the controls')
 const hover=async(id=person)=>{
  // A visit teleports the camera before the next frame updates its matrix.
  // Wait for a stable projection, then press once on the actual canvas.
  const point=await p.waitForFunction(id=>{
   const pos=qa.head(id),last=qa.lastPoint
   qa.lastPoint={...pos,id}
   if(last?.id===id&&pos.ready&&!pos.blocked&&pos.hit===id&&Math.hypot(pos.x-last.x,pos.y-last.y)<3)return pos
  },id)
  const pos=await point.jsonValue()
  assert.equal(pos.hit,id,JSON.stringify(pos))
  await p.mouse.move(pos.x,pos.y)
 }
 const menu=async(id=person)=>{
  await hover(id)
  await p.mouse.down({button:'right'});await p.mouse.up({button:'right'})
  await p.waitForSelector('#employeeMenu.employeeContext[open]')
  assert((await p.textContent('#employeeMenu')).includes('#'+await p.evaluate(id=>qa.board.get(id).number,id)))
 }
 const action=name=>p.locator('#employeeMenu .employeeActions button',{hasText:name}).click()
 await hover();await p.mouse.down({button:'right'});await p.mouse.move(638,385,{steps:3});await p.mouse.up({button:'right'})
 assert(!await p.isVisible('#employeeMenu'))
 await p.evaluate(id=>qa.visitWorker(id),person)
 await p.waitForFunction(id=>qa.head(id).hit===id,person)
 await p.evaluate(()=>qa.equip())
 await hover()
 await p.mouse.down({button:'right'})
 assert(await p.evaluate(()=>qa.aimed))
 await p.mouse.up({button:'right'})
 assert(!await p.isVisible('#employeeMenu'))
 await p.evaluate(()=>qa.stow())
 await p.keyboard.press('F9')
 await p.waitForSelector('body.immersive')
 await p.evaluate(id=>qa.head(id,true),person)
 await p.waitForFunction(id=>qa.center()===id,person)
 await p.mouse.click(185,250)
 await p.waitForFunction(()=>!!document.pointerLockElement||qa.freeMouse)
 await p.mouse.down({button:'right'});await p.mouse.up({button:'right'})
 await p.waitForSelector('#employeeMenu.employeeContext[open]')
 await p.waitForFunction(()=>!document.pointerLockElement&&!qa.freeMouse)
 await p.keyboard.press('Escape')
 await p.keyboard.press('F9')
 await p.waitForSelector('body:not(.immersive)')
 await menu()
 await shot('menu')
 await action('查看屏幕')
 await p.waitForSelector('#liveDesk[open]')
 await p.keyboard.press('Escape')
 await menu();await action('同项目新开会话')
 await p.waitForSelector('aside:not([hidden]) #dispatch:not([hidden])')
 assert.equal(await p.inputValue('#workspace'),a)
 assert.equal(await p.inputValue('#deskAgent'),'Codex')
 await p.keyboard.press('Escape')
 assert.equal(traffic.length,0)
 await menu();await action('追加任务')
 await p.fill('#employeeMenu textarea','review queue')
 await p.click('#employeeMenu button[type=submit]')
 await p.waitForSelector('#employeeMenu',{state:'hidden'})
 assert.equal(traffic.at(-1)[1],'review queue')
 await menu()
 p.once('dialog',d=>d.dismiss())
 await action('召回')
 assert.equal(traffic.length,1)
 p.once('dialog',d=>d.accept())
 await action('召回')
 await p.waitForSelector('#employeeMenu',{state:'hidden'})
 assert.equal(traffic.at(-1)[1],'继续干活')
 await menu()
 p.once('dialog',d=>d.dismiss())
 await action('中断工作')
 assert.equal(traffic.length,2)
 p.once('dialog',d=>d.accept())
 await action('中断工作')
 await p.waitForFunction(id=>!qa.board.get(id)?.busy,person)
 assert(traffic[2][0].includes('/stop/'+person+'/'))
 await p.waitForFunction(id=>qa.board.get(id)?.busy,coworker)
 await p.waitForFunction(id=>!qa.visitWorker(id),coworker)
 await p.waitForFunction(id=>{
  const s=qa.head(id)
  return s.ready&&!s.blocked&&s.hit===id
 },coworker,{timeout:60000})
 await shot('coworker')
 await menu(coworker)
 await p.evaluate(id=>qa.board.send('stop',id),coworker)
 await p.waitForSelector('#employeeMenu output:not(:empty)')
 assert.equal(await p.locator('#employeeMenu .employeeActions button:disabled').count(),5)
 await p.keyboard.press('Escape')
 assert.equal(traffic.length,4)
 assert.deepEqual(errors,[])
 console.log('PASS 15 employee right click, drag, aim, screen, draft, steering, recall and stop on an isolated transport')
}finally{
 await browser?.close();server.kill()
 await rm(root,{recursive:true,force:true,maxRetries:5})
}
