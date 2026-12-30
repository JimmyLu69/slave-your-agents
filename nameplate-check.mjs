// Read what was actually drawn on each 3D sign's canvas. Use only isolated
// local sessions, including on the second page load in recording mode.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright-core'

const root=await mkdtemp(join(tmpdir(),'office-sign-'))
const dirs=['Harbor','Maple'].map(name=>join(root,name))
for(const path of dirs)await mkdir(path)
const free=createServer().listen(0,'127.0.0.1')
await once(free,'listening')
const port=free.address().port
free.close()
const base='http://127.0.0.1:'+port
const server=spawn(process.execPath,['fixture.mjs',...dirs.map(p=>'--project='+p)],{
 env:{...process.env,SYA_PORT:port,SYA_ACTIVITY:'off',SYA_PREVIEWS:'off',SYA_TEST_DISPATCH_HOME:root},
 windowsHide:true,stdio:['ignore','pipe','inherit']
})
let browser
async function api(path,data={}){
 const r=await fetch(base+'/desk/'+path,{method:'POST',headers:{Origin:base,'Content-Type':'text/plain'},body:JSON.stringify(data)})
 const value=await r.json()
 assert(r.ok,value.error)
 return value
}
try{
 await once(server.stdout,'data')
 const {projects}=await api('snapshot')
 const project=projects[0].key
 const run=async text=>(await api('command',{action:'run',project,provider:'Codex',text})).id
 const command=async(action,id,text='')=>api('command',{action,id,ref:1,text})
 const first=await run('long'),second=await run('long')
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 const p=await browser.newPage({viewport:{width:1366,height:800}})
 p.setDefaultTimeout(25000)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.addInitScript(()=>{
  if(top!==self||location.protocol!=='http:')return
  localStorage.officeTour='1';localStorage.officeQuality='0'
  const draws=new WeakMap(),proto=CanvasRenderingContext2D.prototype
  window.signText=canvas=>(draws.get(canvas)||[]).join(' ')
  for(const fn of ['clearRect','fillRect','fillText','drawImage']){
   const original=proto[fn]
   proto[fn]=function(...args){
    const v=this.canvas
    if(fn==='fillText'){
     if(!draws.has(v))draws.set(v,[])
     const list=draws.get(v)
     if(list.length<80)list.push(String(args[0]))
    }else if(fn==='drawImage'){
     if(draws.has(args[0]))draws.set(v,draws.get(args[0]).slice())
    }else if(args[0]===0&&args[1]===0&&args[2]>=v.width&&args[3]>=v.height)draws.delete(v)
    return original.apply(this,args)
   }
  }
 })
 await p.route('**/room.js',async r=>{
  const res=await r.fetch()
  await r.fulfill({response:res,body:(await res.text()).replace('taskBoard=taskPanel(data=>{',[
   'window.readSigns=()=>desks.map((d,index)=>({index,main:d.real,',
   " id:d.real?taskBoard?.lead():d.occupant?.live,text:signText(d.tag.map.image),field:d.profile?.field}))",
   'window.signImage=i=>desks[i].tag.map.image.toDataURL()',
   'window.currentTask=id=>taskBoard.get(id)?.current',
   'taskBoard=taskPanel(data=>{'
  ].join('\n'))})
 })
 const ready=async()=>{
  await p.waitForSelector('#state[data-online=true]',{timeout:90000,state:'attached'})
  await p.waitForFunction(()=>window.readSigns?.().filter(d=>d.id).length===2)
 }
 const check=async(id,task,old)=>{
  await p.waitForFunction(([id,task])=>readSigns().some(d=>d.id===id&&d.text.includes(task)),[id,task])
  const seat=await p.evaluate(id=>readSigns().find(d=>d.id===id),id)
  assert(seat.text.includes(projects[0].name),seat.text)
  assert.match(seat.text,/Codex/i)
  assert(!seat.text.includes('LIVE')&&(!seat.field||!seat.text.includes(seat.field)),seat.text)
  if(old)assert(!seat.text.includes(old),seat.text)
  return seat
 }
 const photo=async(seat,file)=>{
  if(!process.env.SYA_TEST_SHOTS)return
  const url=await p.evaluate(i=>signImage(i),seat.index)
  await writeFile(join(process.env.SYA_TEST_SHOTS,'nameplate-'+file+'.png'),Buffer.from(url.split(',')[1],'base64'))
 }
 await p.goto(base)
 await ready()
 const initial=await p.evaluate(()=>readSigns().filter(d=>d.id))
 const lead=initial.find(s=>s.main).id,other=lead===first?second:first
 await command('steer',lead,'核对首页')
 await command('steer',other,'调整阴影')
 const home=await check(lead,'核对首页'),neighbor=await check(other,'调整阴影')
 assert(home.main&&!neighbor.main&&!neighbor.text.includes('核对首页')&&!home.text.includes('调整阴影'))
 assert([home,neighbor].every(s=>s.text.includes('工作中')))
 await photo(home,'lead');await photo(neighbor,'neighbor')
 console.log('PASS occupied signs display their own project, provider and current task on the main and neighboring desks')
 await command('steer',lead,'复核按钮')
 await command('steer',other,'调整光源')
 await check(lead,'复核按钮','核对首页')
 await check(other,'调整光源','调整阴影')
 console.log('PASS in-flight updates replace stale text on both signs')
 for(const message of ['继续干活','token=demo_value']){
  await command('steer',lead,message)
  await p.waitForFunction(([id,text])=>currentTask(id)===text,[lead,message])
  await check(lead,'复核按钮',message)
 }
 await command('steer',lead,'你的职责是审查。目标：登录流程')
 await check(lead,'登录流程','你的职责是')
 await check(lead,'审查','复核按钮')
 console.log('PASS nudges and sensitive inputs preserve the last meaningful task, coordinated work displays its own role and goal')
 await command('stop',other)
 await p.waitForFunction(id=>readSigns().some(d=>d.id===id&&d.text.includes('停止')),other)
 await command('close',other)
 await p.waitForFunction(i=>!readSigns()[i].id&&readSigns()[i].text.includes('空席'),neighbor.index)
 const vacant=await p.evaluate(i=>readSigns()[i],neighbor.index)
 assert(!/Harbor|Maple|Codex|调整光源|调整阴影/i.test(vacant.text),vacant.text)
 await photo(vacant,'vacant')
 const third=await run('检查色温')
 await check(third,'检查色温','调整光源')
 assert(!await p.evaluate(()=>readSigns().some(s=>s.text.includes('调整光源'))))
 console.log('PASS stopped session vacates its sign, new occupant never inherits the previous task')
 await p.evaluate(()=>localStorage.officeRecording='1')
 await p.reload();await ready()
 const masked=await p.evaluate(()=>readSigns().filter(d=>d.id))
 for(const s of masked){
  assert.match(s.text,/Codex/i)
  assert.match(s.text,/Project 0\d/)
  assert.doesNotMatch(s.text,/Harbor|Maple|调整光源|检查色温|复核按钮|核对首页|登录流程|demo_value|量子力学|LIVE/i)
  assert(!s.field||!s.text.includes(s.field),s.text)
 }
 await photo(masked[0],'recording')
 assert.deepEqual(errors,[])
 console.log('PASS recording mode keeps project and task text private on both 3D signs')
}finally{
 await browser?.close()
 server.kill()
 await rm(root,{force:true,recursive:true,maxRetries:5,retryDelay:180})
}
