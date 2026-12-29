import * as T from './three.module.js'
import {mergeGeometries} from './utils/BufferGeometryUtils.js'

// Activity hints are deliberately local. Never inspect the project tree or
// copy a conversation into a texture. Explicit project names win over tasks.
const themes=[
 ['game',/游戏|遊戲|游戏引擎|关卡|手柄|独立游戏|ゲーム|게임|\b(?:games?|gaming|unity|unreal|godot|gameplay|videogame|phaser|rpg|webgl)\b/i],
 ['design',/设计|設計|插画|海报|排版|图标|配色|视觉|デザイン|디자인|\b(?:design|ui|ux|figma|concept|typography|icons?|artwork|logo|illustrations?)\b/i],
 ['code',/开发|开发者|编程|調試|修复|代码|接口|前端|后端|脚本|编译|開発|개발|\b(?:api|code|sdk|backend|frontend|compiler|cli|build|debug|fix|tests?|web|server|python|react|typescript|node|rust)\b/i]
]
function detect(s){
 const text=String(s||'').slice(0,460).replace(/([a-z])([A-Z])/g,'$1 $2').replace(/_/g,' ')
 return themes.find(([,pattern])=>pattern.test(text))?.[0]
}
export function projectTheme(task){
 return detect(task.project?.name)||detect(task.current||task.title)||
  (task.display==='image'||task.behavior==='image'?'design':
   task.terminal||task.patch||['test','code','terminal'].includes(task.behavior)?'code':'')
}

// Every solid piece has baked vertex colour. One instanced draw per item
// type, shared by all sixty seats regardless of orientation or finish.
function model(kind){
 const parts=[]
 function part(geo,color,x,y,z,ry=0,rx=0){
  const g=geo.index?geo.toNonIndexed():geo
  if(g!==geo)geo.dispose()
  g.rotateX(rx).rotateY(ry).translate(x,y,z)
  const a=new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count*3),3)
  const c=new T.Color(color)
  for(let i=0;i<a.count;i++)a.setXYZ(i,c.r,c.g,c.b)
  g.setAttribute('color',a)
  parts.push(g)
 }
 const slab=(color,x,y,z,w,h,d,ry=0)=>part(new T.BoxGeometry(w,h,d),color,x,y,z,ry)
 const disc=(color,x,y,z,r,h)=>part(new T.CylinderGeometry(r,r,h,16),color,x,y,z)
 const ball=(color,x,y,z,w,h,d,ry=0)=>part(new T.SphereGeometry(1,16,10).scale(w,h,d),color,x,y,z,ry)
 const ink=0x272c37,coal=0x12161a,cream=0xf7eddb,brass=0xc19051
 const swatches=[0x526985,0x849eae,0xc47a61,brass,0xded4b6]
 if(kind==='game'){
  // Two thumb sticks, D-pad, shoulder keys and enamel face buttons.
  ball(0xf2ece1,0,.024,0,.076,.02,.043)
  for(const s of [-1,1]){
   ball(ink,s*.057,.019,.024,.021,.018,.049,-s*.28)
   ball(cream,s*.055,.026,.022,.021,.018,.05,-s*.28)
   slab(ink,s*.047,.027,-.034,.033,.011,.011)
   disc(coal,s*.022,.043,.018,.014,.005)
   disc(ink,s*.022,.049,.018,.009,.01)
   disc(coal,s*.022,.054,.018,.012,.005)
  }
  for(const w of [true,false])slab(ink,-.046,.043,-.008,w?.026:.009,.006,w?.009:.026)
  for(let i=0;i<4;i++)disc(swatches[i],.046+.011*Math.sin(i*1.57),.043,-.008+.011*Math.cos(i*1.57),.004,.007)
  slab(ink,0,.044,-.012,.026,.003,.011)
 }else if(kind==='design'){
  slab(ink,0,.005,0,.185,.01,.126)
  slab(0x46535b,0,.0106,0,.168,.002,.111)
  for(let i=0;i<5;i++)slab(swatches[i],-.06+.03*i,.012,0,.029,.001,.073)
  for(const x of [-.058,-.012,.05])slab(cream,x,.012,-.046,.026,.001,.002)
  part(new T.CylinderGeometry(.004,.004,.151,10),cream,.003,.016,.048,.11,1.571)
  ball(brass,.077,.016,.04,.004,.004,.006)
 }else if(kind==='code'){
  slab(ink,0,.014,0,.169,.028,.104)
  slab(0x5b6977,0,.03,0,.166,.005,.101)
  for(let i=0;i<17;i++)slab(coal,-.064+.008*i,.033,-.009,.004,.002,.045)
  for(let i=0;i<4;i++){
   slab(0x89949e,-.061+.029*i,.016,.052,.025,.016,.004)
   slab(coal,-.061+.029*i,.016,.054,.02,.012,.003)
   slab(i%2?0x9ca9b5:0xe4a046,-.055+.029*i,.022,.056,.003,.002,.002)
  }
  slab(0xc4dff9,.052,.017,.052,.036,.003,.003)
  slab(brass,.06,.033,.038,.017,.001,.006)
 }else if(kind==='coffee'){
  disc(0x6b4e3b,0,.003,0,.053,.006)
  part(new T.CylinderGeometry(.043,.035,.09,24,1,true),cream,0,.051,0)
  part(new T.TorusGeometry(.041,.0026,6,28),cream,0,.096,0,0,Math.PI/2)
  disc(0x7c4931,0,.094,0,.041,.002)
  disc(0xc7915a,0,.095,0,.037,.001)
  part(new T.TorusGeometry(.025,.005,8,24).scale(.78,1,1),cream,.043,.054,0)
 }else if(kind==='pages'){
  for(let i=0;i<3;i++)slab([0xa0805e,0xe4d7bf,cream][i],0,.0015+i*.002,0,.144,.002,.169,.06*(i-2))
  slab(ink,-.036,.0066,-.063,.044,.0006,.006)
  for(let i=0;i<7;i++)slab(0x96938e,-.009,.0066,-.045+.008*i,.1-.026*(i%3===0),.0006,.0017)
  for(let i=0;i<4;i++)slab(swatches[i],-.04+.023*i,.0066,.042,.02,.0008,.014+i*.008)
 }else if(kind==='note'){
  slab(0xc49852,0,.010,0,.074,.008,.073)
  slab(0xf8dc82,0,.015,0,.074,.002,.073,.08)
  for(let i=0;i<3;i++)slab(0x935d41,-.003,.0165,-.015+i*.011,.043-i*.005,.001,.002,.08)
 }else if(kind==='phone'){
  slab(0x4d5f69,0,.005,0,.068,.01,.141)
  slab(coal,0,.011,0,.065,.002,.137)
  slab(0x768994,0,.0125,-.061,.018,.0009,.003)
  slab(0xaf8057,-.035,.006,-.036,.002,.003,.018)
 }
 const result=mergeGeometries(parts)
 for(const g of parts)g.dispose()
 return result
}

export function officeLife({scene,staff,drink,desks,lamps,strips}){
 const seating=new Map(),batches=new Map(),history=new Map(),mat=new T.Matrix4(),manual=new Set()
 const surface=new T.MeshStandardMaterial({vertexColors:true,roughness:.62})
 function add(kind,d,x,z,yaw=0){
  let mesh=batches.get(kind)
  if(!mesh){
   mesh=new T.InstancedMesh(model(kind),surface,desks.length)
   mesh.name='Office / '+kind
   mesh.receiveShadow=true;mesh.frustumCulled=false
   mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
   mesh.count=0;scene.add(mesh)
   batches.set(kind,mesh)
  }
  const s=d.reverse?-1:1
  mat.makeRotationY(yaw+(d.reverse?Math.PI:0)).setPosition(d.x+s*x,.788+(d.rise||0),d.z+s*z)
  mesh.setMatrixAt(mesh.count++,mat)
 }
 // The desk controls explicitly override any project-inspired finish or prop.
 function sync(board,now=Date.now()){
  const all=board.all(),active=new Set(),themes=new Map()
  for(const t of all){
   active.add(t.id)
   const start=Math.max(0,Math.min(now,Number(t.hiredAt)||Number(t.startedAt)||now))
   if(!history.has(t.id))history.set(t.id,{start,seed:[...String(t.id)].reduce((a,c)=>(a*33+c.charCodeAt(0))%1021,0)})
   const project=t.project.key,kind=projectTheme(t)
   if(kind&&(!themes.has(project)||t.busy))themes.set(project,kind)
  }
  for(const key of history.keys())if(!active.has(key)){history.delete(key);manual.delete(key)}
  seating.clear()
  for(const d of desks){
   const id=d.real?drink.leadId:d.occupant?.live,t=id&&board.get(id)
   d.projectFinish=''
   if(!t||!history.has(id))continue
   const h=history.get(id),kind=themes.get(t.project.key)
   if(kind)d.projectFinish=({game:'ink',design:'snow',code:'oak'})[kind]
   seating.set(id,{d,h,kind})
  }
  refresh=0
 }
 let refresh=0,nextLight=0
 const camera=new T.Vector3(),point=new T.Vector3(),clip=new T.Matrix4(),frustum=new T.Frustum(),box=new T.Sphere(point,1.23)
 function draw(now,view,quality){
  if(now<refresh&&camera.distanceToSquared(view.position)<.25)return
  refresh=now+125;camera.copy(view.position)
  frustum.setFromProjectionMatrix(clip.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse))
  for(const mesh of batches.values())mesh.count=0
  const dist=[25,64,144][quality]
  for(const [id,{d,h,kind}] of seating){
   if(!d.pod.active||manual.has(id)||point.set(d.x,.91,d.z).distanceToSquared(camera)>dist||!frustum.intersectsSphere(box))continue
   const age=(now-h.start)*.001,tilt=(h.seed%9-4)*.019
   if(kind)add(kind,d,-.65,.057,tilt)
   if(age>18+h.seed%24)add('pages',d,-.93,.018,tilt-.035)
   if(age>45+h.seed%50)add('coffee',d,.724,.119,tilt)
   if(age>92+h.seed%65)add('note',d,-.965,.053,.046+tilt)
   if(age>145+h.seed%55)add('phone',d,.573,.171,-tilt-.02)
  }
  for(const mesh of batches.values()){
   mesh.visible=mesh.count>0
   if(mesh.visible)mesh.instanceMatrix.needsUpdate=true
  }
 }
 // Existing point lights cover the common areas. Desktop strips and their
 // spill are local to individual six-person islands, with no extra lights.
 const warm=new T.Color(0xffddb1),cool=new T.Color(0xe2ecff),tint=new T.Color(),spill=new T.Color()
 const canvas=document.createElement('canvas')
 canvas.width=canvas.height=128
 const ctx=canvas.getContext('2d'),grad=ctx.createRadialGradient(64,64,2,64,64,63)
 grad.addColorStop(0,'#fff');grad.addColorStop(.74,'#ffffff6a');grad.addColorStop(1,'#ffffff00')
 ctx.fillStyle=grad;ctx.fillRect(0,0,128,128)
 const map=new T.CanvasTexture(canvas)
 const pool=new T.InstancedMesh(new T.PlaneGeometry(2.28,.964).rotateX(-Math.PI/2),
  new T.MeshBasicMaterial({map,transparent:true,blending:T.AdditiveBlending,depthWrite:false}),desks.length)
 pool.name='Office / task lighting';pool.frustumCulled=false;pool.count=0
 pool.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(pool)
 const zones=[...strips,...lamps.map(lamp=>({x:lamp.position.x,z:lamp.position.z,lamp}))]
 function updateLights(now,eye,day,rain){
  if(now<nextLight)return
  nextLight=now+220
  const night=1-day
  tint.copy(cool).lerp(warm,night*.89)
  for(const z of zones)z.people=0
  function visit(p){
   if(!p)return
   let best=null,range=31
   for(const z of zones){
    const r=(z.x-p.x)**2+(z.z-p.z)**2
    if(r<range){range=r;best=z}
   }
   if(best)best.people++
  }
  visit(eye)
  for(const [id,{d}] of seating){
   if(drink.traffic?.away(id)||staff.arrivals?.has(id))continue
   const m=d.occupant
   visit(d.real?drink.conferenceSeat?.at||drink.lead:m?.meeting?.at||m?.at)
  }
  for(const z of zones){
   const target=z.people?(.66+.34*Math.min(1,(z.people-1)/4)):0
   if(z.people)z.hold=now+4500
   const visible=target||(now<z.hold ? .4 : 0)
   z.power=T.MathUtils.lerp(z.power??visible,visible,visible>z.power ? .48 : .17)
   if(z.lamp)z.lamp.intensity=(2.3+night*2.4+rain*.84)*(.22+.94*z.power)
   else z.material.color.copy(tint).multiplyScalar(.072+.08*day+(.88+.24*night)*z.power)
  }
  pool.count=0
  for(const d of desks){
   const s=strips[d.zone*2+Number(d.bay)]
   if(!s||s.power<.03||!d.pod.active)continue
   mat.identity().setPosition(d.x,.789+(d.rise||0),d.z)
   pool.setMatrixAt(pool.count,mat)
   pool.setColorAt(pool.count++,spill.copy(tint).multiplyScalar((.024+night*.087+rain*.017)*s.power))
  }
  pool.visible=!!pool.count
  if(pool.visible)pool.instanceMatrix.needsUpdate=pool.instanceColor.needsUpdate=true
 }
 function tick(view,quality,day,rain,now=Date.now()){
  draw(now,view,quality)
  updateLights(now,view.position,day,rain)
 }
 return {sync,tick,zones,preference(id,style){
  if(style?.prop&&style.prop!=='auto')manual.add(id);else manual.delete(id)
  refresh=0
 }}
}
