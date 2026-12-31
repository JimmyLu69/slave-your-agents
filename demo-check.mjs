import {readFileSync,statSync} from 'node:fs'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {join,extname} from 'node:path'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
const rules=JSON.parse(readFileSync('vercel.json')).headers[0].headers
const types={'.js':'text/javascript','.woff2':'font/woff2','.css':'text/css','.json':'application/json','.jpg':'image/jpeg','.html':'text/html'}
const server=createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost')
 try{
  const file=join('dist/web',url.pathname==='/'?'index.html':url.pathname)
  if(!statSync(file).isFile())throw Error()
  for(const {key,value} of rules)res.setHeader(key,value)
  res.setHeader('Content-Type',types[extname(file)]||'application/octet-stream')
  res.end(readFileSync(file))
 }catch{res.writeHead(404).end()}
})
function portraitBuffers(bytes){
 const end=20+bytes.readUInt32LE(12),spec=JSON.parse(bytes.subarray(20,end))
 const bin=bytes.subarray(end+8)
 return spec.bufferViews.map(v=>bin.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength))
}
const remote=process.argv[2]
if(!remote)for(const gender of ['man','woman']){
 const name='portrait-'+gender
 const source=portraitBuffers(readFileSync('assets/'+name+'.glb'))
 const entry=portraitBuffers(readFileSync('dist/web/assets/'+name+'.glb'))
 assert.equal(source.length,entry.length)
 for(const [i,buffer] of source.entries()){
  const channel=['diffuse','orm','normal'][i-4]
  const part=channel?readFileSync('dist/web/detail/'+name+'-'+channel+'.jpg'):entry[i]
  assert(buffer.equals(part),name+' buffer '+i+' changed')
 }
 console.log('PASS',name,'full geometry and source JPEGs')
}
if(!remote){server.listen(0,'127.0.0.1');await once(server,'listening')}
const base=remote||'http://127.0.0.1:'+server.address().port
const browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
const page=await browser.newPage({locale:'zh-CN',viewport:{width:1440,height:900}})
const errors=[],unsafe=[],requests=[],start=Date.now()
await page.addInitScript(()=>{
 if(top!==window)return
 const values=[],stages=new Set()
 window.progressAudit={values,stages}
 new MutationObserver(()=>{
  const p=document.getElementById('loadMeter')
  if(!p)return
  const label=document.getElementById('loadStage').textContent
  stages.add(label)
  if(values.at(-1)!==p.value)values.push(p.value)
  if(p.value===100&&document.getElementById('demoPlay').disabled)window.progressAudit.early=true
 }).observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:['value','disabled']})
})
const shot=async n=>{if(process.env.SYA_SHOTS)await page.screenshot({path:join(process.env.SYA_SHOTS,n+'.jpg'),quality:90})}
page.on('pageerror',err=>{errors.push(err.message);console.log(err.stack?.slice(0,280))})
page.on('request',r=>{
 const u=new URL(r.url());if(!u.protocol.startsWith('http'))return
 if(r.method()!=='GET'||u.origin!==base||/^\/(events|activity|desk|window|media|reports|weather|build|run|hire|recording)(?:\/|$)/.test(u.pathname))unsafe.push(u.pathname)
 requests.push(u.pathname)
})
page.on('response',r=>{if(r.status()>=400){console.log(r.status(),new URL(r.url()).pathname);errors.push(new URL(r.url()).pathname)}})
page.on('console',msg=>{if(msg.type()==='error')console.log(msg.text().slice(0,240))})
try{
 const r=await page.goto(base,{waitUntil:'domcontentloaded',timeout:75000})
 assert.equal(r.status(),200)
 assert(r.headers()['permissions-policy']?.includes('microphone=()'))
 await page.waitForSelector('#loadMeter',{timeout:30000})
 if(process.env.SYA_SHOTS){
  await page.waitForFunction(()=>document.getElementById('loadMeter').value>=15,null,{timeout:65000})
  await shot('preview-progress')
 }
 await page.waitForSelector('#demoPlay:enabled',{timeout:135000})
 console.log('Ready in '+((Date.now()-start)/1000).toFixed(1)+'s')
 assert.equal(await page.locator('#demoPlay').textContent(),'进入办公室')
 const audit=await page.evaluate(()=>({
  values:progressAudit.values,labels:[...progressAudit.stages],early:progressAudit.early,
  marks:performance.getEntriesByName('office-demo-ready').length
 }))
 assert(!audit.early&&audit.marks===1)
 assert(audit.values.length>=5&&audit.values.at(-1)===100&&audit.values.every((v,i)=>v>=0&&v<=100&&(!i||v>audit.values[i-1])))
 assert(audit.labels.includes('正在准备光影')&&audit.labels.includes('正在渲染首帧'))
 assert(requests.filter(f=>f.endsWith('.js')).length<=3,'Check for unbundled code')
 for(const file of new Set(requests.filter(f=>f.startsWith('/assets/'))))assert.equal(requests.filter(f=>f===file).length,1,file)
 console.log('PASS monotone progress',audit.values.length,'updates, first frame before entry, no repeated assets')
 await page.waitForTimeout(500)
 await shot('preview-home')
 await page.click('#demoPlay')
 await page.mouse.click(330,340)
 await page.waitForFunction(()=>document.pointerLockElement?.tagName==='CANVAS')
 await page.mouse.move(338,344)
 await page.keyboard.press('Tab')
 await page.waitForSelector('#safeRoster[open]',{timeout:10000})
 await page.waitForFunction(()=>!document.pointerLockElement)
 console.log('PASS demo mouse lock and release on roster')
 assert.equal(await page.locator('#safeTeam > *').count(),12)
 assert.equal(await page.innerText('#sampleTitle'),'模拟工作台')
 await page.selectOption('#demoJob','2')
 await page.click('#demoDispatch')
 await page.waitForSelector('#sampleTask progress')
 await page.locator('#sampleTask').getByText('继续干活',{exact:true}).click()
 await page.waitForSelector('#sampleTask .sample2')
 await page.locator('#sampleTask').getByText('返工',{exact:true}).click()
 await page.waitForSelector('#sampleTask progress')
 await page.waitForSelector('#sampleTask .sample2')
 await page.locator('#sampleTask').getByText('接受',{exact:true}).click()
 await page.waitForFunction(()=>document.querySelector('#sampleTask').textContent.includes('已验收'))
 await page.keyboard.press('Escape')
 await page.click('#attention')
 assert.equal(await page.locator('#safeTeam > *').count(),3)
 await shot('preview-deliveries')
 console.log('PASS 01 demo dispatch, recall, delivery, rework, accept and pending filter')
 await page.keyboard.press('Escape');await page.keyboard.press('g')
 await page.waitForSelector('#returnMeeting:visible',{timeout:12000})
 await page.waitForTimeout(1100);await shot('preview-meeting')
 await page.keyboard.press('g')
 await page.waitForSelector('#returnMeeting',{state:'hidden'})
 await page.keyboard.press('m')
 await page.waitForSelector('#destinations:visible',{timeout:12000})
 await page.keyboard.press('Escape')
 await page.keyboard.press('v')
 await page.keyboard.down('w');await page.waitForTimeout(650);await page.keyboard.up('w')
 await shot('preview-office')
 await page.waitForFunction(()=>performance.getEntriesByName('office-detail-ready').length===1,null,{timeout:90000})
 for(const base of ['man','woman'])for(const channel of ['diffuse','normal','orm']){
  const file='/detail/portrait-'+base+'-'+channel+'.jpg'
  assert.equal(requests.filter(f=>f===file).length,1,file)
 }
 console.log('PASS full textures restored',await page.evaluate(()=>Math.round(performance.getEntriesByName('office-detail-ready')[0].startTime)),'ms')
 assert.deepEqual(errors,[]);assert.deepEqual(unsafe,[])
 for(const path of ['/desk/snapshot','/events','/server.mjs','/studio/','/.env','/assets/operator.glb']){
  const response=await page.request.get(base+path)
  assert.equal(response.status(),404,path)
 }
 const touch=await browser.newPage({viewport:{width:390,height:844},locale:'en-US',isMobile:true,hasTouch:true})
 touch.on('pageerror',e=>errors.push(e.message))
 touch.on('request',r=>{
  const url=new URL(r.url())
  if(url.protocol.startsWith('http')&&(r.method()!=='GET'||url.origin!==base||/^\/(events|activity|desk|run|hire)(?:\/|$)/.test(url.pathname)))unsafe.push(url.pathname)
 })
 try{
  await touch.goto(base)
  await touch.waitForSelector('#demoPlay:enabled',{timeout:65000})
  assert.equal(await touch.getAttribute('html','lang'),'en')
  await touch.getByText('Enter office',{exact:true}).tap()
  const pad=await touch.locator('#walkStick').boundingBox()
  assert(pad&&pad.width>60)
  const input=await touch.context().newCDPSession(touch)
  async function move(type,...points){
   await input.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id}))})
  }
  const x=pad.x+pad.width/2,y=pad.y+pad.height/2
  await move('touchStart',[x,y])
  await move('touchMove',[x,y-31])
  await touch.waitForFunction(()=>document.querySelector('#walkStick i').style.transform.includes('-29'))
  await move('touchStart',[x,y-31],[240,340])
  await move('touchMove',[x,y-31],[290,360])
  await touch.waitForTimeout(410)
  await move('touchEnd')
  await touch.waitForFunction(()=>!document.querySelector('#walkStick i').style.transform)
  await touch.tap('#touchUse')
  await touch.keyboard.press('Escape')
  await touch.tap('#state')
  await touch.waitForSelector('#safeRoster[open]')
  await touch.tap('#safeTeam button:nth-child(2)')
  assert.match(await touch.innerText('#sampleTask'),/Claude/)
  if(process.env.SYA_SHOTS)await touch.screenshot({path:join(process.env.SYA_SHOTS,'touch-board.jpg')})
  assert(await touch.evaluate(()=>document.querySelector('#safeRoster').scrollWidth<=document.querySelector('#safeRoster').clientWidth+1))
  await touch.keyboard.press('Escape')
  await touch.tap('#demoInfo')
  await touch.selectOption('#demoLanguage','ar')
  await touch.waitForFunction(()=>document.documentElement.dir==='rtl')
  await touch.reload()
  await touch.waitForFunction(()=>document.documentElement.lang==='ar')
  console.log('PASS 03 / 04 touch move, concurrent swipe, release, use, selection, English, RTL and persistence')
 }finally{await touch.close()}
 assert.deepEqual(errors,[]);assert.deepEqual(unsafe,[])
 console.log('PASS',base,'12 demo employees, roster, meeting and return, map, movement, safe static requests',requests.length)
}catch(e){await shot('preview-error');throw e}finally{
 await browser.close()
 if(!remote)server.close()
}
