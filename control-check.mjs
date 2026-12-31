import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,rm,writeFile,readFile} from 'node:fs/promises'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {spawn,execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {newer,fastForward} from './updates.mjs'

const root=await mkdtemp(join(tmpdir(),'office-control-'))
const free=createServer().listen(0,'127.0.0.1')
await once(free,'listening')
const port=free.address().port
free.close()
const base='http://127.0.0.1:'+port
const server=spawn(process.execPath,['fixture.mjs','--project='+root],{env:{...process.env,SYA_PORT:port,SYA_ACTIVITY:'off'},windowsHide:true,stdio:['ignore','pipe','inherit']})
let browser
const photo=async(page,name)=>{
 if(process.env.SYA_TEST_SHOTS)await page.screenshot({path:join(process.env.SYA_TEST_SHOTS,'control-'+name+'.jpg'),quality:91})
}
try{
 await once(server.stdout,'data')
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 const desktop=await browser.newPage({viewport:{width:1200,height:800}})
 const errors=[],files=[]
 desktop.on('request',req=>files.push(req.url()))
 desktop.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 desktop.on('dialog',d=>d.accept())
 desktop.setDefaultTimeout(12000)
 const btn=(page,name)=>page.getByRole('button',{name,exact:true})
 const tab=name=>btn(desktop,name).click()
 await desktop.goto(base+'/manage')
 await desktop.fill('#task','approval-check')
 await tab('确认派发')
 await desktop.waitForSelector('.review')
 // The project should stay closed through polls. Search reveals matches
 // temporarily and restoring the unfiltered list restores the disclosure.
 const section=desktop.locator('#people details').first()
 assert.equal(await desktop.locator('#filters span').allTextContents().then(values=>values.join(',')),'1,1,1,0,0,0,0')
 await section.locator('summary').click()
 await desktop.waitForResponse(r=>r.url().endsWith('/desk/snapshot'))
 assert(!await section.locator('button').first().isVisible())
 await desktop.fill('#find','approval-check')
 assert(await section.locator('button').first().isVisible())
 await desktop.fill('#find','')
 assert(!await section.locator('button').first().isVisible())
 await section.locator('summary').click()
 await desktop.locator('#filters button').nth(1).click()
 assert(await desktop.locator('.review').isVisible())
 await desktop.locator('#filters button').first().click()
 await desktop.evaluate(()=>document.activeElement.blur())
 await photo(desktop,'dashboard')
 await tab('性能与系统')
 await desktop.waitForFunction(()=>document.querySelectorAll('#sySystem tbody tr,#sySystem table tr').length===3)
 await desktop.waitForFunction(()=>document.querySelector('#sySystem td:nth-child(2)')?.textContent.includes('%'))
 await photo(desktop,'meter')
 assert(!files.some(url=>/three\.|room\.js|\.glb|\/assets\//.test(url)))
 console.log('PASS no scene assets in management mode, live counters and dispatch')
 const routing=await browser.newPage({viewport:{width:1000,height:750}})
 const snapshot=await desktop.evaluate(()=>fetch('/desk/snapshot',{method:'POST',headers:{'Content-Type':'text/plain'},body:'{}'}).then(r=>r.json()))
 const wait=snapshot.tasks[0]
 snapshot.tasks=[
  {...wait,id:'a',status:'已完成',review:'accepted',busy:false,approvals:[]},
  {...wait,id:'b',status:'已完成',busy:false,approvals:[]},
  {...wait,id:'c',status:'工作中',busy:true,approvals:[]},
  {...wait,id:'d',status:'出错',text:'insufficient_quota',busy:false,approvals:[]},
  wait
 ]
 await routing.route('**/desk/snapshot',r=>r.fulfill({json:snapshot}))
 await routing.goto(base+'/manage')
 await routing.waitForSelector('#people button[aria-pressed=true]')
 assert.deepEqual(await routing.locator('#people button').evaluateAll(rows=>rows.map(b=>b.dataset.state)),['wait','issue','review','work','idle'])
 await routing.click('#filters [data-status=pending]')
 assert.equal(await routing.locator('#people button').count(),3)
 snapshot.tasks.pop()
 await routing.waitForSelector('#detail [data-cause=quota]')
 assert.equal(await routing.getAttribute('#people button[aria-pressed=true]','data-id'),'d')
 snapshot.tasks.at(-1).status='工作中';snapshot.tasks.at(-1).busy=true
 snapshot.tasks.at(-1).updated=Date.now()-11*60000
 await routing.waitForSelector('#detail [data-cause=stall]')
 await routing.close()
 console.log('PASS management five-state order, smart next item, quota and long-running diagnosis')
 await tab('存档')
 await desktop.evaluate(()=>{
  localStorage['office-decor:']=JSON.stringify({地板:'1',墙面:'0',灯光:'2',items:[{x:2,z:3,turn:1}]})
  localStorage['office-staff:abc']=JSON.stringify({name:'Lia',prop:'bird'})
  localStorage.officeBlinds='down'
  localStorage['office-company-v1']=JSON.stringify({prefs:{minutes:14},staff:{secret:'DO NOT EXPORT'}})
 })
 await desktop.fill('#sySystem input[placeholder]','总部')
 await tab('保存当前')
 const data=await desktop.evaluate(()=>localStorage['office-design-saves-v1'])
 assert(!data.includes('DO NOT EXPORT')&&data.includes('Lia'))
 await desktop.evaluate(()=>{localStorage.officeBlinds='up';localStorage.removeItem('office-decor:')})
 await Promise.all([desktop.waitForEvent('load'),tab('恢复')])
 await desktop.waitForSelector('.review')
 assert.deepEqual(await desktop.evaluate(()=>[localStorage.officeBlinds,JSON.parse(localStorage['office-decor:']).items[0].turn]),['down',1])
 await tab('性能与系统')
 await tab('系统与更新')
 if(process.argv.includes('--online')){
  await desktop.locator('#sySystem').getByRole('button',{name:'检查更新',exact:true}).click()
  await desktop.getByText('当前 v',{exact:false}).waitFor()
 }
 console.log('PASS restore furniture and preferences without leaking project history')
 await tab('手机遥控')
 await tab('开启配对')
 await desktop.waitForSelector('#sySystem canvas')
 const link=await desktop.locator('#sySystem .syRow p').innerText()
 const pin=await desktop.locator('#sySystem .syRow h2').last().innerText()
 assert(link.startsWith('https://127.0.0.1:'))
 const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,ignoreHTTPSErrors:true})
 mobile.on('dialog',d=>d.accept())
 mobile.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 mobile.setDefaultTimeout(15000)
 await mobile.goto(link)
 assert.equal((await mobile.request.get(link+'/session-state.js')).status(),200)
 assert.equal((await mobile.request.get(link+'/projects.js')).status(),404)
 await mobile.click('#manageMore')
 assert(!await mobile.isVisible('#local'))
 await mobile.selectOption('select[data-typeface]','editorial')
 await mobile.evaluate(()=>document.fonts.ready)
 assert(await mobile.evaluate(()=>document.fonts.check('575 26px "Office Song"','连接办公室')))
 assert.equal((await mobile.request.get(link+'/fonts/unknown.woff2')).status(),404)
 await mobile.selectOption('select[data-typeface]','modern')
 const status=async path=>mobile.evaluate(async path=>(await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,path)
 assert.equal(await status('/snapshot'),401)
 for(const lang of ['ar','he','de','zh-CN']){
  await mobile.selectOption('[data-language]',lang)
  await mobile.waitForFunction(lang=>document.documentElement.lang===lang,lang)
  assert.equal(await mobile.locator('html').getAttribute('dir'),['ar','he'].includes(lang)?'rtl':'ltr')
  assert(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 }
 assert.equal((await mobile.request.get(link+'/locales/invalid.json')).status(),404)
 await mobile.click('#manageMore')
 await mobile.fill('#pin',pin);await btn(mobile,'配对').click()
 await mobile.waitForSelector('.review')
 assert(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 await photo(mobile,'mobile')
 for(const lang of ['en','ar','he','zh-CN']){
  await mobile.click('#manageMore')
  await mobile.selectOption('[data-language]',lang)
  await mobile.waitForFunction(lang=>document.documentElement.lang===lang,lang)
  await mobile.click('#manageMore')
  assert(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  assert(await mobile.locator('.review').isVisible())
  if(lang!=='zh-CN')await photo(mobile,'mobile-'+lang)
 }
 console.log('PASS TLS phone language selector, localized pairing and approval, mobile width and static routes')
 assert.equal(await status('/pair'),401)
 const stale=await mobile.evaluate(async()=>{
  const headers={'Content-Type':'application/json',Authorization:'Bearer '+sessionStorage.officePair}
  const opts={method:'POST',headers,body:'{}'}
  const t=(await (await fetch('/snapshot',opts)).json()).tasks[0]
  const rejected=await fetch('/desk/update',opts)
  if(rejected.status!==404)throw Error('unexpected route')
  return {action:'decision',id:t.id,ref:t.ref,text:JSON.stringify({action:'allow',key:t.approvals[0].key})}
 })
 await btn(mobile,'允许一次').click()
 await mobile.getByText('decision accept',{exact:false}).first().waitFor()
 assert.equal(await mobile.evaluate(async data=>(await fetch('/command',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sessionStorage.officePair},body:JSON.stringify(data)})).status,stale),409)
 await mobile.fill('#more','long');await btn(mobile,'发送指令').click()
 await btn(mobile,'中断').click()
 await btn(mobile,'继续').click()
 await btn(mobile,'＋　派发任务').click()
 await mobile.fill('#task','second task');await btn(mobile,'确认派发').click()
 await mobile.waitForFunction(()=>document.querySelectorAll('#people button').length===2,null,{timeout:4500}).catch(async e=>{console.log(await mobile.locator('body').innerText());throw e})
 await tab('关闭并撤销')
 await btn(desktop,'开启配对').waitFor()
 assert(await mobile.evaluate(async()=>fetch('/').then(()=>false,()=>true)))
 console.log('PASS HTTPS mobile pairing, rejection of replay and wrong routes, approval, steer, interrupt, continue, dispatch, revoke')
 await mobile.close()
 await tab('关闭')
 await desktop.goto(base)
 await desktop.waitForURL(base+'/manage')
 assert(!files.some(url=>/three\.|room\.js|\.glb|\/assets\//.test(url)))
 desktop.setDefaultTimeout(60000)
 await tab('进入 3D')
 await desktop.waitForSelector('#enterOffice',{timeout:60000})
 await desktop.click('#enterOffice')
 await desktop.click('#officeMore summary')
 await desktop.click('[aria-controls=systemTools]')
 await desktop.click('[aria-controls=accessSettings]')
 await tab('性能与系统')
 await desktop.waitForFunction(()=>parseInt(document.querySelector('.syMeters strong')?.textContent)>0,{},{timeout:45000})
 await photo(desktop,'fps')
 await desktop.locator('#sySystem input[type=checkbox]').check()
 await tab('关闭')
 await desktop.waitForFunction(()=>parseInt(document.getElementById('syFPS').textContent)>0)
 await desktop.click('#officeMore summary')
 await tab('纯管理模式')
 await desktop.waitForFunction(()=>document.querySelectorAll('#people button').length===2)
 assert.deepEqual(errors,[])
 console.log('PASS 3D FPS, bidirectional mode switching, active session continuity')
 assert(newer('v1.10.0','1.9.0'));assert(!newer('v1.10.0-beta','1.9.0'))
 const cwd=await mkdtemp(join(root,'update-'))
 const git=(...args)=>execFileSync('git',args,{cwd,windowsHide:true,stdio:'pipe'}).toString().trim()
 // Avoid platform-specific symlink probes from git init on Windows test machines.
 async function emptyRepository(path){
  for(const dir of ['objects','refs/heads','refs/tags'])await mkdir(join(path,'.git',dir),{recursive:true})
  await writeFile(join(path,'.git','HEAD'),'ref: refs/heads/main\n')
  await writeFile(join(path,'.git','config'),'[core]\nrepositoryformatversion = 0\nsymlinks = false\n[user]\nemail = test@example.invalid\nname = Office QA\n')
 }
 await emptyRepository(cwd)
 for(const version of ['1.0.0','1.1.0']){
  await writeFile(join(cwd,'package.json'),JSON.stringify({version}))
  git('add','package.json');git('commit','-m',version);git('tag','v'+version)
 }
 const target=await mkdtemp(join(root,'clone-'))
 await emptyRepository(target)
 const before=process.cwd()
 try{
  process.chdir(target)
  execFileSync('git',['fetch','-q',cwd,'main']);execFileSync('git',['merge','--ff-only','FETCH_HEAD'])
  await writeFile('package.json','{"version":"1.2.0"}')
  execFileSync('git',['commit','-am','1.2'])
  execFileSync('git',['tag','v1.2.0'])
  process.chdir(cwd)
  const isolated=join(root,'user-worktree')
  git('worktree','add','--no-track','-b','office/test','--',isolated,'HEAD')
  await writeFile(join(isolated,'package.json'),'{"version":"user-edits"}')
  process.chdir(isolated)
  await assert.rejects(fastForward(target,'v1.2.0',()=>true),/main/)
  process.chdir(cwd)
  await writeFile('keep.txt','untouched')
  await assert.rejects(fastForward(target,'v1.2.0',()=>true),/本地改动/)
  await rm('keep.txt')
  await assert.rejects(fastForward(target,'v1.2.0',()=>false),/会话/)
  await fastForward(target,'v1.2.0',()=>true)
  assert.equal(JSON.parse(await readFile('package.json')).version,'1.2.0')
  assert.equal(JSON.parse(await readFile(join(isolated,'package.json'))).version,'user-edits')
  assert.equal(git('rev-parse','office/test'),git('rev-parse','v1.1.0'))
 }finally{process.chdir(before)}
 console.log('PASS isolated Release upgrade retains uncommitted worktree changes, dirty checkout and active-session safeguards')
}finally{
 await browser?.close();server.kill()
 await rm(root,{recursive:true,force:true,maxRetries:5})
}
