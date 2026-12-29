// Integrated dependency, visual comparison and project history checks. Fixture
// providers only. Closing the page below must not be what triggers a handoff.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdir,mkdtemp,writeFile,rm} from 'node:fs/promises'
import {setTimeout as wait} from 'node:timers/promises'
import {chromium} from 'playwright-core'

const root=await mkdtemp(join(tmpdir(),'office-deps-'))
const dirs=['Harbor','Maple'].map(n=>join(root,n))
for(const d of dirs)await mkdir(d)
await writeFile(join(dirs[0],'fixture-review.js'),'// archived\nlet old = 1\n')
const socket=createServer().listen(0,'127.0.0.1')
await once(socket,'listening')
const port=socket.address().port
socket.close()
const base='http://127.0.0.1:'+port
const server=spawn(process.execPath,['fixture.mjs',...dirs.map(d=>'--project='+d)],{
 env:{...process.env,SYA_PORT:port,SYA_ACTIVITY:'off',SYA_REVIEW_FIXTURE:'1',SYA_PREVIEWS:'on'},
 windowsHide:true,stdio:['ignore','pipe','inherit']})
async function api(path,data={},code=200){
 const res=await fetch(base+'/desk/'+path,{method:'POST',body:JSON.stringify(data),headers:{Origin:base,'Content-Type':'text/plain'}})
 const value=await res.json()
 assert.equal(res.status,code,JSON.stringify(value).slice(0,220))
 return value
}
let p,browser
const errors=[]
try{
 await once(server.stdout,'data')
 const [{key},{key:other}]=(await api('snapshot')).projects
 const command=(id,action,text,ref=1)=>api('command',{id,action,ref,text})
 const job=(data,code)=>api('project',{key,...data},code)
 const fetchView=()=>api('projects',{key})
 const until=async cond=>{
  for(let n=0;n<180;n++){
   const v=await fetchView()
   if(cond(v))return v
   await wait(60)
  }
  throw Error('Timed out '+cond)
 }
 const run=async(text,project=key)=>(await api('command',{action:'run',provider:'Codex',project,text})).id
 const grant=async(id,round=1)=>{
  const gate=(await fetchView()).tasks.find(t=>t.id===id).approvals[0]
  await command(id,'decision',JSON.stringify({key:gate.key,action:'allow'}),round)
 }
 const [a,b,ui,test,sibling]=await Promise.all(['approval-check','approval-check','修复登录页','验证表单','发布说明'].map(text=>run(text)))
 const outsider=await run('其他项目',other)
 await until(v=>v.tasks.filter(t=>t.approvals?.length).length===2&&v.reports.length===3)
 const gate={action:'depend',target:ui,round:1,accept:false,text:'连接登录接口',needs:[{id:a,round:1},{id:b,round:1}]}
 await job({...gate,target:outsider},409)
 await job({...gate,needs:[{id:outsider,round:1}]},409)
 await job({...gate,needs:[{id:a,round:2}]},409)
 await job({...gate,needs:[{id:a,round:1},{id:a,round:1}]},409)
 await job({...gate,round:99},409)
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 const prompts=[]
 async function open(){
  p=await browser.newPage({viewport:{width:1340,height:860}})
  p.setDefaultTimeout(13000)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('dialog',async d=>{prompts.push(d.message());await d.accept()})
  await p.goto(base+'/manage')
  await p.waitForSelector('#people button')
  await p.click('#openProjects')
  await p.waitForSelector('.prBoard')
  await p.selectOption('#prScope',key)
  await p.locator('#prCenter [data-agent="'+a+'"]').waitFor()
 }
 const click=name=>p.locator('#prCenter').getByRole('button',{name,exact:true}).first().click()
 const photo=async name=>{
  if(process.env.SYA_TEST_SHOTS)await p.screenshot({path:join(process.env.SYA_TEST_SHOTS,'workflow-'+name+'.jpg'),quality:92})
 }
 await open()
 await click('任务依赖')
 await p.selectOption('#prGate','complete')
 await p.selectOption('#prTarget',ui)
 for(const id of [a,b])await p.check('.prNeeds input[value="'+id+'"]')
 await p.fill('#prInstructions',gate.text)
 await click('确认安排')
 await p.waitForSelector('.prStep[data-state=waiting]')
 assert.equal(prompts.length,1)
 assert(prompts[0].includes(gate.text)&&prompts[0].includes('Harbor'))
 const first=(await fetchView()).dependencies[0]
 await photo('chain')
 assert.equal(first.needs.length,2)
 await job(gate,409)
 await job({...gate,target:test,text:'运行端到端测试',accept:true,needs:[{id:ui,round:2,via:first.id}]})
 await job({...gate,target:sibling,needs:[{id:test,round:2,via:first.id}]},409)
 assert.equal((await api('projects',{key:other})).dependencies.length,0)
 await click('返回任务看板')
 await p.waitForSelector('.prLane:nth-child(1) article:nth-of-type(2)')
 await photo('schedule')
 await p.close();p=null
 await grant(a)
 await until(v=>v.reports.some(r=>r.id===a))
 assert.equal((await fetchView()).tasks.find(t=>t.id===ui).ref,1)
 await grant(b)
 const view=await until(v=>v.dependencies.find(j=>j.id===first.id).state==='done')
 assert.equal(view.reports.filter(r=>r.id===ui&&r.round===2).length,1)
 assert.equal(view.reports.find(r=>r.id===ui&&r.round===2).title,gate.text)
 assert.equal(view.tasks.find(t=>t.id===test).ref,1)
 await job({action:'accept',ref:ui+'/1',accepted:true})
 assert.equal((await fetchView()).tasks.find(t=>t.id===test).ref,1)
 await job({action:'accept',ref:ui+'/2',accepted:true})
 await job({action:'accept',ref:ui+'/2',accepted:true})
 await until(v=>v.dependencies.every(j=>j.state==='done'))
 assert.equal((await fetchView()).tasks.find(t=>t.id===test).ref,2)
 console.log('PASS 11 two upstream sessions, explicit confirmation, background handoff, chained review, stale and duplicate protection')
 const enroll=(target,need,accept=true)=>job({...gate,accept,target,needs:[need]})
 const cancel=await enroll(sibling,{id:a,round:1})
 await job({action:'cancel-dependency',id:cancel.id,key:other},409)
 await job({action:'cancel-dependency',id:cancel.id})
 await job({action:'accept',ref:a+'/1',accepted:true})
 const stale=await enroll(sibling,{id:b,round:1})
 await command(b,'steer','手工继续')
 await until(v=>v.dependencies.find(j=>j.id===stale.id).reason==='stale')
 const stop=await run('long')
 const stopped=await enroll(sibling,{id:stop,round:1},false)
 await command(stop,'stop')
 await until(v=>v.dependencies.find(j=>j.id===stopped.id).state==='blocked')
 const budget=await enroll(sibling,{id:test,round:2})
 const prefs=(await fetchView()).prefs
 await job({action:'configure',prefs:{...prefs,tokens:1}})
 await job({action:'accept',ref:test+'/2',accepted:true})
 await until(v=>v.dependencies.find(j=>j.id===budget.id).reason==='budget')
 await job({action:'configure',prefs})
 assert.equal((await fetchView()).tasks.find(t=>t.id===sibling).ref,1)
 const closed=await enroll(sibling,{id:b,round:2})
 await command(b,'close','',2)
 await until(v=>v.dependencies.find(j=>j.id===closed.id).state==='blocked')
 assert.equal((await fetchView()).tasks.find(t=>t.id===sibling).ref,1)
 console.log('PASS 11 cancellation, project isolation, budget, owner change, stop and departure never launch downstream')
 // The sample browser is an isolated page created by this test. Only its
 // rendered outputs are published in the temporary workspace.
 const demo=await browser.newPage({viewport:{width:360,height:420}})
 await demo.setContent('<style>*{box-sizing:border-box}body{margin:0;padding:80px 30px;background:#eff2f6;font:15px Arial;color:#202938}main{width:440px;margin:auto;padding:24px;background:white;border-radius:16px}input,button{font:inherit;width:100%;margin-top:14px;border:1px solid #d3d7df;padding:12px;border-radius:8px}button{background:#0963cb;color:white}</style><main><h2>Harbor</h2>Sign in<input placeholder="Email"><button>Continue</button></main>')
 const request='修复登录页的移动端布局'
 const images=await run(request)
 for(const n of [1,2]){
  if(n===2){
   await demo.addStyleTag({content:'main{width:100%}'})
   await command(images,'steer',request)
  }
  await until(v=>v.tasks.find(t=>t.id===images).approvals?.length)
  await demo.screenshot({path:join(dirs[0],'login-screen.png')})
  await grant(images,n)
  await until(v=>v.reports.some(r=>r.id===images&&r.round===n))
 }
 await demo.close()
 await command(images,'steer','monitor-check',2)
 await until(v=>v.reports.some(r=>r.id===images&&r.round===3))
 await command(images,'steer','code-review-check',3)
 await until(v=>v.reports.some(r=>r.id===images&&r.round===4))
 await open()
 await click('代码验收')
 await p.selectOption('#prReview',images+'/2')
 await p.waitForFunction(()=>[...document.querySelectorAll('.prPhoto img')].filter(el=>el.naturalWidth>0).length===2)
 assert.equal(await p.inputValue('#prBaseline'),images+'/1')
 const urls=await p.locator('.prPhoto img').evaluateAll(list=>list.map(s=>s.getAttribute('src')))
 assert(urls[0]!==urls[1]&&urls.every(url=>url.startsWith('/output/'+key+'/')))
 await p.locator('.prPhoto button').first().click()
 await p.waitForSelector('.prPhoto .expanded')
 await p.locator('.prPhoto button').first().click()
 await photo('compare')
 await p.selectOption('#prReview',images+'/3')
 await p.waitForSelector('.prPhoto img[src^="/conversation-image/"]')
 await p.selectOption('#prReview',images+'/4')
 await p.waitForSelector('.prDiff .minus')
 assert.match(await p.innerText('.prDiff .minus'),/old = 1/)
 assert.match(await p.innerText('.prDiff .plus'),/old = 2/)
 await p.locator('.prRun pre').nth(1).waitFor()
 assert((await p.locator('.prRun pre').allTextContents()).every(t=>t.includes('1 test passed')))
 await p.locator('.prDiff').scrollIntoViewIfNeeded()
 await photo('patch')
 await p.selectOption('#prBaseline','')
 await p.waitForFunction(()=>document.querySelectorAll('.prRun').length===1)
 console.log('PASS 12 project screenshot, session image, baseline, terminal and true patch panes')
 await click('项目时间线')
 await p.selectOption('#prPerson',images)
 assert.equal(await p.locator('.prEvent').count(),4)
 assert.match(await p.innerText('.prTimeline'),/fixture-review\.js/)
 await p.selectOption('#prPerson',a)
 assert.match(await p.innerText('.prTimeline'),/93 tokens/)
 await p.fill('#prDay','2020-01-01')
 await p.waitForSelector('.prTimeline p')
 assert.equal(await p.locator('.prEvent').count(),0)
 await p.fill('#prDay','')
 await p.selectOption('#prPerson','')
 await p.waitForSelector('.prEvent')
 assert(!(await p.innerText('.prTimeline')).includes('其他项目'))
 await photo('timeline')
 await p.setViewportSize({width:390,height:844})
 await p.selectOption('#prPerson',images)
 await click('查看交付')
 await p.waitForSelector('.prDiff')
 assert.equal(await p.inputValue('#prReview'),images+'/4')
 assert(await p.evaluate(()=>{const el=document.querySelector('#prCenter>section');return el.scrollWidth<=el.clientWidth+2}))
 await photo('narrow')
 assert.deepEqual(errors,[])
 console.log('PASS 14 real per-turn file names and usage, person/day filters, mobile layout and exact review links')
}finally{
 await browser?.close()
 server.kill()
 await rm(root,{recursive:true,force:true,maxRetries:5})
}
