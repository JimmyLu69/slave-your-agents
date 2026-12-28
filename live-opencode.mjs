import {hash,directory} from './activity.mjs'
import {isAbsolute} from 'node:path'

// Native OpenCode server. Only the local operator can select an endpoint.
// Do not probe ports or send credentials to a server guessed from a PID.
export function liveOpenCode(address,username,password){
 const base=new URL(address)
 if(base.protocol!=='http:'||!['127.0.0.1','[::1]'].includes(base.hostname)||!base.port||base.username||base.password||base.pathname!=='/'||base.search||base.hash)throw Error('SYA_OPENCODE_URL 需要本机 HTTP 地址和端口')
 const headers={'Content-Type':'application/json'}
 if(password)headers.Authorization='Basic '+Buffer.from((username||'opencode')+':'+password).toString('base64')
 async function api(path,body){
  const r=await fetch(new URL(path,base),{method:body?'POST':'GET',redirect:'error',headers,signal:AbortSignal.timeout(3600),body:body&&JSON.stringify(body)})
  if(!r.ok)throw Error('OpenCode HTTP '+r.status)
  return r.status===204?null:r.json()
 }
 let known=new Map()
 async function row(s,status){
  if(!/^ses_[a-z0-9_-]{5,100}$/i.test(s.id)||s.parentID||s.time?.archived||!Number.isFinite(s.time?.updated)||!isAbsolute(s.directory))return
  const type=status[s.id]?.type||'idle'
  if(!['busy','idle','retry'].includes(type))return
  const id=hash('opencode:'+base.origin+':'+s.id)
  const project=await directory(s.directory)
  const busy=type!=='idle'
  if(!busy&&!known.has(id)&&Date.now()-s.time.updated>900000)return
  return {session:s.id,dir:s.directory,public:{id,ref:s.id.slice(-8),provider:'OpenCode',project,busy,control:true,
   mode:'opencode',version:hash([id,project.key,s.time.updated,type].join('/')),status:busy?'工作中':'待命'}}
 }
 return {
  async list(){
   try{
    const [sessions,status]=await Promise.all([api('/session?limit=100'),api('/session/status')])
    const rows=await Promise.all(sessions.map(s=>row(s,status)))
    known=new Map(rows.filter(Boolean).map(r=>[r.public.id,r]))
   }catch{known.clear()}
   return [...known.values()].map(r=>r.public)
  },
  async control(id,action,text,version){
   const before=known.get(id)
   if(!before||before.public.version!==version)throw Error('OpenCode 会话已变化')
   const path='/session/'+before.session,scope='?directory='+encodeURIComponent(before.dir)
   try{
    const [session,status]=await Promise.all([api(path+scope),api('/session/status'+scope)])
    const now=await row(session,status)
    if(now?.public.version!==version)throw Error()
    if(action==='stop'){
     if(!now.public.busy||await api(path+'/abort'+scope,{})!==true)throw Error()
    }else{
     if(action==='continue'&&!now.public.busy)text='继续干活'
     else if(action!=='steer'||!text)throw Error()
     await api(path+'/prompt_async'+scope,{parts:[{type:'text',text}]})
    }
   }catch{throw Error('OpenCode 会话发生变化或请求未确认，请刷新并检查原客户端')}
  },
  dispose(){}
 }
}
