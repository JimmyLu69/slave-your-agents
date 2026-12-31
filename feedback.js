import {tr,ask} from './language.js'
import {recordingMode} from './focus.js'

function el(tag,text){
 const n=document.createElement(tag)
 if(text)n.textContent=tr(text)
 return n
}
function button(text,fn){
 const b=el('button',text);b.type='button';b.onclick=fn;return b
}
// Only the selected sandbox's own canvas. Never capture a desktop or another tab.
export function gameFrame(frame){
 return new Promise(resolve=>{
  const channel=new MessageChannel()
  const done=image=>{clearTimeout(timer);channel.port1.close();resolve(image)}
  const timer=setTimeout(()=>done(null),1200)
  channel.port1.onmessage=({data})=>done(data instanceof Blob&&data.type==='image/jpeg'&&data.size<5000000?data:null)
  frame.contentWindow?.postMessage('office-frame','*',[channel.port2])
 })
}
export function annotate({key,targets,source,review=false,done}){
 if(recordingMode||document.querySelector('#visualNote'))return
 const dialog=el('dialog');dialog.id='visualNote'
 const heading=el('div'),pick=el('select'),cancel=button('取消',()=>dialog.close())
 heading.className='noteHead';heading.append(el('strong',review?'截图返工':'试玩反馈'),pick,cancel)
 const canvas=el('canvas'),g=canvas.getContext('2d'),stage=el('div'),info=el('p'),note=el('textarea'),status=el('output')
 stage.className='noteStage'
 const empty=el('span','粘贴截图，或选择一张图片')
 stage.append(canvas,empty)
 canvas.hidden=true
 pick.setAttribute('aria-label',tr('选择员工'))
 for(const t of targets){
  const option=el('option')
  option.value=t.id;option.translate=false
  option.textContent=(t.name||t.hireName||t.provider)+'  ·  #'+t.number+'  '+(t.provider||'')
  pick.append(option)
 }
 if(!targets.length)pick.append(el('option','本项目没有可用的办公室会话'))
 pick.disabled=targets.length<2
 note.placeholder=tr('写下问题、复现步骤和期望结果');note.maxLength=1800
 info.textContent=tr('在图片上拖动圈出问题，可标记 10 处。确认后发送给所选 Agent。')
 const file=el('input');file.type='file';file.hidden=true;file.accept='image/png,image/jpeg,image/webp'
 const marks=[]
 let picture,drag,sending=false,loading=0
 function draw(){
  if(!picture)return
  const {width:w,height:h}=canvas
  g.drawImage(picture,0,0,w,h)
  const r=Math.max(9,Math.round(w/75))
  for(const [i,m] of [...marks,...drag?[drag]:[]].entries()){
   const {x,y,u,v}=m,cx=(x+u)*w/2,cy=(y+v)*h/2
   g.beginPath();g.ellipse(cx,cy,Math.abs(x-u)*w/2,Math.abs(y-v)*h/2,0,0,2*Math.PI)
   g.lineWidth=r*.5;g.strokeStyle='#fff';g.stroke()
   g.lineWidth=r*.3;g.strokeStyle='#ce3c22';g.stroke()
   const a=Math.max(r,Math.min(w-r,Math.min(x,u)*w)),b=Math.max(r,Math.min(h-r,Math.min(y,v)*h))
   g.fillStyle='#ce3c22';g.beginPath();g.arc(a,b,r,0,Math.PI*2);g.fill()
   g.fillStyle='#fff';g.textAlign='center';g.textBaseline='middle';g.font='bold '+r*1.25+'px sans-serif';g.fillText(i+1,a,b)
  }
 }
 const point=e=>{
  const b=canvas.getBoundingClientRect(),unit=n=>Math.min(1,Math.max(0,n))
  return {u:unit((e.clientX-b.left)/b.width),v:unit((e.clientY-b.top)/b.height)}
 }
 canvas.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0||sending||marks.length>=10)return
  const {u,v}=point(e);drag={x:u,y:v,u,v};canvas.setPointerCapture(e.pointerId)
 }
 canvas.onpointermove=e=>{if(e.isPrimary&&drag){Object.assign(drag,point(e));draw()}}
 canvas.onpointerup=e=>{
  if(!drag||!e.isPrimary)return
  const {u,v}=point(e)
  if(Math.abs(u-drag.x)>.008&&Math.abs(v-drag.y)>.008)marks.push({...drag,u,v})
  drag=null;draw()
 }
 canvas.onpointercancel=()=>{drag=null;draw()}
 async function load(value){
  const seq=++loading
  try{
   const src=await value
   if(!src||src instanceof Blob&&(!['image/png','image/jpeg','image/webp'].includes(src.type)||src.size>16000000))throw Error()
   const img=await createImageBitmap(src)
   if(!dialog.open||seq!==loading){img.close();return}
   picture?.close();picture=img;drag=null;marks.length=0
   const scale=Math.min(1,1600/Math.max(img.width,img.height))
   canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale))
   canvas.hidden=false;empty.hidden=true;status.textContent='';draw()
  }catch{if(seq===loading)status.textContent=tr('未能读取画面，请粘贴或选择截图。')}
 }
 file.onchange=()=>{if(file.files[0])load(file.files[0]);file.value=''}
 dialog.onpaste=e=>{
  const img=Array.from(e.clipboardData.files).find(x=>x.type.startsWith('image/'))
  if(img&&!sending){e.preventDefault();load(img)}
 }
 const controls=el('div'),send=button(review?'发给原员工':'提交反馈',async()=>{
  const t=targets.find(t=>t.id===pick.value),text=note.value.trim()
  if(!t||sending||drag)return
  if(!text){note.focus();status.textContent=tr('请填写意见');return}
  if(review&&!picture){status.textContent=tr('请先选择图片');return}
  if(!ask([tr('确认将反馈发送给真实会话？'),(t.name||t.hireName||t.provider)+' #'+t.number,
   picture?tr('将发送图中全部内容，临时图保留约 30 分钟。'):tr('仅发送文字')].join('\n')))return
  const submitted=Date.now()
  sending=true;send.disabled=true;cancel.disabled=true;note.disabled=true;pick.disabled=true
  try{
   const pct=x=>Math.round(x*10000)/100
   const areas=marks.map(m=>[Math.min(m.x,m.u),Math.min(m.y,m.v),Math.max(m.x,m.u),Math.max(m.y,m.v)].map(pct))
   const jpeg=picture?canvas.toDataURL('image/jpeg',.85).split(',')[1]:null
   const res=await fetch('/feedback',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    kind:review?'review':'game',key,id:t.id,round:t.round??t.ref,text,areas,jpeg,confirm:true})})
   if(!res.ok)throw Error(await res.text()||'无法发送，请检查图片大小和会话状态')
   dialog.close();done?.(t.id,{text:text.trim(),submitted})
  }catch(err){status.textContent=tr(err.message)}
  finally{sending=false;cancel.disabled=false;send.disabled=false;note.disabled=false;pick.disabled=targets.length<2}
 })
 send.className='noteSend';send.disabled=!targets.length
 controls.className='noteFoot';controls.append(button('选择图片',()=>{if(!sending)file.click()}),button('撤销标记',()=>{if(!sending){marks.pop();draw()}}),status,send)
 dialog.append(heading,stage,info,note,file,controls)
 dialog.addEventListener('keydown',e=>e.stopPropagation())
 dialog.oncancel=e=>{if(sending)e.preventDefault()}
 dialog.onclose=()=>{picture?.close();dialog.remove()}
 document.body.append(dialog);dialog.showModal();note.focus()
 if(source)load(source)
}
