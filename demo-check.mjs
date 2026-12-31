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
const remote=process.argv[2]
if(!remote){server.listen(0,'127.0.0.1');await once(server,'listening')}
const base=remote||'http://127.0.0.1:'+server.address().port
const browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
const page=await browser.newPage({viewport:{width:1440,height:900}})
const errors=[],unsafe=[],requests=[],start=Date.now()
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
 await page.waitForSelector('#demoPlay:enabled',{timeout:135000})
 console.log('Ready in '+((Date.now()-start)/1000).toFixed(1)+'s')
 assert.equal(await page.locator('#demoPlay').textContent(),'进入办公室')
 await page.waitForTimeout(500)
 await shot('preview-home')
 await page.click('#demoPlay')
 await page.keyboard.press('Tab')
 await page.waitForSelector('#safeRoster[open]',{timeout:10000})
 assert.equal(await page.locator('#safeTeam > *').count(),12)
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
 assert.deepEqual(errors,[]);assert.deepEqual(unsafe,[])
 for(const path of ['/desk/snapshot','/events','/server.mjs','/studio/','/.env','/assets/operator.glb']){
  const response=await page.request.get(base+path)
  assert.equal(response.status(),404,path)
 }
 console.log('PASS',base,'12 demo employees, roster, meeting and return, map, movement, safe static requests',requests.length)
}catch(e){await shot('preview-error');throw e}finally{
 await browser.close()
 if(!remote)server.close()
}
