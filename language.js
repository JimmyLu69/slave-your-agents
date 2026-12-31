// The strings stored by the server and the action identifiers stay in their
// original language. Only interface text is localized, never command payloads.
export const languages={'zh-CN':'简体中文',en:'English','zh-TW':'繁體中文',ja:'日本語',ko:'한국어',es:'Español','pt-BR':'Português (Brasil)',fr:'Français',de:'Deutsch',nl:'Nederlands',pl:'Polski',ar:'العربية',he:'עברית'}
const source='zh-CN',setting='officeLanguage'
let lang=source,pack={},observer,token=0,matcher,controls=[]
const han=/[\u3400-\u9fff]/
const memory=new WeakMap(),cache=new Map()
const protectedNames=new Set()
export const currentLanguage=()=>lang
// Use resolved family names on 3D canvases. A font that finishes loading
// after the first frame invalidates cached displays once, not every frame.
const typefaces={modern:'现代黑体',editorial:'宋体标题',system:'系统字体'}
let family='system-ui, sans-serif',typeRevision=0
export const canvasSans=()=>family
export const typographyKey=()=>lang+'-'+typeRevision
function refreshTypeface(){
 family=getComputedStyle(document.documentElement).getPropertyValue('--sans').trim()||'system-ui, sans-serif'
 const revision=++typeRevision
 window.dispatchEvent(new Event('office-typography'))
 document.fonts?.load('500 20px '+family,'Aa01工作').then(fonts=>{
  if(revision===typeRevision&&fonts.length){
   typeRevision++
   window.dispatchEvent(new Event('office-typography'))
  }
 }).catch(()=>{})
}
function applyTypeface(id,save=false){
 if(!Object.hasOwn(typefaces,id))id='modern'
 document.documentElement.dataset.typeface=id
 for(const picker of document.querySelectorAll('select[data-typeface]'))picker.value=id
 if(save)try{localStorage.setItem('officeTypeface',id)}catch{}
 refreshTypeface()
}
function addTypefacePicker(language){
 const picker=document.createElement('select')
 picker.dataset.typeface=''
 picker.setAttribute('aria-label','界面字体')
 picker.title='界面字体'
 for(const [id,label] of Object.entries(typefaces))picker.add(new Option(label,id))
 picker.onchange=()=>applyTypeface(picker.value,true)
 if(language.closest('#officeMore,#deskMore'))language.after(picker)
 else{
  const control=document.createElement('label')
  control.className='fontChoice'
  const icon=document.createElement('span')
  icon.setAttribute('aria-hidden','true')
  icon.textContent='Aa'
  control.append(icon,picker)
  language.after(control)
 }
}
export function preserveName(value){
 if(typeof value==='string'&&han.test(value)&&value.length<200&&protectedNames.size<2048)protectedNames.add(value)
 return value
}
const lookup=k=>Object.hasOwn(pack,k)?pack[k]:undefined
function render(value){
 if(!han.test(value))return value
 let hit=lookup(value)
 if(hit)return hit
 const core=value.trim()
 hit=lookup(core)
 if(hit)return value.replace(core,()=>hit)
 // Keep IDs, names, counts, key caps and separators outside translated text.
 return value.split(/(\s*·\s*|[\n\t　]+|\s+\/\s+)/).map(part=>{
  if(!han.test(part))return part
  const phrase=part.trim()
  const exact=lookup(phrase)
  if(exact)return part.replace(phrase,()=>exact)
  const clean=phrase.replace(/^[＋↑↓＋•　…\s]+|[！】，、：：（）「」？…。：↗]+$/g,'')
  if(clean&&lookup(clean))return part.replace(clean,()=>lookup(clean))
  return part.replace(matcher,(key,offset,s)=>{
   const left=s[offset-1]||'',right=s[offset+key.length]||''
   if(han.test(left)||han.test(right))return key
   const spaced=!['zh-TW','ja'].includes(lang)
   return (spaced&&/[\w]/.test(left)?' ':'')+lookup(key)+(spaced&&/[\w]/.test(right)?' ':'')
  })
 }).join('')
}
export function tr(value){
 if(lang===source||typeof value!=='string'||!han.test(value))return value
 if(cache.has(value))return cache.get(value)
 const output=render(value)
 if(value.length<250){if(cache.size>1800)cache.clear();cache.set(value,output)}
 return output
}
export function ask(message){return window.confirm(tr(message))}
export function requestText(message,initial=''){return window.prompt(tr(message),initial)}

const skip='[translate=no],script,style,svg,code,pre,kbd,[contenteditable],.coExcerpt,.taskAbstract,#taskRows summary strong,#taskRows .agentLine strong,#people summary strong,#people [data-id] b,#people [data-id] span,#content,#path,#artist,#song,#playTitle,#wallSelection,#agentName,.radioList label span,#exchange span,.prDiff,#result,#opsImage'
const attrs=['title','aria-label','placeholder','alt']
function patch(node,attr=''){
 const element=attr?node:node.parentElement
 if(!element)return
 const now=attr?node.getAttribute(attr):node.data
 if(!now)return
 const old=memory.get(node)?.[attr]
 if(!old&&(!han.test(now)||lang===source))return
 if(element.closest(skip))return
 if(!attr&&(element.matches('input,textarea')||element.matches('#taskTitle:not([data-empty])')))return
 if(attr==='title'&&element.matches('[data-id],[data-task],#people summary,#taskRows summary'))return
 if(!attr&&element.matches('option')&&!element.hasAttribute('value'))element.value=element.textContent
 const raw=old?.shown===now?old.raw:now
 const shown=protectedNames.has(raw)&&(element.matches('option,strong,b,small,h2,h3')||element.closest('#detail,#taskHeading'))?raw:tr(raw)
 if(shown===now)return
 let entry=memory.get(node)
 if(!entry){entry={};memory.set(node,entry)}
 entry[attr]={raw,shown}
 if(attr)node.setAttribute(attr,shown)
 else node.data=shown
}
function walk(node){
 if(node.nodeType===3){patch(node);return}
 if(node.nodeType!==1||node.closest(skip))return
 const it=document.createTreeWalker(node,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{
  acceptNode:n=>n.nodeType===1&&n.matches(skip)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT
 })
 let n=node
 do{
  if(n.nodeType===3)patch(n)
  else for(const attr of attrs)if(n.hasAttribute(attr))patch(n,attr)
 }while(n=it.nextNode())
}
function watch(changes){
 const nodes=new Set()
 for(const record of changes){
  if(record.type==='attributes')patch(record.target,record.attributeName)
  else if(record.type==='characterData')patch(record.target)
  else for(const node of record.addedNodes)if(node.isConnected)nodes.add(node)
 }
 for(const node of nodes)if(!nodes.has(node.parentElement))walk(node)
}
export async function chooseLanguage(id){
 if(!Object.hasOwn(languages,id))id=source
 const turn=++token
 let messages={}
 try{
  if(id!==source){
   const res=await fetch('/locales/'+id+'.json')
   if(!res.ok)throw Error('Locale file unavailable')
   messages=await res.json()
  }
 }catch{
  if(turn!==token)return
  for(const c of controls)c.value=lang
  return false
 }
 if(turn!==token)return
 lang=id;pack=messages;cache.clear()
 const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
 matcher=new RegExp(Object.keys(pack).sort((a,b)=>b.length-a.length).map(escape).join('|')||'(?!)','gu')
 observer?.disconnect()
 document.documentElement.lang=id
 refreshTypeface()
 document.documentElement.dir=['he','ar'].includes(id)?'rtl':'ltr'
 for(const c of controls)c.value=id
 if(id!==source||observer)walk(document.body)
 if(id!==source){
  observer??=new MutationObserver(watch)
  observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:attrs})
 }
 try{localStorage.setItem(setting,id)}catch{}
 const desk=document.querySelector('footer')
 if(desk)desk.dataset.deskKeys=tr('V  视角　　L  台灯　　Z  百叶帘　　Tab  工作台　　Esc  起身')
 window.dispatchEvent(new CustomEvent('office-language',{detail:id}))
 return true
}
export function preferredLanguage(tags){
 for(const tag of tags){
  const code=tag.toLowerCase().replaceAll('_','-')
  if(/^zh(-|$)/.test(code))return /-(hant|tw|hk|mo)(-|$)/.test(code)?'zh-TW':source
  const main=code.split('-')[0]
  if(main==='pt')return 'pt-BR'
  if(Object.hasOwn(languages,main))return main
 }
 return 'en'
}
export async function initLanguage(){
 controls=[...document.querySelectorAll('[data-language]')]
 for(const select of controls){
  if(select.id!=='demoLanguage')addTypefacePicker(select)
  select.translate=false
  select.dir='auto'
  for(const [id,label] of Object.entries(languages)){
   const option=new Option(label,id);option.lang=id;option.dir='auto';select.add(option)
  }
  select.onchange=()=>chooseLanguage(select.value)
 }
 let saved,font
 try{saved=localStorage.getItem(setting);font=localStorage.getItem('officeTypeface')}catch{}
 applyTypeface(font)
 window.addEventListener('storage',e=>{if(e.key==='officeTypeface')applyTypeface(e.newValue)})
 const preferred=preferredLanguage(navigator.languages?.length?navigator.languages:[navigator.language||''])
 if(!await chooseLanguage(Object.hasOwn(languages,saved)?saved:preferred))await chooseLanguage(source)
 window.addEventListener('storage',e=>{if(e.key===setting&&lang!==e.newValue)chooseLanguage(e.newValue)})
}
