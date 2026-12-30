// Isolated sessions exercise the actual mobile workspace without touching local agents.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtemp,mkdir,rm} from 'node:fs/promises'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright-core'

const root=await mkdtemp(join(tmpdir(),'office-manage-layout-'))
const dirs=['Atlas','Harbor','Motion Studio'].map(name=>join(root,name))
for(const path of dirs)await mkdir(path)
const free=createServer().listen(0,'127.0.0.1')
await once(free,'listening')
const port=free.address().port
free.close()
const base='http://127.0.0.1:'+port
const server=spawn(process.execPath,['fixture.mjs',...dirs.map(p=>'--project='+p)],{
 env:{...process.env,SYA_PORT:port,SYA_ACTIVITY:'off',SYA_PREVIEWS:'off'},windowsHide:true,stdio:['ignore','pipe','inherit']
})
async function api(path,data={}){
 const res=await fetch(base+'/desk/'+path,{method:'POST',headers:{Origin:base,'Content-Type':'text/plain'},body:JSON.stringify(data)})
 const result=await res.json()
 assert(res.ok,result.error)
 return result
}
let browser
try{
 await once(server.stdout,'data')
 const [{key:a},{key:b},{key:c}]=(await api('snapshot')).projects
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.setDefaultTimeout(12000)
 const shot=async name=>{
  if(process.env.SYA_TEST_SHOTS)await p.screenshot({path:join(process.env.SYA_TEST_SHOTS,'manage-'+name+'.png')})
 }
 const box=selector=>p.locator(selector).boundingBox()
 const fit=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 await p.goto(base+'/manage')
 await p.waitForSelector('#workspace.firstTask #task')
 await fit()
 assert(!await p.isVisible('#filters'))
 assert(!await p.isVisible('#manageTools'))
 await shot('empty')
 const run=(project,text)=>api('command',{action:'run',provider:'Codex',project,text})
 await run(a,'检查注册流程的边界情况')
 await run(b,'long')
 await run(b,'error-check')
 await run(a,'打开设计文档并核对各页面的布局')
 await run(c,'修复登录页的移动端布局')
 for(let attempt=0;attempt<100;attempt++){
  const {tasks}=await api('snapshot')
  if(tasks.some(t=>t.approvals?.length)&&tasks.some(t=>t.status==='出错')&&tasks.filter(t=>t.status==='已完成').length===2)break
  if(attempt===99)assert.fail('Incomplete fixture sessions: '+tasks.map(t=>t.status))
  await new Promise(resolve=>setTimeout(resolve,100))
 }
 await p.reload()
 await p.waitForSelector('.review')
 await p.click('#filters [data-status=pending]')
 await p.evaluate(()=>document.fonts.ready)
 const view=await box('#view'),allow=await box('.review .ink')
 console.log('390px session top',view.y,'approval action',allow.y)
 assert(view.y<=210&&allow.y+allow.height<570)
 assert.equal(await p.innerText('.review b'),'允许运行这条命令？')
 assert.deepEqual(await p.locator('.review button').allTextContents(),['拒绝','允许一次'])
 assert.equal(await p.locator('#filters button:visible').count(),3)
 assert(!await p.isVisible('#openProjects'))
 await shot('approval')
 await p.click('#manageMore')
 for(const id of ['openProjects','systemMenu','recording','fullMode'])assert(await p.isVisible('#'+id),id)
 await shot('more')
 await p.keyboard.press('Escape')
 assert(!await p.isVisible('#manageTools'))
 await p.click('#extraFilters')
 await shot('filters')
 await p.keyboard.press('Tab')
 assert(await p.evaluate(()=>document.activeElement.closest('#otherStatuses')!==null))
 await p.keyboard.press('Escape')
 assert(!await p.isVisible('#otherStatuses'))
 await p.click('#extraFilters')
 await p.click('#filters [data-status=work]')
 assert(!await p.isVisible('.review'))
 assert(await p.isVisible('#view[data-kind=work]'))
 assert((await box('#view')).y<=210)
 assert(await p.isVisible('#find'))
 await shot('working')
 await p.click('#filters [data-status=all]')
 await p.selectOption('#scope',c)
 assert.equal(await p.locator('#people button').count(),1)
 await p.click('#add')
 assert.equal(await p.inputValue('#project'),c)
 await p.click('#cancelCreate')
 await p.selectOption('#scope','')
 await p.evaluate(()=>scrollTo(0,0))
 for(const width of [320,390,860,861,1280]){
  await p.setViewportSize({width,height:844})
  assert.equal(await p.isVisible('#manageMore'),width<=860)
  assert.equal(await p.isVisible('#openProjects'),width>860)
  assert(await p.isVisible('#commandButton'))
  for(const lang of ['en','fr','pl','ar','he','zh-CN']){
   if(width<=860)await p.click('#manageMore')
   await p.selectOption('[data-language]',lang)
   await p.waitForFunction(lang=>document.documentElement.lang===lang,lang)
   await fit()
   if(width<=860)await p.click('#manageMore')
   await fit()
   if(width===390||lang==='zh-CN')await shot(width+'-'+lang)
  }
 }
 const {id}=await run(a,'layout-multiple-approvals')
 await p.click('#people [data-id="'+id+'"]')
 await p.waitForFunction(()=>document.querySelectorAll('#detail .review').length===2)
 const cards=p.locator('#detail .review')
 const keep=await cards.first().locator('pre').textContent()
 p.once('dialog',d=>d.accept())
 await cards.last().getByText('拒绝',{exact:true}).click()
 await p.waitForFunction(()=>document.querySelectorAll('#detail .review').length===1)
 assert.equal(await cards.locator('pre').textContent(),keep)
 p.once('dialog',d=>d.accept())
 await cards.getByText('允许一次',{exact:true}).click()
 await p.waitForSelector('#view[data-kind=review]')
 const done=(await api('snapshot')).tasks.find(t=>t.id===id)
 assert.equal(done.status,'已完成')
 assert.equal(done.text,'first accept, second decline')
 assert.deepEqual(errors,[])
 console.log('PASS new task, separate approvals, project scope, status filters, menu, RTL and split layout')
}finally{
 await browser?.close()
 server.kill()
 await rm(root,{recursive:true,force:true,maxRetries:5})
}
