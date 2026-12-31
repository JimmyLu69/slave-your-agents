import {version} from './company.js'
export const temperaments=['冷幽默','谨慎','直脾气','爱讲道理','擅长甩锅']
const key='office-character-v1'
let book
function state(){
 if(!book){
  book={personal:{},stress:0,at:0,events:[]}
  try{Object.assign(book,JSON.parse(localStorage.getItem(key)||'{}'))}catch{}
 }
 return book
}
function save(){
 const b=state()
 try{localStorage.setItem(key,JSON.stringify(b))}catch{}
}
export function profile(t){
 const b=state()
 if(b.personal[t.id])return b.personal[t.id]
 let n=t.number||0
 if(!n)for(const ch of t.id)n=(n*31+ch.charCodeAt(0))>>>0
 return {type:temperaments[n%temperaments.length],press:0}
}
export function setPersona(t,type,inc=0){
 if(!temperaments.includes(type))return
 const b=state()
 b.personal[t.id]={type,press:profile(t).press+inc,at:Date.now()}
 const ids=Object.keys(b.personal)
 if(ids.length>200)delete b.personal[ids.sort((a,c)=>b.personal[a].at-b.personal[c].at)[0]]
 save()
}
export const pressure=(at=Date.now())=>Math.max(0,state().stress-Math.max(0,at-state().at)/180000)
let lastShot=0
export function incident(t,type,amount=0){
 const at=Date.now(),b=state()
 if(type==='枪声'){
  if(at-lastShot<1400)return
  lastShot=at
 }
 b.stress=Math.min(10,pressure(at)+amount);b.at=at
 if(t&&amount)setPersona(t,profile(t).type,1)
 b.events.push({key:t?.project.key,type,at,n:t?.number})
 b.events=b.events.slice(-120)
 save()
}
export function history(key){return state().events.filter(e=>!e.key||e.key===key)}
export function approvalLine(t,now=Date.now()){
 const a=t?.approvals?.[0]
 if(!a||t.status!=='等待确认')return ''
 const min=Math.max(0,Math.floor((now-a.at)/60000))
 const time=min>0?min+' 分钟':'不到 1 分钟'
 return '老板，我在等你批这一步。已经等了'+time+'。'
}
export function money(usage,rate=0){
 const exact=Number.isFinite(usage?.cost)
 const cost=exact?usage.cost:Number.isFinite(usage?.total)&&rate>0?usage.total*rate/1e6:null
 return cost===null?'费用未知':(exact?'':'≈')+(cost>0&&cost<.001?'<$0.001':'$'+cost.toFixed(cost<1?3:2))
}
export function conflicts(tasks){
 const bins=new Map(),result=[]
 for(const t of tasks){
  if(!t.busy||t.status==='停止中')continue
  const names=new Set([...(t.changed||[]),...(t.editing||[])])
  for(const match of (t.patch||'').matchAll(/^\+\+\+ (?:b\/)?([^\n\t]+)|^([^\n]{1,240})\r?\n(?=@@ )/gm)){
   const file=(match[1]||match[2]).trim()
   if(!file.startsWith('+++ ')&&file!=='/dev/null')names.add(file)
  }
  for(let raw of names){
   if(typeof raw!=='string')continue
   let file=raw.replaceAll('\\','/').replace(/^\.\//,'')
   const root=(t.project.cwd||'').replaceAll('\\','/')
   const windows=/^[A-Za-z]:/.test(root)
   if(windows)file=file.toLowerCase()
   const base=(windows?root.toLowerCase():root).replace(/\/$/,'')
   if(base&&file.startsWith(base+'/'))file=file.slice(base.length+1)
   const parts=[]
   for(const part of file.split('/')){
    if(part==='..'&&parts.length&&parts.at(-1)!=='..')parts.pop()
    else if(part&&part!=='.')parts.push(part)
   }
   file=parts.join('/')
   if(!file||file.length>1024)continue
   const k=JSON.stringify([t.project.key,t.worktree?.id||'',file])
   if(!bins.has(k))bins.set(k,{file,ids:new Set()})
   bins.get(k).ids.add(t.id)
  }
 }
 for(const {file,ids} of bins.values())if(ids.size>1)result.push({file,ids:[...ids]})
 return result
}
export function addresses(tasks,name,words){
 const aliases=new Map()
 for(const t of tasks){
  const names=[name(t),t.hireName,t.provider,t.number?'#'+t.number:'',t.number?t.number+'号':'',t.provider==='Claude'?'Claude Code':'',t.provider==='DeepSeek'?'DS':'']
  for(let s of names.filter(Boolean)){
   s=s.trim().toLowerCase()
   if(!s)continue
   if(!aliases.has(s))aliases.set(s,new Set())
   aliases.get(s).add(t)
  }
 }
 const sorted=[...aliases.keys()].sort((a,b)=>b.length-a.length)
 const rows=[]
 for(const chunk of words.split(/([，,；;。\n]+)/)){
  const value=chunk.trim()
  if(!value)continue
  const match=sorted.find(k=>value.toLowerCase().startsWith(k)&&(!/[a-z0-9]$/i.test(k)||!/[a-z0-9]/i.test(value[k.length]||'')))
  if(match){
   rows.push({target:value.slice(0,match.length),text:value.slice(match.length).replace(/^[\s:：]+/,''),candidates:[...aliases.get(match)].map(t=>({id:t.id,stamp:version(t)}))})
  }else if(!rows.length||/^[；;\n。]$/.test(rows.at(-1).mark||'')&&!/^[，,；;。\n]+$/.test(value)){
   rows.push({target:'未识别收件人',text:value,candidates:[]})
  }else{
   const row=rows.at(-1)
   if(/^[，,；;。\n]+$/.test(value))row.mark=value
   else{row.text+=(row.text?(row.mark||' '):'')+value;row.mark=''}
  }
 }
 return rows
}

export function reaction({type,press}){
 const strength={'冷幽默':.72,'谨慎':1.24,'直脾气':.93,'爱讲道理':.83,'擅长甩锅':1.09}
 return (strength[type]||1)*(1+Math.min(press,5)*.048)
}
// Count distinct shared workflows, including those completed earlier in this
// office. A delegated round counts once even if a role appears several times.
export function partners(t,jobs){
 const totals=new Map()
 for(const job of jobs){
  if(job.key!==t.project.key||!job.lines?.some(l=>l.id===t.id))continue
  for(const id of new Set(job.lines.map(l=>l.id))){
   if(id&&id!==t.id)totals.set(id,(totals.get(id)||0)+1)
  }
 }
 return [...totals].sort((a,b)=>b[1]-a[1])
}
