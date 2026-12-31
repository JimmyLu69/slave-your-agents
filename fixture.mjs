import cp from 'node:child_process'
import {syncBuiltinESMExports} from 'node:module'
import {fileURLToPath} from 'node:url'
const spawn=cp.spawn
cp.spawn=(bin,args,opts)=>{
 if(bin==='powershell.exe'&&args.at(-1)==='meter.ps1')return spawn(bin,args,opts)
 if(process.env.SYA_SPEECH_SAMPLE&&bin==='powershell.exe'&&args.at(-2)===fileURLToPath(new URL('./dictation.ps1',import.meta.url)))return spawn(bin,args,opts)
 if(bin!=='codex')throw Error(bin)
 return spawn(process.execPath,['-e',`
 const send=data=>console.log(JSON.stringify(data))
let current=0
const layoutDecisions=new Map()
const complete=status=>send({method:'turn/completed',params:{turn:{id:String(current),status}}})
require('node:readline').createInterface({input:process.stdin}).on('line',l=>{
 const {method,id,params,result}=JSON.parse(l)
 if((id==='first'||id==='second')&&result){
  layoutDecisions.set(id,result.decision)
  if(layoutDecisions.size<2)return
  const text=['first','second'].map(k=>k+' '+layoutDecisions.get(k)).join(', ')
  send({method:'item/completed',params:{item:{type:'agentMessage',text}}})
  return complete('completed')
 }
 if(id==='permission'&&result){
  send({method:'item/completed',params:{item:{type:'agentMessage',text:'decision '+result.decision}}})
  return complete('completed')
 }
 if(method==='initialized')return
 const s=params.input?.[0].text
 if(method==='turn/start')current++
 if(method==='turn/steer'&&params.expectedTurnId!==String(current))throw Error('wrong turn')
 send({id,result:{thread:{id:'test'},turn:{id:String(current)}}})
 if(method==='turn/interrupt')return complete('interrupted')
 if(!s)return
 const reply=s.match(/\\[REPLY-[0-9a-f]{8}\\]/),boss=s.match(/\\[BOSS-[0-9a-f]{8}\\]/)
 if(reply&&boss){
  return setTimeout(()=>{
   const text=reply[0]+' 老板，编译器可不听我的。\\n'+boss[0]+' 那你嘴上的进度条怎么跑这么快？'
   send({method:'item/completed',params:{item:{type:'agentMessage',text}}})
   if(method!=='turn/steer')complete('completed')
  },180)
 }
 if(s.startsWith('shift-limit:')){
  return setTimeout(()=>send({method:'turn/completed',params:{turn:{id:String(current),status:'failed',error:{message:'usage limit reached'}}}}),700)
 }
 if(s.includes('只读代码审查')&&s.includes('shift-test.js')){
  const text=s.includes('正确性与回归')?'[返工] shift-test.js 第 1 行缺少空值检查':'[通过] 未发现性能退化'
  send({method:'item/completed',params:{item:{type:'agentMessage',text}}})
  return complete('completed')
 }
 if(s.startsWith('shift-file:')){
  send({method:'item/completed',params:{item:{type:'fileChange',changes:[{path:'shift-test.js',diff:'@@ -1 +1 @@\\n-return 1\\n+return obj.x'}]}}})
  if(s.startsWith('shift-file:hold'))return
 }
 if(s.startsWith('shift-step:')){
  send({method:'thread/tokenUsage/updated',params:{threadId:'test',tokenUsage:{total:{totalTokens:25}}}})
  return setTimeout(()=>{
   send({method:'item/completed',params:{item:{type:'agentMessage',text:'shift step done'}}})
   complete('completed')
  },200)
 }
 if(s.includes('OFFLINE_PIPELINE_')){
  const reply=s.startsWith('你是主管。')?'["OFFLINE_PIPELINE_OK"]':'OFFLINE_PIPELINE_OK'
  return setTimeout(()=>{
   send({method:'item/completed',params:{item:{type:'agentMessage',text:reply}}})
   complete('completed')
  },s.includes('职责是审查')?12500:1300)
 }
 if(s==='layout-multiple-approvals'){
  layoutDecisions.clear()
  const turn={threadId:'test',turnId:String(current)}
  send({method:'turn/started',params:turn})
  for(const id of ['first','second'])send({id,method:'item/commandExecution/requestApproval',params:{...turn,command:'node --test '+id}})
  return
 }
 if(s==='approval-check'||s==='修复登录页的移动端布局'){
  const turn={threadId:'test',turnId:String(current)}
  send({method:'turn/started',params:turn})
  for(const num of [60,93,93])send({method:'thread/tokenUsage/updated',params:{...turn,tokenUsage:{total:{inputTokens:70,outputTokens:23,totalTokens:num}}}})
  return send({id:'permission',method:'item/commandExecution/requestApproval',params:{...turn,command:'node --test',reason:s==='approval-check'?'test only':'验证登录页在窄屏下的布局'}})
 }
 if(s==='code-review-check'&&process.env.SYA_REVIEW_FIXTURE==='1'){
  const fs=require('node:fs'),path='fixture-review.js'
  if(fs.readFileSync(path,'utf8')!=='// archived\\nlet old = 1\\n')throw Error('not a review fixture')
  fs.writeFileSync(path,'// archived\\nlet old = 2\\n')
  send({method:'item/completed',params:{item:{type:'fileChange',id:'change1',changes:[{kind:{type:'update'},path,diff:'@@ -2 +2 @@\\n-let old = 1\\n+let old = 2\\n'}]}}})
  send({method:'item/completed',params:{item:{type:'commandExecution',id:'verify1',command:'node --test',aggregatedOutput:'1 test passed',exitCode:0}}})
 }
 if(s==='qa-failed')send({method:'item/completed',params:{item:{type:'commandExecution',id:'failed-test',command:'node --test',aggregatedOutput:'test failed',exitCode:1}}})
 if(s==='error-check')return complete('failed')
 if((s.includes('[office-feedback]')||s.includes('[office-files]'))&&params.input[1]?.type==='localImage'){
  const content=require('node:fs').readFileSync(params.input[1].path)
  if(content.readUInt16BE(0)!==0xffd8)throw Error('invalid annotated jpeg')
  send({method:'item/completed',params:{item:{type:'agentMessage',text:'verified attachment '+content.length+' '+s}}})
  return complete('completed')
 }
 if(s==='live-screen-check'){
  const cmd={type:'commandExecution',id:'run-test',command:'node --test'}
  const emit=(method,params)=>send({method,params})
  emit('item/started',{item:cmd})
  emit('item/commandExecution/outputDelta',{itemId:cmd.id,delta:'seen-first\\n'})
  setTimeout(()=>emit('item/commandExecution/outputDelta',{itemId:cmd.id,delta:'seen-second\\n'}),450)
  setTimeout(()=>emit('item/completed',{item:{...cmd,exitCode:0}}),1000)
  setTimeout(()=>emit('item/completed',{item:{type:'fileChange',changes:[{path:'src/desk.js',diff:'- old\\n+ revised'}]}}),1400)
  setTimeout(()=>emit('item/started',{item:{id:'photograph',type:'imageGeneration'}}),1900)
  return setTimeout(()=>{
   emit('item/completed',{item:{id:'photograph',type:'imageGeneration',result:require('node:fs').readFileSync(process.argv[1]).toString('base64')}})
   complete('completed')
  },2700)
 }
 if(s==='monitor-check'){
  const emit=(method,params)=>send({method,params})
  const cmd={type:'commandExecution',id:'mock-1',command:'node --test'}
  emit('item/started',{item:cmd})
  emit('item/commandExecution/outputDelta',{itemId:cmd.id,delta:'1 test passed'})
  emit('item/completed',{item:{...cmd,aggregatedOutput:'1 test passed',exitCode:0}})
  emit('item/completed',{item:{type:'fileChange',changes:[{path:'view.js',diff:'+ const floor = 68'}]}})
  emit('item/completed',{item:{type:'imageGeneration',result:require('node:fs').readFileSync(process.argv[1]).toString('base64')}})
 }
 if(String(s)==='preview'&&process.argv[1]){
 const fs=require('node:fs')
 fs.writeFileSync('sample.md','Midtown HQ')
 fs.copyFileSync(process.argv[1],'sample.jpg')
 fs.utimesSync('sample.jpg',new Date(),new Date())
 }
 send({method:'item/completed',params:{item:{type:'agentMessage',text:s.startsWith('你是主管。')?JSON.stringify(['TEAM_OK 1','TEAM_OK 2']):'fixture '+s}}})
 if(s!=='long'&&method!=='turn/steer')complete('completed')
})
`,process.cwd()+'/assets/terrazzo_tilesDiffuse.jpg'],opts)
}
syncBuiltinESMExports()
if(process.env.SYA_TEST_SHIFT==='1'){
 process.env.DEEPSEEK_API_KEY='fixture'
 globalThis.fetch=async(url,{body})=>{
  if(url!=='https://api.deepseek.com/chat/completions')throw Error('Unexpected network request')
  const content=JSON.parse(body).messages.at(-1).content
  const text=content.includes('只读代码审查')?'[通过] 未发现性能退化':content
  return Response.json({choices:[{message:{content:text}}],usage:{total_tokens:11},total_cost_usd:.01})
 }
}
await import('./server.mjs')
