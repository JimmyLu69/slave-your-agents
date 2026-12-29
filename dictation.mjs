import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'

const languages=new Set('zh-CN zh-TW en-US ja-JP ko-KR es-ES pt-BR fr-FR de-DE nl-NL pl-PL ar-SA he-IL'.split(' '))
const script=fileURLToPath(new URL('./dictation.ps1',import.meta.url))
const cap=16000*2*30
let active=false

// Only raw 16 kHz signed PCM, never a filename or a command. No audio on disk.
export async function dictate(req,res){
 res.setHeader('Content-Type','application/json;charset=utf-8')
 const reply=(code,data)=>{if(!res.destroyed&&!res.writableEnded){res.writeHead(code);res.end(JSON.stringify(data))}}
 if(process.platform!=='win32')return reply(501,{error:'此电脑没有 Windows 离线听写引擎。'})
 if(active)return reply(429,{error:'正在转写另一段语音，请稍后再试。'})
 const lang=req.headers['x-office-language']||'zh-CN'
 if(!languages.has(lang))return reply(400,{error:'Unsupported language'})
 const size=Number(req.headers['content-length'])
 if(!Number.isSafeInteger(size)||size<6400||size>cap||size%2)return reply(400,{error:'请录制 0.2 至 30 秒的语音。'})
 const chunks=[]
 let total=0
 try{
  for await(const chunk of req){
   total+=chunk.length
   if(total>size)return reply(413,{error:'录音过长。'})
   chunks.push(chunk)
  }
 }catch{return}
 if(total!==size||res.destroyed)return
 if(active)return reply(429,{error:'正在转写另一段语音，请稍后再试。'})
 active=true
 try{
  const worker=spawn('powershell.exe',['-NoProfile','-NonInteractive','-File',script,lang],
   {windowsHide:true,stdio:['pipe','pipe','ignore'],timeout:26000})
  res.once('close',()=>{if(worker.exitCode==null)worker.kill()})
  let text=''
  worker.stdout.setEncoding('utf8')
  worker.stdout.on('data',s=>{if(text.length<4000)text+=s})
  worker.stdin.on('error',()=>{})
  const done=new Promise((resolve,reject)=>{
   worker.once('error',reject)
   worker.once('close',resolve)
  })
  worker.stdin.end(Buffer.concat(chunks))
  const code=await done
  if(code===3)return reply(503,{error:'本机未安装此语言的语音识别包，请直接输入。'})
  if(code!==0)throw Error()
  if(!text.trim())return reply(200,{error:'没有听清，请靠近麦克风重试。'})
  reply(200,{text:text.trim()})
 }catch{reply(503,{error:'麦克风或离线听写不可用，请检查设备。'})}
 finally{active=false}
}