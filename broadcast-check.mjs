import {chromium} from 'playwright-core'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtemp,mkdir,rm} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {reason} from './broadcast.js'
assert(reason({mode:'background',control:true}))
assert(reason({control:true,status:'等待确认'}))
assert(reason({provider:'test'}))
assert.equal(reason({control:true,status:'工作中',canSteer:true}),'')
const live=process.argv.includes('--live'),audio=process.env.SYA_SPEECH_SAMPLE
const root=await mkdtemp(join(tmpdir(),'sya-radio-'))
const dirs=['Harbor','Maple'].map(s=>join(root,s))
for(const path of dirs)await mkdir(path)
const listener=createServer().listen(0,'127.0.0.1')
await once(listener,'listening')
const port=listener.address().port
listener.close()
const server=spawn(process.execPath,[live?'server.mjs':'fixture.mjs',...dirs.map(d=>'--project='+d)],{windowsHide:true,env:{...process.env,SYA_PORT:port,SYA_ACTIVITY:'off',SYA_PREVIEWS:'off'},stdio:['ignore','pipe','inherit']})
let browser,p
const out=process.env.SYA_SHOTS
const snap=async name=>{if(out)await p.screenshot({path:join(out,name+'.jpg'),quality:95})}
try{
 await once(server.stdout,'data')
 const args=['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']
 if(audio)args.push('--use-file-for-fake-audio-capture='+resolve(audio))
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge',args})
 p=await browser.newPage({viewport:{width:1540,height:960}})
 const errors=[]
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack?.slice(0,500))})
 p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,260))})
 await p.addInitScript(()=>{if(self!==top)return;localStorage.officeTour='1';localStorage.officeQuality='1'})
 await p.route('**/room.js',async r=>{
  const res=await r.fetch()
  await r.fulfill({response:res,body:(await res.text()).replace('taskBoard=taskPanel(data=>{','window.qa={get board(){return taskBoard},get company(){return company}};taskBoard=taskPanel(data=>{')})
 })
 await p.goto('http://127.0.0.1:'+port)
 await p.waitForFunction(()=>window.qa?.company&&qa.board.connected()&&qa.board.projects().length===2,null,{timeout:85000})
 assert.equal(await p.evaluate(()=>qa.board.all().length),0)
 const ids=await p.evaluate(async()=>{
  const [a,b]=qa.board.projects()
  return Promise.all([qa.board.hire(a.key,'Codex','产品组','','准备汇报界面进度。禁止使用工具，仅回复 READY_ONE'),qa.board.hire(b.key,'Codex','工程组','','准备汇报功能进度。禁止使用工具，仅回复 READY_TWO')])
 })
 const done=async marker=>p.waitForFunction(([ids,marker])=>ids.every(id=>{
  const t=qa.board.get(id)
  if(t?.status==='出错')throw Error(t.problem)
  return t?.status==='已完成'&&t.answer?.includes(marker)
 }),[ids,marker],{timeout:100000})
 await done('READY_')
 console.log('Two isolated Codex sessions ready',live?'live':'fixture')
 await p.keyboard.press('F8')
 await p.waitForSelector('#coBroadcast',{timeout:10000})
 await p.click('#coRadioAll')
 assert.equal(await p.locator('.radioList input:checked').count(),2)
 if(live&&audio){
  await p.click('#coMic')
  await p.waitForSelector('#coMic[aria-pressed=true]',{timeout:6000})
  await p.waitForTimeout(2350)
  await snap('radio-voice')
  await p.click('#coMic')
  await p.waitForFunction(()=>document.querySelector('#coMic').textContent==='开始听写')
  const line=await p.inputValue('#coBroadcast')
  console.log('Local speech result',line,await p.innerText('#coListening'))
  assert(line.length>1)
  assert(await p.evaluate(()=>qa.board.all().every(t=>t.round===1)))
 }
 const text='请大家汇报工作进度。仅回复 RADIO_OK，不调用工具，不访问文件。'
 await p.fill('#coBroadcast',text)
 await snap('radio')
 let consent=false,dialogs=0
 p.on('dialog',async d=>{dialogs++;if(consent)await d.accept();else await d.dismiss()})
 if(!live){
  await p.evaluate(()=>localStorage.officePlayOnly='1')
  await p.click('#coSendRadio')
  assert.match(await p.innerText('#coReceipt'),/娱乐模式/)
  assert.equal(dialogs,0)
  assert(await p.evaluate(()=>qa.board.all().every(t=>t.round===1)))
  await p.evaluate(()=>localStorage.officePlayOnly='0')
  console.log('PASS 22 practice broadcast kept both rounds unchanged')
 }
 await p.click('#coSendRadio')
 assert.equal(dialogs,1)
 assert(await p.evaluate(()=>qa.board.all().every(t=>t.round===1)))
 consent=true
 await p.click('#coSendRadio')
 await p.waitForFunction(()=>document.querySelector('#coReceipt').textContent.includes('已提交 2'))
 await done('RADIO_OK')
 assert.equal(dialogs,2)
 assert(await p.evaluate(()=>qa.board.all().every(t=>t.round===2)))
 await p.waitForFunction(()=>document.querySelectorAll('.radioList em').length===2&&[...document.querySelectorAll('.radioList em')].every(n=>n.textContent==='已回复'),null,{timeout:6400})
 await snap('radio-sent')
 console.log('PASS cancelled once, confirmed once, two different projects replied RADIO_OK')
 assert.deepEqual(errors,[])
} catch(e){
 if(p)console.log(await p.evaluate(()=>[document.querySelector('#coListening')?.textContent,document.querySelector('#coReceipt')?.textContent,window.qa?.board?.all().map(t=>[t.status,t.round])]).catch(()=>{}))
 throw e
} finally{
 await browser?.close();server.kill()
 await rm(root,{recursive:true,force:true,maxRetries:4})
}