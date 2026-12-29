import * as T from '/three.module.js'
import {makeGallery,stairs} from './gallery.js'
import {makeTube} from './tube.js'

import {makeSpiral,makeLandingCap,makeDistantStairs} from './spiral.js'
import {observationLift} from './tower-lift.js'
const {height}=stairs

// Every continuously visible deck has a real slab and perimeter. The actor rig,
// workstations and simulations use coordinates relative to the occupied storey.
// Shift the building around that origin on arrival, never the player's x/z.
export function createAtrium({scene,limits,ground,groundBounds,box,mesh,inox,oak,oakFloor,walnut,brass,guardGlass,aluminum,plaster,officeStrips,ceiling,roofLight,graphite,sprig,greens}){
 const core=new T.Group()
 core.name='Central atrium'
 scene.add(core)
 core.add(ground)
 const tube=makeTube({root:ground,box,mesh,inox})
 const colliders=[]
 // Physical barriers are also part of the employee path grid. Widths in limits
 // are half-extents, already expanded by the walking radius.
 function barrier(x1,x2,z1,z2,kind,top=1.17){
  const rect=[(x1+x2)/2,(z1+z2)/2,0,0,top]
  rect.stairs=kind==='stairs'
  limits.push(rect)
  colliders.push({rect,w:(x2-x1)/2,d:(z2-z1)/2,kind})
 }
 barrier(-15.28,-7.69,-9.96,-5.1,'upper')
 barrier(-6.35,4.78,-9.96,-5.1,'upper')
 barrier(6.12,15.28,-9.96,-5.1,'upper')
 barrier(-15.28,-8.10,-9.96,-5.1,'lobby',height)
 barrier(-5.56,-2.56,-9.64,-6.15,'lobby',3.45)
 barrier(-4.18,-1.68,-9.64,-6.85,'lobby',3.45)
 barrier(-2.98,-.96,-9.22,-6.10,'lobby',3.45)
 barrier(-2.45,.21,-8.24,-5.54,'lobby',2.3)
 barrier(-.48,2.47,-7.38,-5.58,'lobby',1.36)
 barrier(12.2,15.38,-9.94,-7.27,'lift',height)
 // Move the lower lounges and game cabinets with their floor.
 for(const rect of groundBounds)colliders.push({rect,w:rect[2],d:rect[3],kind:'lobby'})
 function batch(parent){
  const sets=new Map()
  for(const m of parent.children){
   if(!m.isMesh||m.isInstancedMesh||m.material.transparent)continue
   const key=m.material.uuid+m.geometry.uuid
   if(!sets.has(key))sets.set(key,[])
   sets.get(key).push(m)
  }
  for(const list of sets.values()){
   if(list.length<2)continue
   const m=new T.InstancedMesh(list[0].geometry,list[0].material,list.length)
   list.forEach((part,i)=>{part.updateMatrix();m.setMatrixAt(i,part.matrix);parent.remove(part)})
   m.receiveShadow=true
   parent.add(m)
  }
 }
 const lift=observationLift({root:core,box,mesh,guardGlass,brass,graphite,walnut,officeStrips,batch,height})
 const finishes={walnut,brass,guardGlass,aluminum,officeStrips}
 const spiral=makeSpiral(finishes)
 const cap=makeLandingCap(finishes)
 core.add(cap)
 // Light wells run over the open bays, leaving the upper aisles clear.
 const roof=new T.Group()
 core.add(roof)
 const beam=(...p)=>box(...p,0,roof)
 beam(0,3.675,-15.34,50,.17,11.32,ceiling)
 beam(0,3.675,-2.19,50,.17,6.38,ceiling)
 for(const x of [-20,20])beam(x,3.675,-7.53,10,.17,4.3,ceiling)
 beam(0,4.46,-7.53,30.32,.13,4.54,roofLight)
 for(const side of [-1,1]){
  beam(0,4,-7.53+side*2.18,30.24,.84,.14,plaster)
  beam(0,3.68,-7.53+side*2.09,30.14,.045,.045,officeStrips)
  beam(15.06*side,4,-7.53,.15,.87,4.46,plaster)
 }
 for(let i=-12;i<=12;i++){
  beam(i*1.25,4.33,-7.53,.066,.145,4.35,aluminum)
  if(i%4===0)beam(i*1.25,3.77,-7.53,.184,.32,4.4,plaster)
 }
 batch(roof)
 // Low-cost geometry on adjacent floors. Use the same physical spans,
 // equipment positions and materials; no second simulation or invented staff.
 const shell=new T.Group()
 const trim=0x42484f
 const detail=(...p)=>box(...p,0,shell)
 for(const s of [-1,1]){
  detail(s*25,1.8,-10,.14,3.62,22,plaster)
  detail(s*24.93,1.85,-7.5,.04,2.12,4.7,graphite)
 }
 for(let x=-25;x<=25;x+=2.5)detail(x,1.79,-21,.08,3.63,.24,trim)
 for(const y of [.085,3.51])detail(0,y,-21,50,.17,.22,trim)
 detail(0,1.8,4.99,42,3.62,.14,plaster)
 for(let i=-20;i<=20;i+=10){
  for(const s of [-1,1])detail(i+s*3.5,3.55,-2.31,.045,.035,5.62,officeStrips)
  detail(i,3.14,-2.9,6.7,.068,.145,graphite)
  detail(i,3.09,-2.9,6.66,.016,.112,officeStrips)
  for(const d of [-1,1])detail(i+d*2.92,3.38,-2.9,.016,.48,.016,trim)
  detail(i,3.21,-13,6.62,.07,.14,trim)
  detail(i,3.17,-13,6.59,.016,.12,officeStrips)
  detail(i,1.7,4.8,8.3,2.94,.09,walnut)
  for(let j=-4;j<=4;j++)detail(i+.86*j,1.7,4.73,.038,2.94,.096,trim)
 }
 batch(shell)
 const desks=new T.Group()
 const desk=(...p)=>box(...p,0,desks)
 // One six-seat island, instanced at the same centres as the active pods.
 desk(0,.75,0,7.08,.076,2.33,oak)
 for(const x of [-3.41,3.41])desk(x,.38,0,.1,.74,2,trim)
 for(const x of [-2.36,0,2.36]){
  for(const s of [-1,1]){
   desk(x,1.03,s*.31,.055,.51,.08,trim)
   desk(x,1.19,s*.39,1.02,.46,.068,graphite)
   desk(x,1.19,s*.427,.988,.428,.01,0x222f36)
   desk(x,.796,s*.89,.447,.026,.152,trim)
   desk(x,.48,s*1.36,.52,.116,.51,trim)
   desk(x,.754,s*1.62,.475,.386,.076,graphite)
   desk(x,.943,s*1.62,.45,.018,.07,trim)
   for(const arm of [-1,1]){
    desk(x+arm*.257,.599,s*1.37,.035,.19,.042,aluminum)
    desk(x+arm*.257,.696,s*1.37,.072,.04,.255,graphite)
   }
   desk(x,.26,s*1.36,.092,.52,.1,aluminum)
  }
 }
 batch(desks)
 // Planter boxes sit outside the handrail: leaves trail below the
 // fascia without reducing the width of the accessible gallery.
 const greenery=new T.Group()
 for(const [x,z,side] of [[-3.6,-9.68,1],[2.65,-9.68,1],[10.1,-9.68,1],[-1.05,-5.38,-1],[2.62,-5.38,-1],[12.81,-5.38,-1]]){
  const centre=z+side*.163
  box(x,.12,centre,2.14,.245,.275,graphite,.018,greenery)
  box(x,.225,centre,2.15,.012,.286,brass,0,greenery)
  box(x,-.01,centre,1.99,.013,.164,officeStrips,0,greenery)
  for(let j=0;j<66;j++){
   const a=j*2.39996+x,hang=j%4===0
   const h=.13+.24*(.5+.5*Math.sin(3*a+x))
   const leaf=mesh(sprig,greens[j%greens.length],x+.985*Math.cos(3.12*a),.23,centre+side*(hang?.13:.075*Math.sin(a)),greenery)
   leaf.rotation.set(hang?2.38:1.12*Math.sin(5*a),a,.31*Math.cos(a),'YXZ')
   leaf.scale.set(.061+.022*Math.cos(a),h*(hang?1.48:1),h*.6)
  }
 }
 batch(greenery)
 const slots=new Map()
 const makeDeck=(n)=>{
  const root=new T.Group()
  root.name='project-deck'
  core.add(root)
  lift.floor(root)
  const finishes=[]
  let gallery
  if(n>68){
   const slab=new T.Group()
   root.add(slab)
   const band=(x,z,w,d)=>{
    box(x,-.113,z,w,.114,d,ceiling,0,slab)
    const wood=oakFloor.clone()
    finishes.push(wood)
    for(const key of ['map','normalMap']){
     wood[key]=oakFloor[key].clone()
     wood[key].repeat.set(w*.26,d*.26)
     wood[key].offset.set((x-w/2)*.26,(z-d/2)*.26)
    }
    box(x,-.028,z,w,.056,d,wood,0,slab)
   }
   band(0,-15.34,50,11.32)
   band(0,-2.19,50,6.38)
   for(const x of [-20,20])band(x,-7.53,10,4.30)
   const bridge=new T.Group()
   bridge.position.y=-height
   root.add(bridge)
   gallery=makeGallery({root:bridge,level:n,box,mesh,oak,walnut,brass,guardGlass,aluminum,plaster,officeStrips})
   bridge.add(spiral.clone())
   batch(bridge)
   root.add(greenery.clone())
  }
  const background=shell.clone()
  root.add(background)
  const islands=[]
  for(const x of [0,-10,10]){
   const group=desks.clone()
   group.position.set(x,0,-2.9)
   background.add(group)
   islands.push(group)
  }
  const placard=document.createElement('canvas')
  placard.width=1024;placard.height=120
  const texture=new T.CanvasTexture(placard)
  texture.colorSpace=T.SRGBColorSpace
  const sign=new T.MeshBasicMaterial({map:texture})
  for(const x of [-10.7,10.7]){
   box(x,2.86,-3.04,3.84,.465,.063,graphite,.012,root)
   for(const s of [-1,1])mesh(new T.PlaneGeometry(3.8,.444),sign,x,2.86,-3.04+s*.036,root).rotation.y=s<0?Math.PI:0
   for(const s of [-1,1])box(x+s*1.54,3.35,-3.04,.017,.54,.017,trim,0,root)
  }
  return {root,background,islands,placard,texture,finishes,gallery}
 }
 batch(ground)
 let active=68,top=69,lastRange,renderLow=68,renderHigh=69
 const enabled=(kind,n)=>kind==='lift'||(kind==='upper'?n>68:n===68)
 const dynamic=new Map(colliders.map(c=>[c.rect,c]))
 function grid(n,staff){
  // Rasterize rectangles, not the full scene: a trip can pass through an
  // unmounted project without swapping the live project or agent roster.
  const grid=new Uint8Array(staff.grid.length).fill(1)
  function block(x,z,w,d){
   if(!w||!d)return
   const a=Math.max(0,Math.floor((x-w)*4)+99),b=Math.min(197,Math.ceil((x+w)*4)+98)
   if(b<=a)return
   for(let j=Math.max(0,Math.floor((z-d)*4)+83);j<Math.min(134,Math.ceil((z+d)*4)+82);j++)grid.fill(0,197*j+a,197*j+b)
  }
  for(const r of limits){
   const c=dynamic.get(r)
   if(!c)block(...r)
   else if(enabled(c.kind,n))block(r[0],r[1],c.w,c.d)
  }
  block(0,-1.49,.74,.74)
  for(let k=0;k<134;k++){
   const margin=k>84?17:1
   grid.fill(0,k*197,k*197+margin);grid.fill(0,(k+1)*197-margin,(k+1)*197)
  }
  return grid
 }
 function change(num){
  active=num
  lift.position(num)
  core.position.y=-(num-68)*height
  for(const {rect,w,d,kind} of colliders){
   const use=enabled(kind,num)
   rect[2]=use?w:0;rect[3]=use?d:0
  }
 }
 change(68)
 // Recycle a rolling window of decks. The two unique levels with
 // stairs and slide stay resident when visiting higher project floors.
 const colors=[0xf2e6d5,0x996e54,0xfffafa].map(value=>new T.Color(value))
 // Beyond the detailed decks the slab openings, bridges, fascia and handrails
 // remain continuous. Batch the whole stack by finish, no per-project scene clones.
 const syncFarStairs=makeDistantStairs(core)
 const bottom=box(0,-.125,-7.53,50,.2,5,walnut,0,core)
 const distant=new T.Group()
 core.add(distant)
 function distantDecks(lo,hi){
  const range=[lo,hi,top].join('/')
  if(lastRange===range)return
  lastRange=range
  syncFarStairs(lo,hi,top)
  bottom.visible=lo>69
  const parts=[
   [0,-.097,-15.34,50,.19,11.32,ceiling],[0,-.097,-2.19,50,.19,6.38,ceiling],
   ...[-20,20].map(x=>[x,-.097,-7.53,10,.19,4.3,ceiling]),
   ...[-7.02,5.45].map(x=>[x,-.12,-7.53,1.96,.236,4.3,walnut])
  ]
  for(const z of [-9.68,-5.38]){
   parts.push([0,1.065,z,30,.07,.08,walnut],[0,-.193,z,30,.02,.08,officeStrips])
   for(let i=-14;i<=14;i+=2)parts.push([i,.54,z,.048,1.04,.044,graphite])
  }
  for(const mat of [ceiling,walnut,officeStrips,graphite]){
   const spans=parts.filter(a=>a[6]===mat),count=(Math.max(0,lo-69)+top-hi)*spans.length
   let inst=distant.children.find(o=>o.material===mat)
   if(!count){if(inst)inst.visible=false;continue}
   if(!inst||inst.instanceMatrix.count<count){
    if(inst){distant.remove(inst);inst.dispose()}
    inst=new T.InstancedMesh(cube,mat,Math.max(48,count*2))
    distant.add(inst)
   }
   inst.visible=true;inst.count=count
   let index=0
   const m=new T.Matrix4()
   for(let i=69;i<=top;i++)if(i<lo||i>hi){
    for(const [x,y,z,w,h,d] of spans)inst.setMatrixAt(index++,m.makeScale(w,h,d).setPosition(x,y+(i-68)*height,z))
   }
   inst.instanceMatrix.needsUpdate=true
   inst.computeBoundingSphere()
  }
 }
 const cube=new T.BoxGeometry()
 function sync(list,tasks,focus=active,quality=2){
  top=Math.max(active,69,...list.map(f=>f.num))
  const radius=quality===0?1:2
  const end=Math.min(focus+radius,top),begin=Math.max(68,focus-radius)
  renderLow=begin;renderHigh=end
  roof.position.y=cap.position.y=(top-68)*height
  ground.visible=begin<=69
  distantDecks(begin,end)
  for(const [n,item] of slots)item.root.visible=n<=end&&n>=begin
  for(let n=begin;n<=end;n++){
   if(!slots.has(n)){
    const spare=[...slots].find(([id,d])=>id>69&&(id<begin||id>end))
    if(spare){
     const [id,d]=spare
     slots.delete(id)
     d.root.visible=true;d.gallery.setLevel(n);slots.set(n,d)
    }else slots.set(n,makeDeck(n))
   }
   const item=slots.get(n)
   item.root.visible=true
   item.root.position.y=(n-68)*height
   item.background.visible=n!==active
   const f=list.find(f=>f.num===n)
   const here=n===68?tasks:tasks.filter(t=>f?.owner?t.id===f.owner:t.project.key===f?.key)
   const count=here.filter(t=>t.busy).length
   const tag=n+' F     /     '+(f?.name||'空中回廊')
   const stamp=tag+' / '+count+' / '+here.length
   if(stamp!==item.stamp){
    item.stamp=stamp
    const g=item.placard.getContext('2d')
    g.fillStyle='#292b2d';g.fillRect(0,0,1024,120)
    g.fillStyle='#f8f4e9';g.font='500 54px "Microsoft YaHei"';g.fillText(tag,36,80,628)
    g.textAlign='right';g.font='40px "Microsoft YaHei"';g.fillStyle='#e0c09d'
    g.fillText(count+' / '+here.length+'  工作中',980,76);g.textAlign='left'
    item.texture.needsUpdate=true
    item.islands.forEach((o,i)=>o.visible=i===0||here.length>i*6)
   }
   const tint=n===active?oakFloor.color:colors[(n-68)%3]
   for(const wood of item.finishes)wood.color.copy(tint)
  }
 }
 // Vertical portals: a ray into another floor must first cross the
 // central opening. Retain the current slab and the ceiling over the eye.
 const cut=new T.Box3(),frustum=new T.Frustum(),clip=new T.Matrix4()
 function visibleFrom(view){
  view.updateMatrixWorld()
  frustum.setFromProjectionMatrix(clip.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse))
  function opening(y){
   cut.min.set(-15.45,y-.32,-9.98)
   cut.max.set(15.45,y+.29,-5.08)
   return frustum.intersectsBox(cut)
  }
  const up=view.position.y>=height-.32||opening(height)
  const down=view.position.y<=.29||opening(0)
  ground.visible=renderLow<=69&&(active===68||down)
  distant.visible=up||down
  for(const [n,d] of slots){
   d.root.visible=n>=renderLow&&n<=renderHigh&&(n===active||n===active+1||(n<active?down:up))
   d.background.visible=n<active?down:n>active&&up
  }
  return {up,down}
 }
 return {change,sync,tube,stairs,lift,core,grid,visibleFrom,get top(){return top},get level(){return active}}
}
