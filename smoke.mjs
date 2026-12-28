import {strict as assert} from 'node:assert'
import {spawn} from 'node:child_process'
import {mkdtemp,rm,mkdir,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {dispatch} from './providers.mjs'
const dir=await mkdtemp(join(tmpdir(),'sya-test-'))
const free=createServer().listen(0,'127.0.0.1')
await once(free,'listening')
const port=free.address().port
free.close()
await once(free,'close')
const office='http://127.0.0.1:'+port
const post=(path,body,origin=office)=>fetch(office+path,{method:'POST',headers:{Origin:origin,'Content-Type':'text/plain'},body})
const get=path=>fetch(office+path,{headers:{'Sec-Fetch-Site':'same-origin'}})
const server=spawn(process.execPath,['fixture.mjs','--project='+dir],{env:{...process.env,SYA_PORT:port,SYA_ACTIVITY:'off'},windowsHide:true})
try{
 await once(server.stdout,'data')
 assert.equal((await get('/')).status,200)
 assert.equal((await get('/.env')).status,404)
 const wardrobe=await get('/assets/gtk-wardrobe.bin')
 assert.equal(wardrobe.status,200)
 const {joints,hands,shoes,outfits}=await new Response(wardrobe.body.pipeThrough(new DecompressionStream('gzip'))).json()
 assert.equal(hands.length,2)
 assert.equal(shoes.length,2)
 assert.equal(outfits.length,3)
 for(const g of [...hands,...shoes,...outfits]){
  assert.equal(g.p.length,3*g.w.length)
  assert.equal(g.b.length,2*g.w.length)
  assert(g.i.every(k=>k>=0&&k<g.w.length))
  assert(g.b.every(k=>k>=0&&k<joints.length))
  assert(g.w.every(k=>k>=0&&k<=255))
 }
 assert(outfits.every(g=>g.w.length>10000))
 for(const asset of ['driver.glb','gtk-people.bin','driverNormal.jpg']){
  const response=await get('/assets/'+asset)
  assert.equal(response.status,200)
  await response.body.cancel()
 }
 assert.equal((await post('/run','bad','https://example.org')).status,403)
 assert.equal((await post('/run/Unknown','bad')).status,409)
 await mkdir(join(dir,'play'))
 await writeFile(join(dir,'play','index.html'),'<main>Test</main>')
 const build=await (await get('/build')).json()
 assert.notEqual(new URL(build.url).origin,office)
 const game=await fetch(build.url)
 assert.match(game.headers.get('content-security-policy'),/sandbox/)
 assert.equal(await game.text(),'<main>Test</main>')
 const reader=(await get('/events')).body.pipeThrough(new TextDecoderStream()).getReader()
 let buf=''
 async function until(pred){
 for(;;){
 const i=buf.indexOf('\n\n')
 if(i<0){const out=await reader.read();assert(!out.done);buf+=out.value;continue}
 const s=JSON.parse(buf.slice(6,i));buf=buf.slice(i+2)
 if(pred(s))return s
 }
 }
 const ready=await until(s=>s.status==='待命')
 assert.deepEqual(Object.keys(ready.providers).sort(),['Antigravity','Claude','Codex','DeepSeek'])
 assert.equal((await post('/run','long')).status,200)
 await until(s=>s.canSteer)
 assert.equal((await post('/steer','keep')).status,200)
 assert.equal((await post('/stop','')).status,200)
 await until(s=>s.status==='已停止')
 assert.equal((await post('/run','ok')).status,200)
 await until(s=>s.status==='已完成'&&s.answer==='fixture ok')
 await reader.cancel()
 // Use Node itself as a deterministic fake -p executable. Never run a live agent.
 for(const [provider,bin] of [['Claude','CLAUDE'],['Antigravity','AGY']]){
 process.env['SYA_'+bin+'_BIN']=process.execPath
 let answer=''
 await dispatch(provider,'40+2',dir,new AbortController().signal,t=>answer+=t)
 assert.equal(answer.trim(),'42')
 }
 process.env.DEEPSEEK_API_KEY='test-only'
 const real=globalThis.fetch
 globalThis.fetch=async(url,opts)=>{
 assert.equal(url,'https://api.deepseek.com/chat/completions')
 assert.deepEqual(JSON.parse(opts.body).messages,[{role:'user',content:'hello'}])
 return Response.json({choices:[{message:{content:'ok'}}]})
 }
 await dispatch('DeepSeek','hello',dir,new AbortController().signal,t=>assert.equal(t,'ok'))
 globalThis.fetch=real
 console.log('Loopback, game wall, dispatch and four provider fixtures passed')
}finally{
 server.kill()
 await Promise.race([once(server,'exit'),wait(1000)])
 await rm(dir,{recursive:true,force:true})
}
