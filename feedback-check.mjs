// Browser-level fixture. Discovery is off and the server runs an isolated local transport.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright-core'
const root=await mkdtemp(join(tmpdir(),'office-feedback-'))
const dirs=['Harbor','Maple'].map(name=>join(root,name))
for(const path of dirs)await mkdir(path)
await mkdir(join(dirs[0],'play'))
const game=join(dirs[0],'play','index.html')
await writeFile(game,'<title>NoteGame</title><canvas width="560" height="320"></canvas><script>let g=document.querySelector("canvas").getContext("2d");g.fillStyle="#35619a";g.fillRect(0,0,560,320)</script>')
const free=createServer().listen(0,'127.0.0.1')
await once(free,'listening')
const port=free.address().port
free.close()
const base='http://127.0.0.1:'+port
const server=spawn(process.execPath,['fixture.mjs',...dirs.map(p=>'--project='+p)],{
 env:{...process.env,SYA_PORT:port,SYA_ACTIVITY:'off',SYA_PREVIEWS:'on'},windowsHide:true,stdio:['ignore','pipe','inherit']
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
 const id=await run(a,'monitor-check')
 await run(b,'other')
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 const p=await browser.newPage({viewport:{width:1360,height:840}})
 p.setDefaultTimeout(36000)
 const errors=[]
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,400))})
 let yes=false
 p.on('dialog',d=>yes?d.accept():d.dismiss())
 await p.addInitScript(()=>{if(top===self){localStorage.officeTour='1';localStorage.officeQuality='0'}})
 await p.route('**/room.js',async r=>{
  const res=await r.fetch()
  await r.fulfill({response:res,body:(await res.text()).replace('taskBoard=taskPanel(data=>{','window.qa={get board(){return taskBoard},surfaces:[work,historyPanel,screen].map(mat=>mat.map.image),get preview(){return preview?.width}};taskBoard=taskPanel(data=>{')})
 })
 await p.goto(base)
 await p.waitForFunction(id=>window.qa?.board?.get(id)?.status==='已完成',id,{timeout:90000})
 const shot=async name=>{if(process.env.SYA_SHOTS)await p.screenshot({path:join(process.env.SYA_SHOTS,name+'.jpg'),quality:92})}
 await p.evaluate(key=>window.dispatchEvent(new CustomEvent('office-projects',{detail:{key,tab:3}})),a)
 await p.click('.noteEdit')
 const canvas=p.locator('#visualNote canvas')
 async function mark(text){
  await canvas.waitFor({state:'visible'})
  const {x,y,width,height}=await canvas.boundingBox()
  await p.mouse.move(x+.21*width,y+.34*height)
  await p.mouse.down();await p.mouse.move(x+.61*width,y+.56*height,{steps:6});await p.mouse.up()
  await p.fill('#visualNote textarea',text)
 }
 await mark('fix layout')
 await shot('annotate');await p.click('.noteSend')
 assert.equal(await p.evaluate(id=>qa.board.get(id).round,id),1)
 yes=true
 const send=async round=>{
  const f=p.waitForResponse(r=>r.url().endsWith('/feedback'))
  await p.click('.noteSend')
  const res=await f
  if(!res.ok())throw Error(await res.text())
  await p.waitForFunction(([id,round])=>qa.board.get(id).round===round&&qa.board.get(id).status==='已完成',[id,round])
  const text=await p.evaluate(id=>qa.board.get(id).answer,id)
  assert.match(text,/verified attachment/)
  assert.match(text,/区域 1/)
  const payload=res.request().postDataJSON()
  return payload
 }
 const prev=await send(2)
 assert.equal(prev.id,id);assert.equal(prev.areas.length,1)
 assert(Math.abs(prev.areas[0][0]-21)<1)
 const invalid=d=>p.evaluate(data=>fetch('/feedback',{signal:AbortSignal.timeout(6500),method:'POST',body:JSON.stringify(data),headers:{'Content-Type':'application/json'}}).then(r=>r.status),d)
 assert.equal(await invalid(prev),409)
 assert.equal(await invalid({...prev,key:b,round:2}),409)
 assert.equal(await invalid({...prev,round:2,confirm:false}),400)
 assert.equal((await fetch(base+'/feedback',{signal:AbortSignal.timeout(6500),method:'POST'})).status,403)
 console.log('PASS 05 circle, preview, cancel, actual JPEG attachment on original turn, stale/project rejection')
 await p.click('.prClose')
 await p.keyboard.press('m');await p.click('#allPlaces')
 await p.locator('#destinations div:last-child button').filter({hasText:'NoteGame'}).first().click()
 await p.keyboard.press('e')
 await p.waitForSelector('#playback[open]')
 await p.frameLocator('#playback iframe').locator('canvas').waitFor()
 await p.click('#gameFeedback')
 await mark('fix game');await shot('game-note')
 assert.equal(await canvas.evaluate(c=>c.width),560)
 assert.equal(await p.locator('#visualNote option').count(),1)
 const bug=await send(3)
 assert.equal(bug.id,id);assert.equal(bug.kind,'game')
 await writeFile(game,'<title>Fixed</title><button>ready</button>')
 await p.waitForFunction(()=>document.querySelector('#verifyBuild').textContent==='加载新版复测')
 await p.click('#verifyBuild')
 await p.frameLocator('#playback iframe').getByText('ready').waitFor()
 await p.click('#verifyBuild')
 await p.waitForSelector('#verifyBuild',{state:'hidden'})
 await p.click('#gameFeedback')
 await p.waitForSelector('#visualNote output:not(:empty)')
 await p.setInputFiles('#visualNote input','assets/terrazzo_tilesDiffuse.jpg')
 await canvas.waitFor()
 await p.keyboard.press('Escape')
 assert.equal(await p.evaluate(id=>qa.board.get(id).round,id),3)
 assert.deepEqual(errors,[])
 console.log('PASS 06 game canvas, project filter, authenticated feedback, rebuilt game, screenshot fallback')
 await p.click('#exitBuild')
 await p.evaluate(id=>{
  const drawn=qa.drawn=[[],[],[]]
  for(const [i,s] of qa.surfaces.entries()){
   const g=s.getContext('2d'),draw=g.fillText.bind(g)
   g.fillText=(text,...rest)=>{drawn[i].push(String(text));return draw(text,...rest)}
  }
  return qa.board.send('steer',id,'live-screen-check')
 },id)
 await p.waitForFunction(id=>qa.board.get(id).round===4&&qa.board.get(id).status==='已完成'&&qa.preview>0,id)
 const [main,log,patch]=await p.evaluate(()=>qa.drawn)
 assert(log.includes('seen-first')&&log.indexOf('seen-first')<log.indexOf('seen-second')&&log.includes('EXIT 0'),log.slice(-15).join('|'))
 assert(patch.includes('+ revised')&&main.some(x=>x.includes('DIFF')),patch.slice(-15).join('|'))
 assert(main.some(x=>x.includes('生成图片')),main.slice(-18).join('|'))
 assert.deepEqual(errors,[])
 console.log('PASS 07 actual three WebGL desk textures follow terminal deltas, test exit code, patch, generation stage and final image')
}finally{
 await browser?.close()
 server.kill()
 await rm(root,{recursive:true,force:true,maxRetries:5})
}
