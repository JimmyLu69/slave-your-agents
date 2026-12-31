// Browser-level fixture. Discovery is off and the server runs an isolated local transport.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdir,mkdtemp,rm} from 'node:fs/promises'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright-core'
const root=await mkdtemp(join(tmpdir(),'office-layout-'))
const dirs=['Motion Studio','Atlas'].map(name=>join(root,name))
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
 await run(b,'核对文档目录')
 const id=await run(a,'修复登录页的移动端布局')
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 const p=await browser.newPage({viewport:{width:1280,height:800}})
 const errors=[]
 p.setDefaultTimeout(30000)
 p.on('pageerror',e=>errors.push(e.message))
 const snap=async(name,selector)=>{
  if(!process.env.SYA_TEST_SHOTS)return
  const target=selector?p.locator(selector):p
  await target.screenshot({path:join(process.env.SYA_TEST_SHOTS,name+'.jpg'),quality:93,animations:'disabled'})
 }
 await p.addInitScript(()=>{
  if(self!==top||location.protocol!=='http:')return
  localStorage.officeTour='1';localStorage.officeQuality='0'
  localStorage.officeLastHere=String(Date.now()-120000)
 })
 await p.goto(base)
 await p.waitForSelector('#quickTask:enabled',{timeout:90000})
 await p.waitForSelector('#officeReports .wait')
 await p.waitForSelector('#digestToggle[aria-expanded=false]')
 assert.deepEqual(await p.locator('#guide>button:visible').allInnerTexts().then(rows=>rows.map(r=>r.trim().replace(/^\d+\s*(?:项)?/,''))),['派单','待处理','工作台','项目'])
 for(const width of [1280,390]){
  await p.setViewportSize({width,height:width===390?844:800})
  const alert=await p.locator('#officeReports .wait').boundingBox()
  const digest=await p.locator('#awayDigest').boundingBox()
  assert(alert.y+alert.height<=digest.y+1&&digest.x>=0&&digest.x+digest.width<=width)
  await snap('notices-'+width)
 }
 await p.click('#officeMore summary')
 await p.keyboard.press('j')
 assert(!await p.isVisible('#ops'))
 await p.click('#digestToggle')
 await p.waitForSelector('#digestNext')
 await p.click('#digestToggle')
 await p.keyboard.press('j')
 await p.waitForSelector('#ops[open] .ticketActions')
 assert.match(await p.innerText('#opsDetail'),/node --test/)
 assert(!await p.isVisible('#awayDigest'))
 await p.keyboard.press('Escape')
 await p.setViewportSize({width:1280,height:800})
 await p.click('#state')
 await p.locator('#taskRows button[data-issue=wait]').click()
 await p.waitForSelector('#inlineAllow:enabled')
 assert.equal(await p.innerText('#taskNext strong'),'允许运行这条命令？')
 assert.match(await p.innerText('#taskNext span'),/Motion Studio\s*\/\s*Codex #\d+/)
 assert.deepEqual(await p.locator('#taskNext button:visible').allInnerTexts(),['拒绝','允许一次'])
 assert.match(await p.innerText('#inlineRequest code'),/node --test\s+验证登录页/)
 await snap('approval','#taskNext')
 await snap('workbench')
 await p.setViewportSize({width:1024,height:576})
 await p.locator('#taskRows button[data-issue=wait]').click()
 await p.waitForFunction(()=>document.getElementById('boardBody').scrollTop===0)
 const allow=await p.locator('#inlineAllow').boundingBox()
 assert(allow.y+allow.height<=576)
 await snap('approval-short')
 p.once('dialog',d=>d.dismiss())
 await p.click('#inlineAllow')
 assert((await api('snapshot')).tasks.find(t=>t.id===id).approvals.length===1)
 p.once('dialog',d=>d.accept())
 await p.click('#inlineDeny')
 await p.waitForSelector('#inlineRequest',{state:'hidden'})
 assert.equal((await api('snapshot')).tasks.find(t=>t.id===id).approvals.length,0)
 await p.click('#close')
 console.log('PASS visible alert before away summary, J shortcut, one decision surface and cancellation')
 await p.click('#officeMore summary')
 await p.click('[aria-controls=systemTools]')
 await snap('settings','#officeMore .menu')
 await p.click('[aria-controls=displaySettings]')
 await p.waitForSelector('#graphics')
 await p.selectOption('#displaySettings [data-language]','ar')
 await p.waitForSelector('html[dir=rtl]',{state:'attached'})
 await p.setViewportSize({width:390,height:844})
 await p.click('[aria-controls=accessSettings]')
 await p.waitForSelector('#connectionHelp')
 assert(await p.isHidden('#graphics'))
 await snap('settings-rtl')
 await p.click('[aria-controls=displaySettings]')
 await p.selectOption('#displaySettings [data-language]','zh-CN')
 await p.waitForSelector('html[lang="zh-CN"]',{state:'attached'})
 await p.click('#readDigest')
 await p.waitForSelector('#digestToggle[aria-expanded=true]')
 await p.click('#awayDigest>button')
 await run(a,'layout-multiple-approvals')
 await p.waitForSelector('#officeReports .wait')
 await p.click('#state')
 await p.locator('#taskRows button[data-issue=wait]').click()
 await p.waitForSelector('#taskNext>button:visible')
 assert.deepEqual(await p.locator('#taskNext button:visible').allInnerTexts(),['查看全部请求'])
 await p.click('#taskNext>button')
 await p.waitForSelector('#ops[open] .ticketActions')
 assert.match(await p.innerText('#opsDetail'),/node --test (first|second)/)
 await p.keyboard.press('Escape')
 await run(b,'整理产品更新说明')
 await p.goto(base+'/manage')
 await p.waitForSelector('#digestToggle[aria-expanded=false]')
 await p.waitForSelector('#people button')
 await snap('return-mobile')
 await p.setViewportSize({width:1024,height:576})
 await p.click('#openProjects')
 await p.waitForSelector('#prScope')
 if(await p.inputValue('#prScope')!==b)await p.selectOption('#prScope',b)
 const cards=p.locator('#prCenter .prReviewOnly article')
 await cards.nth(1).waitFor()
 await p.waitForFunction(()=>{
  const board=document.querySelector('#prCenter .prBoard')
  const last=board.querySelector('.prReviewOnly article:last-child')
  if(!last)return false
  const r=last.getBoundingClientRect()
  return r.top>0&&r.bottom<=innerHeight&&last.contains(document.elementFromPoint(r.left+8,r.bottom-8))
 },null,{timeout:4000})
 await snap('board-short')
 await p.click('#prCenter [data-view="12"]')
 await p.waitForSelector('#dispatchToggle')
 await snap('global-dispatch')
 await p.click('#prCenter .prClose')
 assert.deepEqual(errors,[])
 console.log('PASS grouped settings, RTL, manual summary, multiple requests, compact management return')
}finally{
 await browser?.close()
 server.kill()
 await rm(root,{force:true,recursive:true,maxRetries:5,retryDelay:180})
}
