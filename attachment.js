import {tr} from './language.js'

// Files stay in the browser, scoped to the draft, until the user confirms.
const imageTypes=['image/jpeg','image/png','image/webp']
function unsupported(){return Error(tr('请使用图片或 UTF-8 文本文件'))}
async function encode(file){
 const name=file.name.replace(/[\\/\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,'_').slice(-100)||'file'
 if(imageTypes.includes(file.type)){
  if(file.size>12*1024*1024)throw Error(tr('图片过大'))
  const image=await createImageBitmap(file)
  try{
   const canvas=document.createElement('canvas'),s=Math.min(1,1920/Math.max(image.width,image.height))
   canvas.width=Math.max(1,Math.round(image.width*s));canvas.height=Math.max(1,Math.round(image.height*s))
   const g=canvas.getContext('2d')
   g.fillStyle='#fff';g.fillRect(0,0,canvas.width,canvas.height)
   g.drawImage(image,0,0,canvas.width,canvas.height)
   for(const quality of [.88,.72,.55]){
    const jpeg=canvas.toDataURL('image/jpeg',quality).split(',')[1]
    if(jpeg.length<=2000000)return {name,jpeg}
   }
   throw Error(tr('图片过大'))
  }finally{image.close()}
 }
 if(file.size>48000)throw Error(tr('文本附件过长'))
 if(!/\.(txt|md|csv|json|jsonl|log|tsv|xml|ya?ml|toml|html|css|[cm]?[jt]sx?|py|go|rs|c|cpp|h|java|sql|diff|patch|sh|ps1|vue|swift|ini)$/i.test(name))throw unsupported()
 let text
 try{text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())}catch{throw unsupported()}
 if(!text.trim()||text.includes('\0'))throw unsupported()
 if(text.length>10000)throw Error(tr('文本附件过长'))
 return {name,text}
}
export function composerFiles(container,input){
 const drafts=new Map(),owners=new WeakMap()
 const pick=document.createElement('button'),file=document.createElement('input'),strip=document.createElement('div')
 let key,context={},warning='',chosen
 const action=container.querySelector('.boardActions,.submitRow')
 pick.type='button';pick.className='attachPick'
 pick.title='添加附件';pick.setAttribute('aria-label',pick.title)
 pick.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m9 13 7-7a3 3 0 0 1 4 4L10 20A5 5 0 0 1 3 13L14 2m-5 11a1.5 1.5 0 0 0 2 2l6-6"/></svg>'
 file.type='file';file.hidden=true;file.multiple=true
 strip.className='fileStrip';strip.setAttribute('role','status')
 pick.hidden=strip.hidden=true
 action.prepend(pick);input.before(file,strip)
 function preview(item){
  if(!item.data)return
  const d=document.createElement('dialog'),header=document.createElement('div')
  const close=document.createElement('button'),label=document.createElement('bdi')
  d.className='studioDialog filePreview'
  close.type='button';close.textContent='×';close.setAttribute('aria-label',tr('关闭'))
  label.textContent=item.data.name;label.translate=false
  d.setAttribute('aria-label',label.textContent)
  header.append(label,close);d.append(header)
  if(item.url){
   const image=new Image();image.src=item.url;image.alt=label.textContent;d.append(image)
  }else{
   const pre=document.createElement('pre');pre.translate=false
   pre.dir='auto';pre.textContent=item.data.text;d.append(pre)
  }
  d.addEventListener('keydown',e=>e.stopPropagation())
  d.onclose=()=>d.remove()
  close.onclick=()=>d.close()
  document.body.append(d);d.showModal()
 }
 function render(){
  pick.hidden=!context.enabled
  pick.disabled=!!context.disabled
  strip.replaceChildren()
  for(const item of drafts.get(key)||[]){
   const group=document.createElement('div'),b=document.createElement('button'),label=document.createElement('bdi')
   const show=document.createElement('button')
   group.className='fileItem'
   show.type=b.type='button';b.disabled=pick.disabled;b.title='移除附件'
   b.setAttribute('aria-label',tr('移除附件')+' '+item.file.name)
   show.disabled=!item.data;show.onclick=()=>preview(item)
   if(item.url){
    const thumb=new Image();thumb.src=item.url;thumb.alt=''
    show.append(thumb)
   }
   label.textContent=item.file.name;label.translate=false
   show.append(label)
   b.textContent=item.data?'×':'…'
   b.onclick=()=>{remove(item);warning='';render()}
   group.append(b,show)
   strip.append(group)
  }
  if(warning){
   const message=document.createElement('small')
   message.textContent=warning;strip.append(message)
  }
  strip.hidden=!context.enabled||!strip.childElementCount
 }
 function remove(item){
  const set=drafts.get(item.key)
  set?.delete(item)
  if(!set?.size)drafts.delete(item.key)
  if(item.url)URL.revokeObjectURL(item.url)
 }
 async function add(f){
  if(!context.enabled||context.disabled)return
  const items=drafts.get(key)||new Set()
  if(items.size>=4||[...drafts.values()].reduce((n,v)=>n+v.size,0)>=16){warning='附件数量已达上限';return render()}
  if(imageTypes.includes(f.type)&&(!context.local||context.provider==='DeepSeek')){warning='此会话仅支持文本附件';return render()}
  const item={key,file:f}
  drafts.set(key,items);items.add(item)
  warning='';render()
  try{
   item.data=await encode(f)
   if(!items.has(item))return
   if(item.data.jpeg){
    const bytes=Uint8Array.from(atob(item.data.jpeg),c=>c.charCodeAt(0))
    item.url=URL.createObjectURL(new Blob([bytes],{type:'image/jpeg'}))
   }
   owners.set(item.data,item)
  }catch(e){
   remove(item)
   if(item.key===key)warning=e instanceof DOMException?'请使用图片或 UTF-8 文本文件':e.message
  }
  if(item.key===key)render()
 }
 pick.onclick=()=>{chosen=key;file.click()}
 file.onchange=()=>{
  if(chosen===key)for(const f of file.files)add(f)
  file.value=''
 }
 container.addEventListener('dragover',e=>{
  if(!e.dataTransfer?.types.includes('Files'))return
  e.preventDefault()
  if(context.enabled)container.classList.add('fileDrop')
 })
 container.addEventListener('dragleave',e=>{if(!container.contains(e.relatedTarget))container.classList.remove('fileDrop')})
 container.addEventListener('drop',e=>{
  container.classList.remove('fileDrop')
  if(!e.dataTransfer?.files.length)return
  e.preventDefault()
  for(const f of e.dataTransfer.files)add(f)
 })
 input.addEventListener('paste',e=>{
  if(!e.clipboardData?.files.length||!context.enabled)return
  e.preventDefault()
  for(const f of e.clipboardData.files)add(f)
 })
 return {
  select(next,options){
   const changed=key!==next
   if(changed)warning=''
   key=next
   const update=changed||context.enabled!==options.enabled||context.disabled!==options.disabled
   context=options
   if(update)render()
  },
  has:()=>!!drafts.get(key)?.size,
  payload(){
   return [...drafts.get(key)||[]].map(item=>item.data)
  },
  clear(bundle){
   for(const data of bundle||[]){
    const item=owners.get(data)
    if(item)remove(item)
   }
   warning='';render()
  },
  async post(data,bundle){
   if(!context.enabled||bundle.some(v=>!v||owners.get(v)?.key!==key))throw Error(tr('附件尚未就绪'))
   if(data.provider!==context.provider||data.project!==context.project)throw Error(tr('会话已变化，请重新选择'))
   const target=data.action==='run'?document.querySelector('#dispatch select,select#workspace')?.selectedOptions[0]?.textContent:
     document.querySelector('#receiver')?.textContent
   const lines=[tr('确认发送附件？'),[target,data.provider].filter(Boolean).join(' / '),...bundle.map(f=>f.name)]
   if(bundle.some(f=>f.jpeg)&&data.provider!=='Codex')lines.push(tr('图片以本机临时路径发送，需要工具支持读取。'))
   if(!window.confirm(lines.join('\n')))throw Error(tr('已取消'))
   return fetch('/desk/attachments',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,files:bundle,confirm:true})})
  }
 }
}
