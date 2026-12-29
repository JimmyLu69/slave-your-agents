import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtemp,mkdir,rm} from 'node:fs/promises'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright-core'

// Run against an isolated local fixture, never a discovered or existing session.
const root=await mkdtemp(join(tmpdir(),'office-immersive-'))
const project=join(root,'Harbor')
await mkdir(project)
const portProbe=createServer().listen(0,'127.0.0.1')
await once(portProbe,'listening')
const port=portProbe.address().port
portProbe.close()
const server=spawn(process.execPath,['fixture.mjs','--project='+project],{
 env:{...process.env,SYA_PORT:port,SYA_ACTIVITY:'off',SYA_PREVIEWS:'off'},windowsHide:true,stdio:['ignore','pipe','inherit']
})
let browser
try{
 await once(server.stdout,'data')
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 const p=await browser.newPage({viewport:{width:1360,height:850}})
 p.setDefaultTimeout(15000)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.addInitScript(()=>{
  if(window===top){
   localStorage.officeTour='1'
   localStorage.officeFPS='on'
   localStorage.staffBadgeMode='1'
   localStorage.officeQuality='1'
  }
 })
 const ready=()=>p.waitForSelector('#quickTask:enabled',{state:'attached',timeout:90000})
 const key=s=>p.keyboard.press(s)
 const snap=async name=>{
  if(process.env.SYA_TEST_SHOTS)await p.screenshot({path:join(process.env.SYA_TEST_SHOTS,'immersive-'+name+'.jpg'),quality:95})
 }
 const verify=async on=>{
  await p.waitForSelector(on?'body.immersive':'body:not(.immersive)')
  assert.equal(await p.getAttribute('#immersiveMode','aria-pressed'),String(on))
  assert.equal(await p.getAttribute('#immersiveHelp','aria-pressed'),String(on))
  for(const selector of ['header','footer','#guide','#syFPS'])assert.equal(await p.isVisible(selector),!on,selector)
  if(on)for(const selector of ['#coFloor','#employeeLabels','#exchange','#officeReports','#ammo','#patrol'])
   assert(await p.isHidden(selector),selector)
 }
 const go=async name=>{
  await key('m')
  await p.click('#allPlaces')
  await p.locator('#destinations button').filter({hasText:name}).first().click()
 }
 await p.goto('http://127.0.0.1:'+port)
 await ready()
 await verify(false)
 await p.click('#officeMore summary')
 await p.click('[aria-controls=systemTools]')
 await p.click('#immersiveMode')
 await verify(true)
 await p.waitForFunction(()=>document.querySelector('#note').textContent.includes('F9'))
 await p.waitForFunction(()=>!document.querySelector('#note').textContent)
 await snap('atrium')
 await key('Shift+Slash')
 await p.waitForSelector('#keysHelp[open] #immersiveHelp')
 await p.click('#immersiveHelp')
 await verify(false)
 console.log('PASS settings, clean atrium and interactive controls guide')

 await key('F9')
 await verify(true)
 await p.reload()
 await ready()
 await verify(true)
 await key('m')
 await p.waitForSelector('#tour:not([hidden])')
 await key('F9')
 await key('Escape')
 await verify(true)
 await go('跑步机')
 await p.waitForSelector('#prompt:not([hidden])')
 await key('e')
 await p.waitForSelector('#beltPanel:not([hidden])')
 await snap('treadmill')
 await key('Escape')
 await p.waitForSelector('#beltPanel',{state:'hidden'})
 await verify(true)
 await go('武器墙')
 await p.waitForSelector('#prompt:not([hidden])')
 await key('2')
 await p.waitForSelector('#reticle:not([hidden])')
 await verify(true)
 await key('q')
 await key('Escape')
 await verify(false)
 console.log('PASS persistence, navigation, facility prompt, treadmill, reticle and contextual Esc')

 await p.click('#quickTask')
 const task='修复登录页的移动端布局'
 await p.fill('aside textarea',task)
 await key('F9')
 assert.equal(await p.inputValue('aside textarea'),task)
 assert.equal(await p.getAttribute('#immersiveMode','aria-pressed'),'false')
 await p.click('#run')
 await p.waitForSelector('#inlineAllow:enabled')
 await p.click('#close')
 await key('m')
 await p.locator('#islands .occupied').first().click()
 const label='#employeeLabels>div[data-provider="Codex"]:visible'
 // A new hire walks from the lift before the badge can appear in view.
 await p.waitForSelector(label,{timeout:75000})
 await p.waitForSelector('#officeReports .wait')
 await snap('normal')
 await key('F9')
 await key('n')
 await verify(true)
 assert.equal(await p.locator(label).count(),0)
 assert.equal(await p.evaluate(()=>localStorage.staffBadgeMode),'1')
 await p.waitForFunction(()=>!document.querySelector('#note').textContent.includes('恢复界面'))
 await snap('desk')
 await key('Tab')
 await p.waitForSelector('#inlineAllow:enabled')
 await key('Escape')
 await verify(true)
 await key('F9')
 await verify(false)
 await p.waitForSelector(label)
 await p.waitForSelector('#officeReports .wait')
 assert.deepEqual(errors,[])
 console.log('PASS workbench text input, employee labels, pending approvals and alert restoration')
}finally{
 await browser?.close()
 if(server.exitCode==null){
  const exited=once(server,'exit')
  server.kill()
  await exited
 }
 await rm(root,{recursive:true,force:true,maxRetries:4})
}
