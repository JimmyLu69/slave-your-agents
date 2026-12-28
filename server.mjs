import {detect,dispatch,codexBin} from './providers.mjs'
import {mkdirSync} from 'node:fs'
import {playWall} from './play-wall.mjs'
import {media} from './media.mjs'
import {activities} from './activity.mjs'
import {outputs} from './outputs.mjs'
import http from 'node:http'
import {randomUUID} from 'node:crypto'
import {spawn,execFileSync} from 'node:child_process'
import {readFileSync,realpathSync,createReadStream} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const port=Number(process.env.SYA_PORT||4322), host='127.0.0.1:'+port, url='http://'+host
if(!process.argv.some(a=>a.startsWith('--project=')))mkdirSync('studio',{recursive:true})
const cwd=realpathSync(resolve(process.argv.find(a=>a.startsWith('--project='))?.slice(10)||'studio'))
const game=playWall(cwd,url)
const files={'/':'index.html','/room.js':'room.js','/three.module.js':'node_modules/three/build/three.module.js','/three.core.js':'node_modules/three/build/three.core.js'}
const modules={'/Reflector.js':'objects/Reflector.js','/GLTFLoader.js':'loaders/GLTFLoader.js','/utils/BufferGeometryUtils.js':'utils/BufferGeometryUtils.js','/SkeletonUtils.js':'utils/SkeletonUtils.js'}
const types={wav:'audio/wav',json:'application/json',glb:'model/gltf-binary',gltf:'model/gltf+json',jpg:'image/jpeg',bin:'application/octet-stream'}
for(const f of ["herringbone_parquetDiffuse.jpg","herringbone_parquetnor_gl.jpg","terrazzo_tilesDiffuse.jpg","terrazzo_tilesnor_gl.jpg","white_oak_veneerDiffuse.jpg","white_oak_veneernor_gl.jpg","manhattan.jpg","view9.jpg","view117.jpg","view28.jpg","view81.jpg","view70.jpg","view119.jpg","left.glb","right.glb","motion.json"])files['/assets/'+f]='assets/'+f
files['/wardrobe.js']='wardrobe.js'
for(const f of ['driver.glb', 'driver.jpg', 'driverBrow.jpg', 'driverEye.jpg', 'driverHair.jpg', 'driverIris.jpg', 'driverNormal.jpg', 'gtk-wardrobe.bin', 'gtk-people.bin'])files['/assets/'+f]='assets/'+f
files['/studio-tools.js']='studio-tools.js'
files['/hands.js']='hands.js'
files['/rig.js']='rig.js'
files['/keyboards.js']='keyboards.js'
files['/firearms.js']='firearms.js'
for(const font of ['fraunces','manrope'])files['/'+font+'.woff2']='node_modules/@fontsource-variable/'+font+'/files/'+font+'-latin-wght-normal.woff2'
const available=detect()
if(process.argv[1]?.endsWith('fixture.mjs'))available.Codex=true
const clients=new Set(),activity=activities(cwd)
let job,standby,state={cwd,status:'待命',log:'',diff:''}
const artifacts=outputs(cwd,delta=>{Object.assign(state,delta);publish()})
function publish(line=''){
 state.providers=available
 state.revision=artifacts.revision
 state.log=(state.log+line).slice(-50000)
 for(const r of clients) r.write('data: '+JSON.stringify(state)+'\n\n')
}
function changes(){
 const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8',windowsHide:true,timeout:5000,maxBuffer:2000000})
 try{return (git('status','--short')+git('diff','--no-ext-diff','--no-textconv','HEAD','--','.')).slice(0,40000)||'没有 Git 改动'}
 catch{return '无法读取 Git 差异，请检查项目仓库和改动大小。'}
}
function runExternal(provider,prompt){
 standby?.dispose()
 const ctrl=new AbortController()
 const session=job={stop:()=>{state.status='停止中';publish();ctrl.abort()}}
 artifacts.start()
 state={cwd,provider,model:provider==='DeepSeek'?process.env.DEEPSEEK_MODEL||'deepseek-v4-flash':provider,status:'工作中',log:'› '+prompt+'\n',diff:'',canSteer:false}
 publish()
 const finish=(status,msg='')=>{
 if(job!==session)return
 state.status=status;job=null
 artifacts.finish();artifacts.summary(status,state.answer);state.diff=changes();publish(msg)
 }
 dispatch(provider,prompt,cwd,ctrl.signal,part=>{
 if(job!==session||ctrl.signal.aborted)return
 state.answer=((state.answer||'')+part).slice(-8000)
 publish(part)
 }).then(()=>finish(ctrl.signal.aborted?'已停止':'已完成'),e=>finish(ctrl.signal.aborted?'已停止':'出错',ctrl.signal.aborted?'':e.message))
}
function run(prompt){
 standby?.dispose()
 artifacts.start()
 state={cwd,status:'工作中',log:'› '+prompt+'\n',diff:'',canSteer:false,conversation:randomUUID()}
 publish()
 const env={...process.env};delete env.DEEPSEEK_API_KEY
 const child=spawn(process.argv[1]?.endsWith('fixture.mjs')?'codex':codexBin(),['app-server','--listen','stdio://'],{cwd,env,windowsHide:true})
 const session=job={child,key:state.conversation},pending=new Map()
 let seq=0,buf='',err='',ended=false
 const send=data=>child.stdin.write(JSON.stringify(data)+'\n')
 function call(method,params){
  return new Promise((resolve,reject)=>{
   const id=++seq
   const timer=setTimeout(()=>{pending.delete(id);reject(Error('等待 Codex 超时'))},30000)
   pending.set(id,m=>{clearTimeout(timer);if(m.error)reject(Error(m.error.message));else resolve(m.result)})
   send({id,method,params})
  })
 }
 // Keep only the most recently dispatched ephemeral thread, in memory.
 session.dispose=()=>{
  if(standby===session)standby=null
  child.stdin.end()
  setTimeout(()=>{if(child.exitCode===null)child.kill()},3000).unref()
 }
 function finish(status,line='',retain=false){
  if(ended)return
  ended=true;state.canSteer=false;state.status=status
  for(const cb of pending.values())cb({error:{message:'会话已结束'}})
  pending.clear()
  artifacts.finish();artifacts.summary(status,state.answer);state.diff=changes();job=null
  if(retain&&session.thread&&child.exitCode===null)standby=session
  else{delete state.conversation;session.dispose()}
  publish(line)
 }
 const input=text=>[{type:'text',text,text_elements:[]}]
 async function startTurn(text){
  const {turn}=await call('turn/start',{threadId:session.thread,input:input(text)})
  if(!ended){session.turn=turn.id;state.canSteer=true;publish()}
 }
 session.resume=async text=>{
  if(standby!==session||job||child.exitCode!==null)throw Error('上次会话已关闭')
  standby=null;job=session;ended=false;session.turn=null
  artifacts.start()
  state={cwd,status:'工作中',model:state.model,log:state.log,diff:'',canSteer:false,conversation:session.key}
  publish('↳ '+text+'\n')
  try{await startTurn(text)}catch(e){finish('出错',e.message);throw e}
 }
 session.steer=async text=>{
  if(!state.canSteer||ended)throw Error('当前没有可追加的运行中任务')
  await call('turn/steer',{threadId:session.thread,expectedTurnId:session.turn,input:input(text)})
  if(session===job)publish('↳ '+text+'\n')
 }
 session.stop=async()=>{
  state.status='停止中';state.canSteer=false;publish()
  if(!session.turn){child.kill();finish('已停止');return}
  const stoppedTurn=session.turn
  setTimeout(()=>{if(!ended&&session.turn===stoppedTurn){child.kill();finish('已停止')}},4500).unref()
  try{await call('turn/interrupt',{threadId:session.thread,turnId:session.turn})}
  catch{if(!ended){child.kill();finish('已停止')}}
 }
 child.on('error',e=>finish('出错',e.message))
 child.on('close',()=>{
  if(standby===session){standby=null;delete state.conversation;publish()}
  else finish('出错',err||'Codex 连接已关闭')
 })
 child.stdin.on('error',()=>{})
 child.stderr.setEncoding('utf8').on('data',s=>err=(err+s).slice(-3000))
 child.stdout.setEncoding('utf8').on('data',s=>{
  const lines=(buf+s).split('\n');buf=lines.pop()
  for(const line of lines){
   if(ended)break
   let m
   try{m=JSON.parse(line)}catch{continue}
   if(m.id!=null){
    if(m.method)send({id:m.id,error:{code:-32601,message:'Unsupported request'}})
    else{pending.get(m.id)?.(m);pending.delete(m.id)}
    continue
   }
   const q=m.params||{},i=q.item
   if(q.threadId&&session.thread&&q.threadId!==session.thread)continue
   if(m.method==='item/agentMessage/delta')publish(q.delta)
   if(m.method==='item/completed'){
    if(i.type==='agentMessage')state.answer=i.text.slice(-8000)
    for(const c of i.changes||[])artifacts.add(c.path)
    const text=i.command||i.changes?.map(c=>c.path).join(', ')||i.text
    if(text)publish((i.text&&state.log.endsWith(i.text)?'':text)+'\n')
   }
   if(m.method==='turn/completed'){
    const status=q.turn.status
    finish(status==='completed'?'已完成':status==='interrupted'?'已停止':'出错',q.turn.error?.message,status==='completed'||status==='interrupted')
   }
  }
 })
 ;(async()=>{
  await call('initialize',{clientInfo:{name:'office',title:'Office',version:'1.0'}})
  send({method:'initialized'})
  const {thread,model}=await call('thread/start',{cwd,ephemeral:true,sandbox:'workspace-write',approvalPolicy:'never'})
  if(typeof model==='string'&&model.length<=64)state.model=model
  session.thread=thread.id
  await startTurn(prompt)
 })().catch(e=>finish('出错',e.message))
}
http.createServer((req,r)=>{
 const p=req.url
 r.setHeader('Cache-Control','no-store')
 r.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' blob:; connect-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-src http://127.0.0.1:* http://localhost:*; frame-ancestors 'none'")
 function end(code,msg=''){r.writeHead(code);r.end(msg)}
 if(req.headers.host!==host||req.headers['sec-fetch-site']==='cross-site'||(req.headers.origin&&req.headers.origin!==url))return end(403)
 if(req.method==='GET'){
  const item=artifacts.get(p)
  if(item){
   r.setHeader('Content-Type',item.type);r.setHeader('X-Content-Type-Options','nosniff')
   r.setHeader('Cross-Origin-Resource-Policy','same-origin');return end(200,item.bytes)
  }
  if(p==='/build-cover'){
   if(req.headers['sec-fetch-site']!=='same-origin')return end(403)
   const file=game(true)
   if(!file)return end(404)
   r.setHeader('Content-Type','image/png');r.setHeader('X-Content-Type-Options','nosniff')
   return createReadStream(file.path).on('error',()=>r.destroy()).pipe(r)
  }
  if(p==='/build'){
   if(req.headers['sec-fetch-site']!=='same-origin')return end(403)
   r.setHeader('Content-Type','application/json;charset=utf-8')
   return end(200,JSON.stringify(game()))
  }
  if(p==='/reports'){
   if(req.headers['sec-fetch-site']!=='same-origin')return end(403)
   r.setHeader('Content-Type','application/json;charset=utf-8')
   return end(200,JSON.stringify(artifacts.history()))
  }
  if(p==='/activity'){
   if(req.headers['sec-fetch-site']!=='same-origin')return end(403)
   r.setHeader('Content-Type','application/json;charset=utf-8')
   return activity().then(data=>end(200,JSON.stringify(data)),()=>end(503))
  }
  if(p==='/events'){
   state.providers=available
   r.writeHead(200,{'Content-Type':'text/event-stream'})
   clients.add(r);r.on('close',()=>clients.delete(r));publish();return
  }
  if(Object.hasOwn(modules,p)){
   r.setHeader('Content-Type','text/javascript')
   return end(200,readFileSync('node_modules/three/examples/jsm/'+modules[p],'utf8').replaceAll("from 'three'","from '/three.module.js'"))
  }
  if(!Object.hasOwn(files,p))return end(404)
  if(p.endsWith('.woff2')){r.setHeader('Content-Type','font/woff2');return end(200,readFileSync(files[p]))}
  if(p.startsWith('/assets/')){
   r.setHeader('Content-Type',types[p.split('.').pop()])
   return end(200,readFileSync(files[p]))
  }
  r.setHeader('Content-Type',(p==='/'?'text/html':'text/javascript')+';charset=utf-8')
  return end(200,readFileSync(files[p]))
 }
 if(req.method!=='POST'||req.headers.origin!==url||req.headers['content-type']!=='text/plain')return end(403)
 let body=''
 req.setEncoding('utf8').on('data',s=>{if(body.length<=16000)body+=s}).on('end',()=>{
  if(p==='/media'){
   r.setHeader('Content-Type','application/json;charset=utf-8')
   return media(body,end)
  }
  if(p==='/continue'){
   const target=job||standby
   if(!target?.key||body!==target.key)return end(409,'原会话已切换或关闭')
   if(target.sending||Date.now()-(target.lastRecall||0)<1800)return end(429,'刚刚已催办')
   target.sending=true
   const action=job?target.steer('继续干活'):target.resume('继续干活')
   action.then(()=>{target.lastRecall=Date.now();end(200)},e=>end(409,e.message)).finally(()=>{target.sending=false})
   return
  }
  if(p==='/stop'&&job)job.stop()
  else if(p==='/steer'&&job?.steer&&body.trim()&&body.length<=16000){
   job.steer(body.trim()).then(()=>end(200),e=>end(409,e.message));return
  }else if(p==='/run'&&!job&&body.trim()&&body.length<=16000)run(body.trim())
  else if(!job&&['/run/Claude','/run/Antigravity','/run/DeepSeek'].includes(p)&&body.trim()&&body.length<=16000){
   const provider=p.slice(5)
   if(!available[provider])return end(409,'该 Agent 尚未配置')
   runExternal(provider,body.trim())
  }
  else return end(409,'请检查任务内容或等待当前任务结束')
  end(200)
 })
}).listen(port,'127.0.0.1',()=>{
 console.log(url,cwd)
 if(process.argv.includes('--open')){
  const bin=process.platform==='win32'?'explorer.exe':process.platform==='darwin'?'open':'xdg-open'
  spawn(bin,[url],{detached:true,stdio:'ignore',windowsHide:true}).on('error',()=>console.log('Open '+url)).unref()
 }
})



