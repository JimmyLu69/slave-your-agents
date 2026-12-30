// Responsive 3D HUD and game wall. Run against an isolated, intentionally broken web game.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright-core'
const root=await mkdtemp(join(tmpdir(),'office-layout-'))
await mkdir(join(root,'play'))
await writeFile(join(root,'play','index.html'),'<title>Atlas Trial</title><canvas></canvas><script>throw Error("testing playback error")</script>')
const free=createServer().listen(0,'127.0.0.1')
await once(free,'listening')
const port=free.address().port
free.close()
const base='http://127.0.0.1:'+port
const server=spawn(process.execPath,['fixture.mjs','--project='+root],{
 env:{...process.env,SYA_PORT:port,SYA_ACTIVITY:'off',SYA_PREVIEWS:'on'},windowsHide:true,stdio:['ignore','pipe','inherit']
})
let browser
try{
 await once(server.stdout,'data')
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 const p=await browser.newPage({viewport:{width:1360,height:840}})
 p.setDefaultTimeout(40000)
 await p.addInitScript(()=>{if(top===self){localStorage.officeTour='1';localStorage.officeQuality='0';localStorage.officeFPS='on'}})
 await p.goto(base)
 await p.waitForSelector('#quickTask:enabled')
 await p.waitForSelector('#syFPS:not(:empty)')
 const resize=async(width,height=540)=>{
  await p.setViewportSize({width,height})
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
 }
 const lang=async id=>{
  await p.locator('select[data-language]').first().selectOption(id,{force:true})
  await p.waitForFunction(id=>document.documentElement.lang===id,id)
 }
 const shot=async name=>{
  if(process.env.SYA_TEST_SHOTS)await p.screenshot({path:join(process.env.SYA_TEST_SHOTS,name+'.jpg'),quality:92})
 }
 async function layout(selectors,stress=false){
  const errors=await p.evaluate(({list,stress})=>{
   const boxes=[],errors=[],restore=[]
   if(stress){
    // Measure simultaneous overlays synchronously, then restore the live scene before its next frame.
    for(const [sel,text] of [['#ammo b','30'],['#ammo small','Auto / 30'],['#prompt','E long interaction prompt '.repeat(5)],['#patrolName','Atlas Trial'],['#patrolWork','Review project status '.repeat(4)]]){
     const el=document.querySelector(sel),nodes=[...el.childNodes]
     restore.push(()=>el.replaceChildren(...nodes))
     el.textContent=text
    }
    for(const el of document.querySelectorAll('#ammo,#prompt,#patrol')){
     const {hidden}=el
     restore.push(()=>el.hidden=hidden)
     el.hidden=false
    }
   }
   for(const sel of list){
    const el=document.querySelector(sel),r=el.getBoundingClientRect()
    if(!el.checkVisibility({visibilityProperty:true})||r.width<1||r.height<1||r.left<-.5||r.top<-.5||r.right>innerWidth+.5||r.bottom>innerHeight+.5)
     errors.push(sel+' unavailable '+JSON.stringify(r))
    for(const [key,b] of boxes)
     if(r.left<b.right&&r.right>b.left&&r.top<b.bottom&&r.bottom>b.top)errors.push(sel+' overlaps '+key)
    boxes.push([sel,r])
   }
   for(const reset of restore)reset()
   return errors
  },{list:selectors,stress})
  assert.deepEqual(errors,[],p.viewportSize().width+'px '+errors.join(', '))
 }
 const hud=['#map svg','#location','#keysHelp summary','#guide','#syFPS']
 for(const id of ['zh-CN','de','ar']){
  if(id!=='zh-CN')await lang(id)
  for(const w of [1101,1100,921,920,900,721,720,390,320]){
   await resize(w)
   if(w===900||w===320)await shot('hud-'+id+'-'+w)
   await layout(hud)
   await layout([...hud,'#ammo','#prompt','#patrol'],true)
   await layout(['#quickTask','#pendingEntry','#state','#openProjects','#officeMore summary'])
  }
  await p.click('#keysHelp summary')
  await p.waitForTimeout(200)
  await layout(['#keysHelp .menu','#keysHelp summary','#guide'])
  await p.click('#keysHelp summary')
  await resize(844,390)
  const inset=await p.addStyleTag({content:':root{--hud-left:46px;--hud-right:30px;--hud-edge:32px}'})
  await layout([...hud,'#ammo','#prompt','#patrol'],true)
  await inset.evaluate(el=>el.remove())
  await p.locator('#simpleHud').evaluate(el=>el.click())
  for(const w of [921,844,390,320]){
   await resize(w)
   await layout(['#location','#keysHelp summary','#guide','#syFPS'])
   await layout(['#quickTask','#openProjects','#map','#officeMore summary'])
  }
  await p.locator('#simpleHud').evaluate(el=>el.click())
 }
 console.log('PASS HUD map, location, FPS, help and controls at compact and wide breakpoints in Chinese, German and Arabic')
 await lang('zh-CN')
 await resize(1360,840)
 await p.click('#map')
 await p.click('#allPlaces')
 await p.locator('#destinations div:last-child button').filter({hasText:'Atlas Trial'}).first().click()
 await p.keyboard.press('e')
 await p.waitForSelector('#playback[open] #playHint[data-state=error]')
 const controls=['#playTitle','#playHint','#gameFeedback','#reloadBuild','#separateBuild','#exitBuild','#playback iframe']
 for(const id of ['zh-CN','ar','de']){
  if(id!=='zh-CN')await lang(id)
  for(const w of [1081,1080,621,620,561,560,390,320]){
   await resize(w,480)
   if(w===620||w===320)await shot('play-'+id+'-'+w)
   await layout(controls)
   assert(await p.locator('#playback .bar').evaluate(el=>el.scrollWidth<=el.clientWidth&&el.scrollHeight<=el.clientHeight))
  }
 }
 const popup=p.context().waitForEvent('page')
 await p.click('#separateBuild')
 const tab=await popup
 await tab.waitForURL(await p.locator('#playback iframe').evaluate(el=>el.src))
 await tab.close()
 await p.click('#exitBuild')
 await p.waitForSelector('#playback',{state:'hidden'})
 console.log('PASS Game wall script error, new tab option, feedback and return at narrow and wide breakpoints')
}finally{
 await browser?.close()
 server.kill()
 await rm(root,{recursive:true,force:true,maxRetries:5})
}
