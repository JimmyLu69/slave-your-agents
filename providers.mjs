import {accessSync,constants,statSync} from 'node:fs'
import {join,delimiter,isAbsolute} from 'node:path'
import {spawn} from 'node:child_process'
import {homedir} from 'node:os'
import {installed} from './acp.mjs'

const names={Codex:'codex',Claude:'claude',Antigravity:'agy'}
export function resolveBinary(provider){
 const command=names[provider]
 if(!command)return
 const configured=process.env['SYA_'+command.toUpperCase()+'_BIN']
 const dirs=[...(process.env.PATH||'').split(delimiter),join(homedir(),'.local','bin'),join(homedir(),'.antigravity','bin')]
 const suffix=process.platform==='win32'?'.exe':''
 const files=configured?[configured]:dirs.filter(isAbsolute).map(dir=>join(dir,command+suffix))
 for(const file of files){
 if(!isAbsolute(file)||/\.(cmd|bat|ps1)$/i.test(file))continue
 try{accessSync(file,constants.X_OK);if(statSync(file).isFile())return file}catch{}
 }
}
export function detect(){
 return {...Object.fromEntries(Object.keys(names).map(k=>[k,!!resolveBinary(k)])),DeepSeek:!!process.env.DEEPSEEK_API_KEY?.trim(),...installed()}
}
export const codexBin=()=>resolveBinary('Codex')||'codex'
export async function dispatch(provider,prompt,cwd,signal,append,options={}){
 if(provider==='DeepSeek'){
 const key=process.env.DEEPSEEK_API_KEY?.trim()
 if(!key)throw Error('请在服务器环境中设置 DEEPSEEK_API_KEY')
 const res=await fetch('https://api.deepseek.com/chat/completions',{method:'POST',redirect:'error',signal,
 headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
 body:JSON.stringify({model:process.env.DEEPSEEK_MODEL||'deepseek-v4-flash',messages:[...(options.history||[]),{role:'user',content:prompt}]})})
 if(!res.ok)throw Error('DeepSeek HTTP '+res.status)
 const reply=(await res.json()).choices?.[0]?.message?.content
 if(!reply)throw Error('DeepSeek 未返回内容')
 append(reply);return
 }
 if(!['Claude','Antigravity'].includes(provider))throw Error('未知 Agent')
 const bin=resolveBinary(provider)
 if(!bin)throw Error('未找到 '+names[provider]+'，请先安装并登录对应的 CLI')
 return new Promise((resolve,reject)=>{
 const env={...process.env}
 delete env.DEEPSEEK_API_KEY
 // Direct execution. User input never passes through a command interpreter.
 const args=['-p',prompt]
 if(provider==='Claude'&&options.session)args.unshift(options.resume?'--resume':'--session-id',options.session)
 const structured=provider==='Antigravity'&&options.session
 if(structured){
  args.unshift('--output-format','json')
  if(options.conversation)args.unshift('--conversation',options.conversation)
 }
 const child=spawn(bin,args,{cwd,windowsHide:true,env,signal,stdio:['ignore','pipe','pipe']})
 let response=''
 child.stdout.setEncoding('utf8').on('data',part=>{if(structured)response+=part;else append(part)})
 let err=''
 child.stderr.setEncoding('utf8').on('data',s=>{err=(err+s).slice(-1000)})
 child.on('error',e=>{if(e.name!=='AbortError')reject(e)})
 child.on('close',code=>{
  if(signal.aborted)return reject(Error('已停止'))
  if(code!==0)return reject(Error(provider+' 退出 '+code+' '+err))
  if(!structured)return resolve()
  try{
   const result=JSON.parse(response)
   if(typeof result.response!=='string')throw Error('Antigravity 没有返回回复')
   append(result.response)
   resolve(typeof result.conversation_id==='string'?result.conversation_id:null)
  }catch(e){reject(Error('Antigravity JSON 输出异常，请检查 CLI 版本'))}
 })
 })
}
