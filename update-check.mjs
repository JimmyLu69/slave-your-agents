// Opt-in network regression. Real GitHub release, isolated checkout, no desktop installer.
// The current web client controls the updater for an older, clean installation.
import {chromium} from 'playwright-core'
import {mkdtempSync,writeFileSync,readFileSync,mkdirSync,realpathSync} from 'node:fs'
import {rm} from 'node:fs/promises'
import {execFileSync,spawn} from 'node:child_process'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {join,resolve,basename,dirname} from 'node:path'
import assert from 'node:assert/strict'
import {updater} from './updates.mjs'

const home=process.cwd()
mkdirSync('dist',{recursive:true})
const parent=realpathSync.native('dist')
assert.equal(dirname(parent),realpathSync.native(home))
const folder=mkdtempSync(join(parent,'office-upgrade-'))
const from=process.argv[2]||'v1.7.1'
assert.match(from,/^v\d+\.\d+\.\d+$/)
const git=(...args)=>execFileSync('git',args,{cwd:folder,windowsHide:true,encoding:'utf8',timeout:120000}).trim()
const shots=process.env.SYA_SHOTS&&resolve(process.env.SYA_SHOTS)
let server,browser
try{
 git('clone','-q','--no-local','--no-checkout',home,'.')
 git('switch','-q','-C','main',from+'^{commit}')
 mkdirSync(join(folder,'studio'),{recursive:true})
 writeFileSync(join(folder,'studio','local.txt'),'saved')
 writeFileSync(join(folder,'.env'),'OFFICE_UPGRADE_TEST=1')
 const tcp=createServer().listen(0,'127.0.0.1')
 await once(tcp,'listening')
 const port=tcp.address().port
 tcp.close()
 server=spawn(process.execPath,['server.mjs','--project='+join(folder,'studio')],{cwd:home,
  env:{...process.env,SYA_PORT:port,SYA_ACTIVITY:'off'},windowsHide:true,stdio:['ignore','pipe','inherit']})
 await once(server.stdout,'data')
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 const page=await browser.newPage({viewport:{width:1440,height:900}})
 page.setDefaultTimeout(25000)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 process.chdir(folder)
 let idle=false,calls=0,posts=0
 const app=updater(()=>idle)
 // Only bridge transport. Both check and install use the production updater in the checkout.
 await page.route(/\/desk\/(update|version)$/,async route=>{
  const req=route.request(),args=JSON.parse(req.postData())
  assert.equal(req.method(),'POST')
  try{
   if(req.url().endsWith('/version')){
    calls++
    return await route.fulfill({json:{...await app.check(args.force),idle}})
   }
   posts++
   await route.fulfill({json:await app.install(args.tag)})
  }catch(e){errors.push(e.message);await route.fulfill({status:409,json:{error:e.message}})}
 })
 await page.goto('http://127.0.0.1:'+port+'/manage')
 const open=async()=>{
  if(!await page.locator('#checkUpdates').isVisible())await page.click('#manageMore')
  await page.click('#checkUpdates')
  await page.locator('#sySystem').getByText('当前 v',{exact:false}).waitFor()
 }
 await page.waitForSelector('#checkUpdates:not([hidden])',{state:'attached'})
 assert.equal(calls,0)
 await open()
 const result=await app.check()
 assert.equal(result.method,'git')
 assert(result.available&&'v'+result.installed===from)
 const upgrade=page.locator('#sySystem').getByRole('button',{name:'更新至 '+result.tag})
 assert(await upgrade.isDisabled())
 page.once('dialog',d=>d.dismiss())
 await page.locator('#autoInstall').click()
 assert(!await page.locator('#autoInstall').isChecked())
 await page.evaluate(()=>{localStorage.officeBlinds='down'})
 page.once('dialog',d=>d.accept())
 await Promise.all([page.waitForResponse(r=>r.url().endsWith('/desk/version')),page.locator('#autoInstall').click()])
 assert.equal(posts,0)
 if(shots)await page.screenshot({path:join(shots,'blocked-update.jpg')})
 idle=true
 await page.reload()
 await page.waitForFunction(()=>document.querySelector('#checkUpdates')?.title==='重启生效',null,{timeout:105000}).catch(e=>{throw Error(errors.join(', ')||e.message)})
 assert.equal(posts,1)
 assert.equal(git('status','--porcelain'),'')
 assert.equal(readFileSync('studio/local.txt','utf8'),'saved')
 assert.equal(readFileSync('.env','utf8'),'OFFICE_UPGRADE_TEST=1')
 assert.equal(JSON.parse(readFileSync('package.json')).version,result.tag.slice(1))
 assert.equal(git('rev-parse','HEAD'),git('rev-parse','refs/office/releases/'+result.tag+'^{commit}'))
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage['office-design-saves-v1'])[0].settings.officeBlinds),'down')
 await open()
 assert(!await upgrade.count())
 if(shots)await page.screenshot({path:join(shots,'updated.jpg')})
 await page.reload()
 await page.waitForFunction(()=>document.querySelector('#checkUpdates')?.title==='重启生效')
 assert.equal(posts,1)
 assert.deepEqual(errors,[])
 console.log('PASS auto-update',from,'to',result.tag,git('rev-parse','--short','HEAD'),'opt-in, busy deferral, saved preferences, studio and .env, no repeat install')
}finally{
 process.chdir(home)
 await browser?.close()
 if(server&&server.exitCode===null){server.kill();await once(server,'exit').catch(()=>{})}
 const temp=realpathSync.native(folder)
 assert(dirname(temp)===parent&&/^office-upgrade-[a-zA-Z0-9]+$/.test(basename(temp)))
 await rm(temp,{recursive:true,force:true,maxRetries:6})
}
