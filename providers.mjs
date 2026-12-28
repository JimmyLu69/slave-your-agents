import {accessSync,constants,statSync} from 'node:fs'
import {join,delimiter,isAbsolute} from 'node:path'
import {spawn} from 'node:child_process'
import {homedir} from 'node:os'

const names={Codex:'codex',Claude:'claude',Antigravity:'agy'}
function resolveBinary(provider){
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
 return {...Object.fromEntries(Object.keys(names).map(k=>[k,!!resolveBinary(k)])),DeepSeek:!!process.env.DEEPSEEK_API_KEY?.trim()}
}
export const codexBin=()=>resolveBinary('Codex')||'codex'
export async function dispatch(provider,prompt,cwd,signal,append){
 if(provider==='DeepSeek'){
 const key=process.env.DEEPSEEK_API_KEY?.trim()
 if(!key)throw Error('请在服务器环境中设置 DEEPSEEK_API_KEY')
 const res=await fetch('https://api.deepseek.com/chat/completions',{method:'POST',redirect:'error',signal,
 headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
 body:JSON.stringify({model:process.env.DEEPSEEK_MODEL||'deepseek-v4-flash',messages:[{role:'user',content:prompt}]})})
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
 const child=spawn(bin,['-p',prompt],{cwd,windowsHide:true,env,signal,stdio:['ignore','pipe','pipe']})
 child.stdout.setEncoding('utf8').on('data',append)
 let err=''
 child.stderr.setEncoding('utf8').on('data',s=>{err=(err+s).slice(-1000)})
 child.on('error',reject)
 child.on('close',code=>code===0?resolve():reject(Error(provider+' 退出 '+code+' '+err)))
 })
}
