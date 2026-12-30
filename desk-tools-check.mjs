// Browser-level fixture. Discovery is off and the server runs an isolated local transport.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdir,writeFile,mkdtemp,rm} from 'node:fs/promises'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright-core'
const root=await mkdtemp(join(tmpdir(),'office-layout-'))
const dirs=['Motion Studio','Atlas'].map(name=>join(root,name))
for(const path of dirs)await mkdir(path)
await writeFile(join(dirs[0],'fixture-review.js'),'// archived\nlet old = 1\n')
const free=createServer().listen(0,'127.0.0.1')
await once(free,'listening')
const port=free.address().port
free.close()
const base='http://127.0.0.1:'+port
const server=spawn(process.execPath,['fixture.mjs',...dirs.map(p=>'--project='+p)],{
 env:{...process.env,SYA_PORT:port,SYA_ACTIVITY:'off',SYA_PREVIEWS:'on',SYA_REVIEW_FIXTURE:'1',SYA_TEST_DISPATCH_HOME:root},windowsHide:true,stdio:['ignore','pipe','inherit']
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

 const get=async id=>(await api('snapshot')).tasks.find(t=>t.id===id)
 async function until(read){
  for(let i=0;i<140;i++){
   const value=await read()
   if(value)return value
   await new Promise(r=>setTimeout(r,100))
  }
  throw Error('Timed out '+read)
 }
 const one=await run(a,'code-review-check'),two=await run(b,'long'),three=await run(b,'approval-check'),four=await run(a,'error-check')
 await until(async()=> (await get(one)).status==='已完成'&&(await get(three)).approvals?.length&&(await get(four)).status==='出错')
 const groups=(await api('brief')).groups
 for(const [key,id] of [['work',two],['wait',three],['review',one],['issue',four]])
  assert.deepEqual(groups[key].map(t=>t.id),[id])
 console.log('PASS 13 running, approval, failed, pending delivery grouped by real fixture state')
 const attach={action:'steer',ref:1,id:one,project:a,provider:'Codex',text:'note',files:[{name:'test.md',text:'test'}],confirm:true}
 async function rejected(data,code,origin=base){
  const r=await fetch(base+'/desk/attachments',{method:'POST',headers:{Origin:origin,'Sec-Fetch-Site':'same-origin','Sec-Fetch-Dest':'empty','Content-Type':'application/json'},body:JSON.stringify({...attach,...data})})
  assert.equal(r.status,code,JSON.stringify(data))
 }
 await rejected({},403,'http://example.com')
 for(const fields of [{confirm:false},{files:[{name:'x.md',path:'test.md'}]},{files:[{name:'x.jpg',jpeg:'bad'}]},{files:[{name:'../x.txt',text:'xyz'}]}])await rejected(fields,400)
 for(const fields of [{project:b},{ref:9},{provider:'Claude'}])await rejected(fields,409)
 assert.equal((await get(one)).ref,1)
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 const errors=[],dialogs=[]
 const p=await browser.newPage({viewport:{width:1366,height:800}})
 p.setDefaultTimeout(13500)
 p.on('pageerror',e=>errors.push(e.message))
 await p.addInitScript(()=>{if(self===top&&location.protocol==='http:'){localStorage.officeQuality='0';localStorage.officeTour='1'}})
 const shot=async name=>{if(process.env.SYA_TEST_SHOTS)await p.screenshot({path:join(process.env.SYA_TEST_SHOTS,name+'.jpg'),quality:90,animations:'disabled'})}
 await p.goto(base+'/manage')
 await p.click('#briefChip')
 await p.waitForSelector('#officeTools .toolsRows button')
 assert.equal(await p.locator('#officeTools .toolsRows button').count(),4)
 await shot('13-brief')
 await p.click('#officeTools .toolsMetrics button[data-kind=wait]')
 assert.equal(await p.locator('#officeTools .toolsRows button').count(),1)
 await p.click('#officeTools .toolsRows button')
 await p.waitForSelector('#detail .review')
 await p.click('#add')
 await p.selectOption('#project',a)
 await p.fill('#task','核对截图和说明')
 async function attachFiles(input){
  await p.locator(input).evaluate(async el=>{
   const data=new DataTransfer()
   data.items.add(new File(['baseline_proposal_42'], 'notes.md',{type:'text/markdown'}))
   el.dispatchEvent(new DragEvent('drop',{dataTransfer:data,bubbles:true,cancelable:true}))
   const canvas=document.createElement('canvas')
   canvas.width=180;canvas.height=96
   const g=canvas.getContext('2d')
   g.fillStyle='#244571';g.fillRect(0,0,180,96);g.fillStyle='#fff';g.font='20px sans-serif';g.fillText('Review',12,48)
   const files=new DataTransfer()
   files.items.add(new File([await new Promise(r=>canvas.toBlob(r))],'screen.png',{type:'image/png'}))
   el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:files,bubbles:true,cancelable:true}))
  })
  await p.waitForSelector('.fileStrip img:visible')
  assert.equal(await p.locator('.fileStrip:visible .fileItem').count(),2)
 }
 await attachFiles('#task')
 await p.selectOption('#project',b)
 assert.equal(await p.locator('.fileStrip:visible').count(),0)
 await p.selectOption('#project',a)
 await p.waitForSelector('.fileStrip img:visible')
 await shot('10-attach')
 await p.click('#dispatch .fileItem:first-child button:last-child')
 assert.equal(await p.textContent('dialog.filePreview pre'),'baseline_proposal_42')
 await p.keyboard.press('Escape')
 await p.click('#dispatch .fileItem img')
 await p.waitForFunction(()=>document.querySelector('dialog.filePreview img')?.naturalWidth===180)
 await p.keyboard.press('Escape')
 await p.waitForSelector('#dispatch .fileItem')
 let agree=false
 p.on('dialog',async d=>{dialogs.push(d.message());await (agree?d.accept():d.dismiss())})
 await p.click('#startJob')
 await p.waitForSelector('#startJob:enabled')
 assert(dialogs[0].includes('Motion Studio')&&dialogs[0].includes('notes.md'))
 assert.equal((await api('snapshot')).tasks.length,4)
 assert.equal(await p.locator('.fileStrip:visible .fileItem').count(),2)
 agree=true
 await p.click('#startJob')
 const t=await until(async()=>(await api('snapshot')).tasks.find(t=>t.text.includes('verified attachment')))
 assert(t.text.includes('baseline_proposal_42')&&t.key===a)
 await p.waitForSelector('#more')
 await p.fill('#more','请核对材质')
 await attachFiles('#more')
 await p.click('#send .fileStrip button:first-child')
 assert.equal(await p.locator('.fileStrip:visible .fileItem').count(),1)
 await p.click('#send button.ink')
 await until(async()=>{const s=await get(t.id);return s.ref===2&&s.text.includes('verified attachment')&&!s.text.includes('baseline_proposal_42')})
 console.log('PASS 10 paste, drag, preview, cancel, draft isolation, remove, native JPEG, new and existing session, refusal of stale or invalid uploads')
 await api('command',{action:'close',id:one,ref:1})
 async function find(q,type){
  await p.keyboard.press('Control+k')
  await p.fill('#commandMenu input',q)
  const item=p.locator('#commandList [data-type='+type+']').first()
  await item.waitFor()
  return item
 }
 await p.evaluate(project=>localStorage.setItem('office-tickets-v1',JSON.stringify([{id:'local-card',project,lane:0,text:'Prepare ticket_42'}])),b)
 await (await find('ticket_42','ticket')).click()
 await p.waitForSelector('#prCenter article[data-ticket="local-card"]:focus')
 await p.keyboard.press('Escape')
 const row=await find('fixture-review.js','file')
 await shot('14-files')
 await row.click()
 await p.waitForSelector('#prReview')
 assert.equal(await p.inputValue('#prReview'),one+'/1')
 await p.keyboard.press('Escape')
 await (await find('baseline_proposal_42','message')).click()
 await p.waitForSelector('#more')
 await (await find('baseline_proposal_42','delivery')).click()
 await p.waitForSelector('#prReview')
 assert.equal(await p.inputValue('#prReview'),t.id+'/1')
 await p.keyboard.press('Escape')
 console.log('PASS 14 search saved ticket, earlier conversation, historical delivery, closed session file, exact review round')
 const request=(await get(three)).approvals[0]
 await api('command',{action:'decision',id:three,ref:1,text:JSON.stringify({key:request.key,action:'deny'})})
 await api('command',{action:'stop',id:two,ref:1})
 await api('project',{action:'accept',key:a,ref:one+'/1',accepted:true})
 assert(!(await api('brief')).groups.review.some(t=>t.id===one))
 const events=await api('journal')
 for(const [action,id] of [['run',one],['deny',three],['stop',two],['accept',one],['close',one]])assert(events.some(e=>e.action===action&&e.id===id))
 assert(!JSON.stringify(events).includes('baseline_proposal_42'))
 await (await find('操作记录','action')).click()
 await p.waitForSelector('#officeTools [data-action=deny]')
 await shot('17-journal')
 console.log('PASS 17 actions are attributed and ordered, approvals, interrupt, close and review, no attachment contents')
 await p.evaluate(()=>localStorage.officeMode='office')
 await p.goto(base+'/')
 await p.waitForSelector('#quickTask:enabled',{timeout:90000})
 await p.click('#quickTask')
 await p.waitForSelector('#composer textarea')
 await p.selectOption('select#workspace',b)
 await p.fill('#composer textarea','检查参考文件')
 await attachFiles('#composer textarea')
 await shot('10-workbench')
 await p.click('#run')
 await until(async()=>(await api('snapshot')).tasks.some(s=>s.key===b&&s.text.includes('verified attachment')))
 assert(dialogs.at(-1).includes('Atlas'))
 assert.deepEqual(errors,[])
 console.log('PASS 10 3D workbench → selected project, receipt, no page errors')
}finally{await browser?.close();server.kill();await rm(root,{force:true,recursive:true,maxRetries:5,retryDelay:180})}
