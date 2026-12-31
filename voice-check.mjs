// Run in a private fixture office. SYA_SPEECH_SAMPLE optionally exercises the
// real Windows recognizer using a WAV in place of the user's microphone.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtemp,rm} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {createServer} from 'node:net'
import {challenge,readReply} from './office-talk.js'

const task={id:'1',provider:'Codex',project:{key:'a'}}
const sample=challenge(task,'继续工作',0)
const result={...task,messages:[{role:'user',text:sample.text},{role:'assistant',text:sample.tag+' first\n'+sample.next+' second'}]}
assert.deepEqual(readReply(result,sample),{reply:'first',draft:'second'})
assert.equal(readReply({...result,id:'2'},sample),null)
assert.equal(readReply({...result,messages:[...result.messages,{role:'user',text:'new turn'}]},sample),null)
assert.equal(readReply({...task,answer:'fixture '+sample.text},sample),null)
assert.equal(readReply({...task,answer:sample.tag+' 略',stream:'略'},sample),null)

const root=await mkdtemp(join(tmpdir(),'office-voice-'))
const free=createServer().listen(0,'127.0.0.1')
await once(free,'listening')
const port=free.address().port,base='http://127.0.0.1:'+port
free.close()
const server=spawn(process.execPath,['fixture.mjs','--project='+root],{
 env:{...process.env,SYA_PORT:port,SYA_ACTIVITY:'off',SYA_PREVIEWS:'off'},windowsHide:true,stdio:['ignore','pipe','inherit']
})
let browser,p
try{
 await once(server.stdout,'data')
 const args=['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']
 const audio=process.env.SYA_SPEECH_SAMPLE
 if(audio)args.push('--use-file-for-fake-audio-capture='+resolve(audio))
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge',args})
 p=await browser.newPage({viewport:{width:1280,height:800}})
 p.setDefaultTimeout(20000)
 const errors=[],sent=[],clips=[]
 const snap=async name=>{if(process.env.SYA_SHOTS)await p.screenshot({path:join(process.env.SYA_SHOTS,name+'.jpg'),quality:94})}
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack?.slice(0,320))})
 p.on('request',r=>{
  if(r.url().includes('/steer/'))sent.push([r.url(),r.postData()])
  if(r.url().endsWith('/dictation'))clips.push(r.postDataBuffer().length)
 })
 await p.addInitScript(()=>{
  if(self!==top)return
  localStorage.officeTour='1';localStorage.officeQuality='0';localStorage.officeLanguage='zh-CN'
  const get=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
  window.tracks=[]
  navigator.mediaDevices.getUserMedia=async c=>{
   const s=await get(c)
   tracks.push(...s.getTracks());return s
  }
 })
 if(!audio)await p.route('**/dictation',r=>r.fulfill({json:{text:'请继续工作'}}))
 await p.route('**/room.js',async r=>{
  const res=await r.fetch()
  await r.fulfill({response:res,body:(await res.text()).replace('taskBoard=taskPanel(data=>{',`
   window.qa={get board(){return taskBoard},visitWorker,openPanel,
    aim(id){
     const {actor,m}=currentSeats().find(s=>s.id===id)
     const h=m?.joints.Head||actor.getObjectByName('Head')||actor.getObjectByName('mixamorigHead')
     const d=h.getWorldPosition(new T.Vector3()).sub(cam.position)
     yaw=Math.atan2(-d.x,-d.z);pitch=Math.atan2(d.y,Math.hypot(d.x,d.z))
     return badges.pick(innerWidth/2,innerHeight/2)===id
    },
    open:id=>quickEmployee.open(id),
    center:()=>badges.pick(innerWidth/2,innerHeight/2)
   }
   taskBoard=taskPanel(data=>{`)})
 })
 await p.goto(base)
 await p.waitForFunction(()=>window.qa?.board?.connected()&&qa.board.projects().length>0,null,{timeout:85000})
 const hire=text=>p.evaluate(text=>qa.board.hire(qa.board.projects()[0].key,'Codex','','',text),text)
 const id=await hire('long'),next=await hire('other')
 await p.waitForFunction(([id,next])=>qa.board.canSteer(qa.board.get(id))&&qa.board.get(next)?.status==='已完成',[id,next])
 await p.evaluate(id=>qa.visitWorker(id),id)
 await p.waitForFunction(id=>qa.aim(id),id)
 await p.keyboard.down('t')
 await p.waitForSelector('#employeeMic[aria-pressed=true]')
 await p.waitForTimeout(audio?2410:620)
 await snap('listening')
 await p.keyboard.up('t')
 await p.waitForFunction(()=>!document.querySelector('#employeeMic').classList.contains('listening'))
 const field=p.locator('#employeeMenu textarea'),send=p.locator('#employeeMenu button[type=submit]')
 const words=await field.inputValue()
 assert(words.length>1,await p.innerText('#employeeMenu'))
 assert.equal(sent.length,0);assert.equal(clips.length,1);assert(clips[0]>=6400)
 assert(await p.evaluate(()=>tracks.every(t=>t.readyState==='ended')))
 console.log('PASS hold T, release, local preview, microphone off',audio?'Windows speech':'fixture',words)
 await p.check('#talkBack')
 await field.fill(words+'，现在！')
 await send.click()
 await p.waitForSelector('#talkCounter:visible')
 await snap('reply')
 assert.equal(await p.innerText('#talkReply'),'老板，编译器可不听我的。')
 assert.equal(await p.innerText('#talkCounter bdi'),'1 / 3')
 assert.equal(sent.length,1)
 assert(sent[0][0].includes('/steer/'+id+'/'))
 assert(sent[0][1].startsWith(words+'，现在！'))
 for(const level of ['辛辣讽刺','火力全开']){
  await p.click('#talkCounter')
  assert.equal(await field.inputValue(),'那你嘴上的进度条怎么跑这么快？')
  const count=sent.length
  await p.waitForTimeout(280)
  assert.equal(sent.length,count)
  await send.click()
  await p.waitForSelector('#talkCounter:visible')
  assert(sent.at(-1)[1].includes(level))
  assert.equal(await p.innerText('#talkCounter bdi'),sent.length+' / 3')
 }
 assert.equal(sent.length,3)
 assert.equal(await p.evaluate(id=>qa.board.get(id).round,next),1)
 console.log('PASS reply from the addressed turn, three levels, manual sends only')
 await p.keyboard.press('Escape')
 await p.waitForSelector('#employeeMenu',{state:'hidden'})
 await p.evaluate(id=>qa.open(id),next)
 await p.click('#employeeMic')
 await p.waitForSelector('#employeeMic[aria-pressed=true]')
 await p.keyboard.press('Escape')
 await p.waitForFunction(()=>tracks.every(t=>t.readyState==='ended'))
 await p.waitForSelector('#employeeMenu',{state:'hidden'})
 await p.evaluate(id=>qa.open(id),next)
 await p.locator('#employeeMenu .employeeActions').getByText('追加任务',{exact:true}).click()
 assert(!await p.isChecked('#talkBack'))
 await field.fill('请确认这条普通消息')
 await send.click()
 await p.waitForSelector('#employeeMenu',{state:'hidden'})
 await p.waitForFunction(id=>qa.board.get(id)?.round===2&&qa.board.get(id)?.status==='已完成',next)
 assert(sent.at(-1)[0].includes('/steer/'+next+'/'))
 assert.equal(sent.at(-1)[1],'请确认这条普通消息')
 await p.evaluate(id=>qa.open(id),next)
 await p.locator('#employeeMenu .employeeActions').getByText('追加任务',{exact:true}).click()
 await p.check('#talkBack')
 await field.fill('你倒挺会给自己放假。')
 await send.click()
 await p.waitForSelector('#talkCounter:visible')
 await p.waitForFunction(id=>qa.board.get(id)?.round===3&&qa.board.get(id)?.status==='已完成',next)
 assert(await p.isEnabled('#employeeMic'))
 await p.keyboard.press('Escape')
 await p.waitForSelector('#employeeMenu',{state:'hidden'})
 console.log('PASS idle session, ordinary message unchanged and reply after completion')
 await p.evaluate(id=>{qa.board.select(id);qa.openPanel(true)},id)
 await p.click('#taskMic')
 await p.waitForSelector('#taskMic[aria-pressed=true]')
 await snap('task-voice')
 await p.evaluate(id=>qa.board.select(id),next)
 await p.waitForFunction(()=>tracks.every(t=>t.readyState==='ended'))
 assert.equal(await p.inputValue('#composer textarea'),'')
 assert.equal(clips.length,1)
 await p.goto(base+'/manage')
 await p.waitForSelector('#manageMic:visible')
 await p.click('#manageMic')
 await p.waitForSelector('#manageMic[aria-pressed=true]')
 await p.waitForTimeout(audio?2410:620)
 await p.click('#manageMic')
 await p.waitForFunction(()=>!document.querySelector('#manageMic').classList.contains('listening'))
 assert.equal(sent.length,5)
 assert.equal(clips.length,2)
 if(!audio){
  await p.evaluate(()=>localStorage.officePlayOnly='1')
  const input=await p.locator('#manageMic').evaluate(n=>n.closest('form').querySelector('textarea').value)
  await p.click('#manageMic')
  await p.waitForSelector('#manageMic[aria-pressed=true]')
  await p.waitForTimeout(650)
  await p.click('#manageMic')
  await p.waitForFunction(()=>document.querySelector('.talkStatus').textContent.includes('仅演练'))
  assert.equal(await p.locator('#manageMic').evaluate(n=>n.closest('form').querySelector('textarea').value),input)
  assert.equal(sent.length,5)
  assert.equal(clips.length,3)
  console.log('PASS 22 practice audio preview left the draft untouched')
 }
 assert.deepEqual(errors,[])
 console.log('PASS Escape, changing employee, 3D workbench and local management')
} catch(e){
 if(p)console.log(await p.evaluate(()=>document.querySelector('dialog[open],#employeeMenu')?.innerText?.slice(0,370)).catch(()=>{}))
 throw e
} finally{
 await browser?.close();server.kill()
 await rm(root,{recursive:true,force:true,maxRetries:4})
}
