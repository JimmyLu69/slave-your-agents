// Run from a fresh clone. Launch before importing Playwright so this also tests npm ci.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {createServer} from 'node:net'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import {existsSync,readFileSync} from 'node:fs'

assert(!existsSync('studio/play/index.html'),'Use a clean clone without an exported game')
const occupied=createServer()
try{
 occupied.listen(4322,'127.0.0.1')
 await once(occupied,'listening')
}catch(e){if(!['EADDRINUSE','EACCES'].includes(e.code))throw e}

let browser,child
async function launch(port){
 const env={...process.env,SYA_ACTIVITY:'off'}
 if(port)env.SYA_PORT=String(port)
 else delete env.SYA_PORT
 child=spawn(process.execPath,['launch.mjs','--no-open'],{env,windowsHide:true,stdio:['ignore','pipe','inherit']})
 for await(const line of createInterface({input:child.stdout})){
  console.log(line)
  const match=/^(http:\/\/127\.0\.0\.1:\d+) (.+)$/.exec(line)
  if(match){
   assert.match(match[2],/[\\/]studio$/)
   assert.notEqual(match[1],'http://127.0.0.1:4322')
   if(port)assert.equal(match[1],'http://127.0.0.1:'+port)
   return match[1]
  }
 }
 throw Error('Launcher exited before the server became ready')
}
async function stop(){
 if(child&&child.exitCode==null&&child.signalCode==null){
  const ended=once(child,'exit')
  child.kill()
  await ended
 }
}
try{
 const address=await launch()
 assert(existsSync('studio'))
 const lock=readFileSync('package-lock.json','utf8')
 const version=JSON.parse(readFileSync('package.json','utf8')).version
 assert.equal(JSON.parse(lock).version,version)
 assert.equal(JSON.parse(lock).packages[''].version,version)
 assert.equal(readFileSync('node_modules/.office-dependencies','utf8'),lock)
 const info=await fetch(address+'/diagnostics',{headers:{'Sec-Fetch-Site':'same-origin',Origin:address}}).then(r=>r.json())
 assert.equal(info.app,'slave-your-agents')
 assert.equal(info.projects,1)
 assert.equal(info.activity,false)
 for(const file of ['voice-input.js','voice-pcm.js','office-talk.js','field-tools.js','work-rules.js']){
  const response=await fetch(address+'/'+file)
  assert.equal(response.status,200,file)
  assert.equal(await response.text(),readFileSync(file,'utf8'),file)
 }
 console.log('PASS cold start, locked dependencies and isolated studio on v'+version)
 await stop()
 await launch(new URL(address).port)
 const {chromium}=await import('playwright-core')
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 const page=await browser.newPage({viewport:{width:1360,height:850}})
 await page.addInitScript(()=>{
  window.micRequests=0
  if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=async()=>{
   window.micRequests++
   throw new Error('Unexpected mic request during installation')
  }
 })
 page.setDefaultTimeout(45000)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',r=>{
  if(r.request().method()==='POST'){
   const path=new URL(r.request().url()).pathname
   if(path!=='/media')errors.push('Unexpected POST '+path)
   return r.abort()
  }
  return r.continue()
 })
 await page.goto(address)
 await page.waitForSelector('#welcome[open] #goBoard:enabled')
 assert.equal(await page.locator('#startSteps > *').count(),3)
 await page.keyboard.press('Tab')
 await page.waitForSelector('#deskAgent')
 await page.waitForFunction(()=>document.querySelector('#run bdi')?.textContent==='studio')
 assert.equal(await page.locator('#composer textarea:visible').count(),1)
 assert.equal(await page.locator('#composer .attachPick:visible').count(),1)
 assert.deepEqual(await page.locator('#deskAgent option').evaluateAll(opts=>opts.slice(0,4).map(o=>o.value)),['Codex','Claude','Antigravity','DeepSeek'])
 await page.click('#close')
 await page.waitForSelector('html.simpleHud #quickTask:enabled')
 const buttons=await page.locator('#guide>button:visible').evaluateAll(items=>items.map(item=>item.id))
 assert.deepEqual(buttons,['quickTask','pendingEntry','state','openProjects'])
 await page.keyboard.press('g')
 await page.waitForSelector('body.gathered')
 await page.keyboard.press('g')
 await page.waitForSelector('body:not(.gathered)')
 await page.keyboard.press('o')
 await page.waitForSelector('#company[open][data-page="overview"]')
 const team=page.locator('#coNav details:has(button[data-page="team"])')
 if(!await team.evaluate(el=>el.open))await team.locator('summary').click()
 await team.locator('button[data-page="team"]').click()
 await page.waitForSelector('#company[open][data-page="team"] #coNav button[aria-pressed=true][data-page="team"]')
 await page.click('#coExit')
 await page.keyboard.press('m')
 await page.click('#allPlaces')
 await page.locator('#destinations div:last-child button').first().click()
 await page.waitForFunction(()=>!document.querySelector('#prompt').hidden&&document.querySelector('#prompt').textContent.includes('试玩'))
 await page.keyboard.press('e')
 await page.waitForSelector('dialog[open] > canvas')
 await page.keyboard.press('Escape')
 assert.equal(await page.evaluate(()=>window.micRequests),0)
 assert.deepEqual(errors,[])
 console.log('PASS voice modules, no microphone requests on first run')
 console.log('PASS: legacy launch, default studio, port conflict, SYA_PORT, first-run steps, studio recipient, attachments, Tab providers, G meeting, O operations and game wall')
}finally{
 await browser?.close()
 await stop()
 if(occupied.listening)occupied.close()
}
