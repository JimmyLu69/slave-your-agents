// Fictional sessions only. This module isn't served by the local office.
import {staffCount,bindDemo} from './demo-desk.js'
export {roster} from './demo-desk.js'
bindDemo()
const $=id=>document.getElementById(id)
const intro=$('demoIntro'),bar=$('previewControls'),play=$('demoPlay')
const meter=$('loadMeter'),label=$('loadStage'),percent=$('loadValue')
const {assetSizes:sizes,detail}=JSON.parse($('assetSizes').textContent)
let finished=false,failed=false,timer,phase=0,bytes=0,total=0
function fail(err){
 if(finished||failed)return
 failed=true
 clearTimeout(timer)
 console.error(err)
 label.textContent=/WebGL/i.test(String(err))?'无法启动 WebGL，请检查浏览器图形加速':'载入中断，请检查网络后重试'
 play.disabled=false;play.textContent='重新加载';play.onclick=()=>location.reload()
}
function show(text){
 if(finished||failed)return
 clearTimeout(timer)
 timer=setTimeout(()=>fail(Error('Office load stalled')),120000)
 if(text&&label.textContent!==text)label.textContent=text
 // Download bytes account for 54 points. The other 46 belong to actual scene milestones.
 const value=Math.min(99,Math.floor(54*bytes/total+phase))
 if(value>meter.value){meter.value=value;percent.textContent=value+'%'}
}
function step(text,done){
 phase=Math.max(phase,done)
 show(text)
}
// The initial model already has its final geometry and material parameters.
// All actors of the same base share these textures, so each image is fetched once.
const upgrades=[]
async function streamDetail(){
 let missing=0
 async function load(){
  while(upgrades.length){
   const {textures,url}=upgrades.shift()
   try{
    const img=new Image()
    img.fetchPriority='low';img.decoding='async';img.src=url
    await img.decode()
    // Wait between uploads and retain the current picture until decode succeeds.
    await new Promise(resolve=>requestAnimationFrame(resolve))
    for(const t of textures){
     const prev=t.image
     t.dispose()
     t.image=img;t.needsUpdate=true
     prev?.close?.()
    }
   }catch{missing++;console.warn('Detail texture unavailable',url)}
  }
 }
 await Promise.all([load(),load(),load()])
 performance.mark(missing?'office-detail-partial':'office-detail-ready')
}
function queueMaps(file,material){
 const id=file.slice('/assets/'.length,-4)
 const add=(keys,tag,priority)=>{
  const textures=[...new Set(keys.map(k=>material[k]).filter(Boolean))]
  if(textures.length)upgrades[priority?'unshift':'push']({textures,url:'/detail/'+id+'-'+tag+'.jpg'})
 }
 add(['map'],'diffuse',true)
 add(['normalMap'],'normal')
 add(['roughnessMap','metalnessMap'],'orm')
}
// The manifest contains the decoded file lengths. The stream returned by fetch
// is already decompressed, even when the CDN selected gzip or Brotli.
const pending=new Map()
async function download(url,size){
 const r=await fetch(url)
 if(!r.ok)throw Error('Asset '+url+' HTTP '+r.status)
 const reader=r.body.getReader(),data=new Uint8Array(size)
 let at=0
 for(;;){
  const {done,value}=await reader.read()
  if(done)break
  if(at+value.length>size)throw Error('Unexpected file size: '+url)
  data.set(value,at);at+=value.length
  bytes+=value.length;show()
 }
 if(at!==size)throw Error('Incomplete asset: '+url)
 return data.buffer
}
async function take(url){
 const file=pending.get(url)
 if(!file){
  const r=await fetch(url)
  if(!r.ok)throw Error('Asset '+url+' HTTP '+r.status)
  return r.arrayBuffer()
 }
 pending.delete(url)
 return file
}
function selection(scene,camera,{Frustum,Matrix4}){
 scene.updateMatrixWorld();camera.updateMatrixWorld()
 const clip=new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
 const visible=[]
 scene.traverseVisible(o=>{
  if(!(o.isMesh||o.isPoints||o.isLine||o.isSprite)||!o.layers.test(camera.layers))return
  if(o.frustumCulled&&!(o.isSprite?clip.intersectsSprite(o):clip.intersectsObject(o)))return
  visible.push(o)
 })
 return {traverse:fn=>visible.forEach(fn),traverseVisible:()=>{}}
}
const hour=new Date().getHours()
const sky=hour<5||hour>=22?'view9':hour<8?'view117':hour<11?'view28':hour<16?'manhattan':hour<18?'view81':hour<20?'view70':'view119'
for(const [path,length] of Object.entries(sizes)){
 if(/^\/assets\/(manhattan|view\d+)\.jpg$/.test(path)&&path!=='/assets/'+sky+'.jpg')continue
 total+=length
 const job=download(path,length)
 pending.set(path,job)
 job.catch(fail)
}
window.officeStartup={
 // Submit common static programs while CPU skinning and animation data are being assembled.
 prime(renderer,scene,camera,T){
  const view=camera.clone()
  view.position.set(5.77,1.58,-7.81);view.rotation.set(.214,1.54,0,'YXZ')
  const gl=renderer.getContext()
  if(gl.getExtension('KHR_parallel_shader_compile')){renderer.compile(selection(scene,view,T),view,scene);gl.flush()}
 },
 count:staffCount,fail,
 async warm(renderer,scene,camera,{Matrix4,Frustum}){
  await this.checkpoint('正在准备光影',33)
  // Match the starting camera and the final room's lights. Compiling the whole
  // scene would also create programs for hidden floors, inventory and mirrors.
  const subset=selection(scene,camera,{Frustum,Matrix4})
  const work=renderer.compileAsync(subset,camera,scene)
  const gl=renderer.getContext(),ext=gl.getExtension('KHR_parallel_shader_compile')
  gl.flush()
  this.prepareHands()
  delete this.prepareHands
  const programs=renderer.info.programs.slice()
  const progress=ext&&programs.length?setInterval(()=>{
   const count=programs.reduce((n,p)=>n+Number(gl.getProgramParameter(p.program,ext.COMPLETION_STATUS_KHR)),0)
   if(Number.isFinite(count))step('正在准备光影',33+10*count/programs.length)
  },90):null
  try{await work}finally{clearInterval(progress)}
  await this.checkpoint('正在渲染首帧',44)
 },
 async checkpoint(text,n){
  step(text,n)
  // Leave a paint opportunity between the expensive parts of scene construction.
  if(!document.hidden)await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)))
 },
 step,
 async response(path){return new Response(await take(path))},
 async model(loader,path){
  const gltf=await loader.parseAsync(await take(path),'/assets/')
  if(path.startsWith('/assets/portrait-'))queueMaps(path,gltf.scene.getObjectByName('Near').material)
  return gltf
 },
 async texture(loader,path){
  if(!pending.has(path))return loader.loadAsync(detail[path]||path)
  const url=URL.createObjectURL(new Blob([await take(path)],{type:'image/jpeg'}))
  try{
   const t=await loader.loadAsync(url)
   if(detail[path])upgrades[path.includes(sky+'.jpg')?'unshift':'push']({textures:[t],url:detail[path]})
   return t
  }finally{URL.revokeObjectURL(url)}
 },
 finish(){
  if(failed||finished)return
  finished=true;clearTimeout(timer);pending.clear()
  delete window.officeStartup
  intro.classList.remove('booting')
  meter.value=100;percent.textContent='100%';label.textContent='办公室已就绪'
  play.disabled=false;play.textContent='进入办公室'
  performance.mark('office-demo-ready')
  streamDetail()
 }
}
show('正在下载场景和人物')
const enter=()=>{intro.hidden=true;$('loadStatus').hidden=true;document.body.classList.add('demoPlaying')}
play.onclick=enter
$('demoInfo').onclick=()=>{document.exitPointerLock?.();intro.hidden=false;document.body.classList.remove('demoPlaying')}
window.addEventListener('keydown',e=>{if(!intro.hidden){e.stopImmediatePropagation();if(e.key==='Enter'&&!play.disabled&&!e.target.closest?.('select,button,a'))play.click()}},true)
for(const type of ['mousedown','pointerdown','click'])window.addEventListener(type,e=>{
 if(!intro.hidden&&!intro.contains(e.target)&&!bar.contains(e.target))e.stopImmediatePropagation()
},true)
import('/office-app.js').catch(fail)
