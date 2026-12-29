import * as T from './three.module.js'

const V=T.Vector3, M=T.Matrix4, clamp=T.MathUtils.clamp
const sign=d=>d.reverse?-1:1
const noop=()=>{}

// Keep the existing batched workstations. Only touched transforms are uploaded;
// a display is unbatched only while physically detached from its stand.
function place(o,y,x=0,z=0,hide=false){
 const p=o.position
 if(o.baseY==null)o.baseY=p.y
 if(o.batch){
  const m=o.batch
  if(hide)part.makeScale(0,0,0)
  else{
   part.copy(o.matrix)
   part.elements[12]=p.x+x;part.elements[13]=o.baseY+y;part.elements[14]=p.z+z
  }
  m.setMatrixAt(o.slot,part)
  m.instanceMatrix.needsUpdate=true;m.boundingSphere=m.boundingBox=null
 }else{
  p.y=o.baseY+y
  if(o.displayUnit)o.visible=!hide&&o.displayUnit.d.pod.active
 }
}
const part=new M()
function canvasTexture(w,h,draw){
 const c=document.createElement('canvas');c.width=w;c.height=h
 draw(c.getContext('2d'),w,h)
 const texture=new T.CanvasTexture(c)
 texture.colorSpace=T.SRGBColorSpace
 return texture
}

function fracturedLCD(){
 const map=canvasTexture(768,432,(g,w,h)=>{
  g.fillStyle='#10151cb3';g.fillRect(0,0,w,h)
  for(let j=0;j<42;j++){
   const x=Math.random()*w
   g.fillStyle=['#fd519e','#7dbafb','#fffbd5','#37eaca','#472664','#0f1421'][j%6]
   g.globalAlpha=.24+Math.random()*.7
   g.fillRect(x,0,j%4?1+Math.random()*2:Math.random()*26,h)
  }
  for(let j=0;j<14;j++){
   g.globalAlpha=.21+Math.random()*.48;g.fillStyle=j%3?'#05070c':'#6d88c9'
   g.fillRect(0,Math.random()*h,w,j%2?8:2)
  }
 })
 const material=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false})
 return material
}
function breakDisplay(screen,point,damage){
 if(damage.has(screen.displayUnit))return
 const record=screen.displayUnit
 const {width:w,height:h}=record
 // Compute the hit on the actual bent screen rather than projecting onto a flat box.
 const p=screen.worldToLocal(point.clone())
 const layer=new T.Mesh(screen.geometry,lcd??=fracturedLCD())
 layer.position.z=.0013;layer.raycast=noop;layer.renderOrder=2
 const ink=[],fissures=[]
 const pointAt=(x,y)=>[x,y,.002+(w>1?x*x*.25:0)]
 const cx=clamp(p.x,-w*.45,w*.45),cy=clamp(p.y,-h*.41,h*.41)
 for(let j=0;j<29;j++){
  let angle=(j+Math.random()*.65)*Math.PI*2/29
  let last=pointAt(cx,cy)
  for(let r=.005;r<w;r+=.012+Math.random()*.027){
   angle+=(Math.random()-.5)*.23
   const x=cx+r*Math.cos(angle),y=cy+r*Math.sin(angle)
   if(Math.abs(x)>w*.493||Math.abs(y)>h*.487)break
   const next=pointAt(x,y)
   fissures.push(...last,...next)
   if(r<.077&&Math.random()<.59){
    fissures.push(...last,...pointAt(cx+r*.83*Math.cos(angle+.23),cy+r*.83*Math.sin(angle+.23)))
   }
   last=next
   if(r>.077&&Math.random()<.044)break
  }
  const px=clamp(cx+.05*(Math.random()-.5),-w*.45,w*.45)
  const py=clamp(cy+.04*(Math.random()-.5),-h*.4,h*.4)
  ink.push(...pointAt(px-.014,py),...pointAt(px+.014,py-.014),...pointAt(px+.011,py+.025))
 }
 function shape(coords){return new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(coords,3))}
 const burn=new T.Mesh(shape(ink),black??=new T.MeshBasicMaterial({color:0x040508,side:T.DoubleSide}))
 const edges=new T.LineSegments(shape(fissures),shine??=new T.LineBasicMaterial({color:0xe2f3ff,transparent:true,opacity:.84}))
 edges.renderOrder=4;edges.raycast=burn.raycast=noop
 layer.add(burn,edges);screen.add(layer)
 damage.set(record,{age:0,clear(){
  layer.removeFromParent();edges.geometry.dispose();burn.geometry.dispose()
 }})
}
let lcd,black,shine

// Shared plume sprites use precomputed wisps, no per-frame canvas uploads.
function sootMap(){
 return canvasTexture(128,128,g=>{
  for(let i=0;i<58;i++){
   const angle=i*2.4,r=Math.sqrt(Math.random())*39,x=64+r*Math.cos(angle),y=64+r*Math.sin(angle)
   const a=g.createRadialGradient(x,y,0,x,y,20+Math.random()*6)
   a.addColorStop(0,'#ecedee71');a.addColorStop(1,'#e6e2e500')
   g.fillStyle=a;g.fillRect(0,0,128,128)
  }
 })
}
function pageMap(){
 return canvasTexture(168,224,g=>{
  g.fillStyle='#faf7f0';g.fillRect(0,0,168,224)
  g.fillStyle='#364850';g.fillRect(12,13,64,8)
  g.fillStyle='#9da5a8'
  for(let y=37;y<202;y+=10)g.fillRect(12,y,y%50===7?88:137,2)
  g.fillStyle='#a99165';g.fillRect(107,176,39,19)
 })
}

export function workstationProps({scene,desks,hardware,limits,seatBatches,shade,drink,cam,say,audio,nearTrace,staff,level}){
 const root=new T.Group()
 root.name='Workspace effects';scene.add(root)
 const changed=new Set(),broken=new Map(),smoke=new Map(),fallen=new Map(),placed=new Map(),puffs=[],pages=[]
 const dir=new V(),tmp=new V(),pivot=new M(),tilt=new M(),spin=new M()
 let soot,pageMat,carried,previousFloor=level()
 const paper=new T.PlaneGeometry(.18,.245,3,4)
 for(let k=0;k<paper.attributes.position.count;k++){
  const x=paper.attributes.position.getX(k)
  paper.attributes.position.setZ(k,.32*x*x)
 }
 const steel=new T.MeshStandardMaterial({color:0x78838a,metalness:.48,roughness:.4})
 const post=new T.BoxGeometry(.056,1,.113)
 for(const u of hardware.units){
  const d=u.d
  d.rise=d.raiseTo=0
  d.caseUnit=u
  u.panes=hardware.casePanes.filter(p=>p.caseDesk===d)
  for(const record of d.displays)record.screen.displayUnit=record
 }
 function busy(d){return !!(d.occupant||d.real&&drink.hasLead)}
 function mouse(d){
  const v=d.mouse.position,down=d.mouseButton.position.y-d.mouseButtonRest
  if(!d.mouseX&&!d.mouseZ&&!v.x&&!v.z&&!down&&!d.down)return
  if(d.mouseX===v.x&&d.mouseZ===v.z&&d.down===down&&d.mouseRise===d.rise)return
  d.mouseX=v.x;d.mouseZ=v.z;d.down=down;d.mouseRise=d.rise
  for(const o of d.mouseParts){
   if(o===d.mouseButton)o.baseY=d.mouseButtonRest
   place(o,d.rise+(o===d.mouseButton?down:0),v.x,v.z)
  }
 }
 function elevate(d,y){
  const delta=y-d.rise
  if(!delta)return
  d.rise=y;d.ledge.h=.788+y;d.limit[4]=1.45+y
  if(!d.posts){
   d.posts=[-1,1].map(k=>{
    const leg=new T.Mesh(post,steel)
    leg.position.set(d.x+k*1.067,.7,d.z);root.add(leg)
    return leg
   })
  }
  for(const leg of d.posts){
   leg.visible=y>0;leg.position.y=.708+y*.5;leg.scale.y=.096+y
  }
  for(const b of d.frameBatches)if(b.platform){
   b.getMatrixAt(d.frameIndex,part)
   part.elements[13]=y;b.setMatrixAt(d.frameIndex,part)
   b.instanceMatrix.needsUpdate=true;b.boundingSphere=b.boundingBox=null
  }
  for(const o of d.surfaceParts)place(o,y,0,0,!!o.displayUnit?.moved)
  const u=d.caseUnit
  u.transform.elements[13]+=delta;u.bounds.center.y+=delta
  for(const fan of u.fans)fan.elements[13]+=delta
  for(const panel of u.panes){
   panel.position.y+=delta;panel.updateMatrixWorld()
   panel.userData.panel.translate(tmp.set(0,delta,0))
  }
  for(const scar of d.damageMarks||[])if(scar.parent)scar.position.y+=delta
 }
 function extinguish(d){
  d.smoking=false;smoke.delete(d)
  for(const o of d.damageMarks||[]){
   o.removeFromParent()
   if(o.name==='PC / fracture')o.geometry.dispose()
  }
  d.damageMarks=[]
 }
 function repair(screen){
  broken.get(screen)?.clear()
  broken.delete(screen)
 }
 function mark(d,o){
  if(!o)return
  d.damageMarks=(d.damageMarks||[]).filter(m=>m.parent)
  d.damageMarks.push(o)
 }
 function ignite(d){
  if(smoke.has(d))return
  if(smoke.size>=4)extinguish(smoke.keys().next().value)
  d.smoking=true;smoke.set(d,{age:0,next:0})
  audio(2380,.24,.085,171)
 }
 function haze(dt,quality){
  const cap=[9,21,36][quality]
  for(const [d,s] of smoke){
   s.age+=dt
   if(!d.pod.active||s.age>=12){extinguish(d);continue}
   if(s.age<s.next||s.age>10)continue
   s.next=s.age+[.21,.14,.104][quality]
   let p=puffs.find(p=>!p.visible)
   if(!p&&puffs.length<cap){
    p=new T.Sprite(new T.SpriteMaterial({map:soot??=sootMap(),transparent:true,depthWrite:false}))
    root.add(p);p.raycast=noop;puffs.push(p)
   }
   if(!p)continue
   p.visible=true;p.age=0;p.seed=Math.random()*17;p.d=d
   p.material.color.setHex(Math.random()<.5?0x52555a:0x282932)
   p.material.rotation=p.seed
  }
  for(const p of puffs)if(p.visible){
   const age=p.age+=dt
   if(age>1.88||!p.d.smoking){p.visible=false;continue}
   const start=p.d.caseUnit.bounds.center
   p.position.set(start.x+Math.sin(2*age+p.seed)*(.035+.092*age)-.07*age,
    start.y+.212+age*.68,start.z+.085*Math.cos(p.seed+age*1.45))
   p.material.opacity=.69*(1-age/1.88)
   p.material.rotation+=dt*.32
   p.scale.setScalar(.105+.37*age)
  }
 }
 function scatter(d){
  const q=drink.quality
  if(d.paperDelay>0)return
  d.paperDelay=1.7
  const wall=limits.filter(([x,z,w,b,h])=>h>=1.62&&Math.abs(d.x-x)<w+3&&Math.abs(d.z-z)<b+3)
  for(let i=0;i<[3,5,8][q]&&pages.length<[10,23,36][q];i++){
   pageMat??=new T.MeshStandardMaterial({map:pageMap(),side:T.DoubleSide,roughness:.8})
   const o=new T.Mesh(paper,pageMat),s=sign(d)
   root.add(o);o.raycast=noop
   o.position.set(d.x+s*(-.43+.083*i),d.ledge.h+.2+.065*i,d.z+s*.35)
   o.rotation.set(-.68,Math.random(),i*.83,'YXZ')
   const v=new V((Math.random()-.5)*2.3,1+Math.random()*1.32,s*(.77+Math.random()*1.28))
   pages.push({o,v,d,wall,age:0,spin:i+1})
  }
 }
 function drift(dt){
  for(let i=pages.length-1;i>=0;i--){
   const p=pages[i],{o,v,d,spin}=p,age=p.age+=dt
   if(age>10){o.removeFromParent();pages.splice(i,1);continue}
   if(age>9)o.scale.setScalar(10-age)
   if(p.landed)continue
   const a=o.position,last=a.y
   v.y=Math.max(-.78,v.y-5.9*dt)
   a.addScaledVector(v,dt)
   a.x+=.27*Math.sin(age*6+spin)*dt
   v.x*=Math.exp(-.61*dt);v.z*=Math.exp(-.66*dt)
   for(const [x,z,w,b] of p.wall)if(Math.abs(x-a.x)<w-.08&&Math.abs(z-a.z)<b-.08){
    a.x-=v.x*dt;a.z-=v.z*dt;v.z*=-.27;v.x*=-.27
   }
   const floor=last>=d.ledge.h&&Math.abs(a.x-d.x)<1.12&&Math.abs(a.z-d.z)<.46?d.ledge.h:.005
   const lift=clamp((a.y-floor)*5,0,1)
   o.rotation.x=-Math.PI/2+lift*(.72*Math.sin(age*5.1+spin))
   o.rotation.z=lift*.65*Math.sin(spin+age*7.8)
   o.rotation.y+=dt*spin*.34*lift
   if(a.y<floor+.002){a.y=floor+.002;p.landed=true}
  }
 }
 function obstruction(d){
  const s=sign(d)
  const inWay=p=>Math.abs(p.x-d.x)<.68&&(p.z-d.z)*s>1.19&&(p.z-d.z)*s<2.76
  return inWay(cam.position)||staff.team.some(m=>inWay(m.at))||
   limits.some(r=>r!==d.chairLimit&&Math.abs(r[0]-d.x)<r[2]+.15&&Math.abs(r[1]-d.z-1.73*s)<r[3]+.61)
 }
 function tip(d){
  if(!d.chairLimit||busy(d)||fallen.has(d)||obstruction(d))return
  fallen.set(d,{age:0,angle:0,v:1.7,returning:false})
 }
 function chairs(dt){
  for(const [d,r] of fallen){
   const limit=d.chairLimit,s=sign(d)
   r.age+=dt
   if(r.age>14||obstruction(d))r.returning=true
   if(busy(d)){r.angle=0;r.returning=true}
   if(r.returning){
    r.angle=Math.max(0,r.angle-dt*3.1)
    if(!r.angle)fallen.delete(d)
   }else{
    r.v+=dt*(6+8*Math.sin(r.angle))
    r.angle+=r.v*dt
    if(r.angle>=Math.PI*.5){
     if(r.v>2)audio(630,.18,.061,120)
     r.v=r.v>1?-r.v*.19:0
     r.angle=Math.PI*.5
    }
   }
   const reach=Math.sin(r.angle)*.62
   limit[1]=d.z+s*(.8+reach)+d.chair.position.z
   limit[3]=.59+reach
  }
 }
 function seat(d,slot){
  const r=fallen.get(d)
  let transform=d.seatObject.matrixWorld
  if(r?.angle){
   const s=sign(d),z=d.z+s*1.19+d.chair.position.z
   pivot.makeTranslation(0,0,-z)
   tilt.makeTranslation(0,0,z)
   tilt.multiply(spin.makeRotationX(s*r.angle)).multiply(pivot).multiply(transform)
   transform=tilt
  }
  for(const b of seatBatches){
   b.setMatrixAt(slot,r&&b.material===shade?pivot.makeScale(0,0,0):transform)
   ;(b.seats??=[])[slot]=d
  }
 }
 function smash(record,point,screen=record.screen){
  if(broken.size>=16)repair(broken.keys().next().value)
  if(!broken.has(record)){
   breakDisplay(screen,point,broken)
   audio(3620,.24,.09,217)
  }
  scatter(record.d)
 }
 function strike(item,point){
  if(item.screen)smash(item,point)
  else tip(item)
 }
 function hit(h){
  const o=h.object
  if(o.displayUnit){smash(o.displayUnit,h.point,o.isReplica?o:o.displayUnit.screen);return true}
  const s=o.seats?.[h.instanceId]
  if(s){tip(s);return true}
  if(o.caseDesk){ignite(o.caseDesk);return false}
  if(o.name.startsWith('PC /')){
   const d=hardware.units.find(u=>u.bounds.containsPoint(h.point))?.d
   if(d){ignite(d);return true}
  }
  for(const d of desks)if(Math.abs(h.point.x-d.x)<1.16&&Math.abs(h.point.z-d.z)<.56&&h.point.y>d.ledge.h-.1){
   scatter(d);break
  }
  return false
 }
 function visible(q,p){
  tmp.subVectors(p,q)
  const range=tmp.length()
  return range<2.66&&!nearTrace(q,tmp.normalize(),Math.max(0,range-.24),1.6)
 }
 function shock(q){
  for(const d of desks){
   if(Math.abs(q.x-d.x)>3.5||Math.abs(q.z-d.z)>3.5)continue
   if(visible(q,new V(d.x,.8,d.z+sign(d)*.8)))tip(d)
   if(!d.pod.active)continue
   if(visible(q,d.caseUnit.bounds.center))ignite(d)
   for(const u of d.displays){
    if(u.moved||!visible(q,u.screen.position))continue
    smash(u,u.screen.position)
   }
   if(visible(q,new V(d.x,d.ledge.h,d.z)))scatter(d)
  }
 }
 function held(record){
  const {screen,d}=record
  if(!record.moved){
   repair(record)
   const group=new T.Group(),s=sign(d)
   for(const original of record.parts){
    const o=original.clone(false)
    o.position.copy(original.position).sub(screen.position).multiply(new V(s,1,s))
    o.position.y=(original.baseY??original.position.y)-(screen.baseY??screen.position.y)
    if(s<0)o.rotateOnWorldAxis(new V(0,1,0),Math.PI)
    if(original===screen){record.copy=o;o.displayUnit=record;o.isReplica=true}
    else o.raycast=noop
    group.add(o)
    place(original,d.rise,0,0,true)
   }
   group.name='Carried monitor'
   record.moved=group;placed.set(d,record);root.add(group)
  }
  if(record.target)placed.delete(record.target)
  record.target=null
  drink.monitorCarry=carried=record
 }
 function putBack(record){
  if(!record?.moved)return
  repair(record)
  record.moved.removeFromParent()
  if(carried===record)drink.monitorCarry=carried=null
  if(record.target)placed.delete(record.target)
  placed.delete(record.d)
  record.moved=record.copy=record.target=null
  for(const o of record.parts)place(o,record.d.rise)
 }
 function placeOn(d){
  const r=carried
  if(d===r.d)return putBack(r)
  if(d.pod.active||placed.has(d))return say('找一张共享长桌放下 · Esc 归位')
  r.target=d;placed.set(d,r)
  r.moved.position.set(d.x,1.163,d.z+sign(d)*.07)
  r.moved.scale.setScalar(1)
  r.moved.rotation.set(0,d.reverse?Math.PI:0,0)
  r.moved.visible=true
  drink.monitorCarry=carried=null
 }
 function lift(d){
  if(carried){
   if(!d)return say('朝向共享长桌按 X 放下 · Esc 归位')
   return placeOn(d)
  }
  if(!d)return say('面向一张无人使用的电脑桌')
  const r=placed.get(d)
  if(r?.target===d)return held(r)
  if(r)return say('显示器已移走 · 退格键归位')
  if(!d.pod.active||busy(d))return say('请选择空闲工位')
  cam.getWorldDirection(dir)
  let best=null,score=-1
  for(const m of d.displays)if(m.portable){
   const dot=tmp.subVectors(m.screen.position,cam.position).normalize().dot(dir)
   if(dot>score){score=dot;best=m}
  }
  if(best)held(best)
 }
 function carry(t,view){
  if(!carried)return
  const m=carried.moved
  // A compact bottom-of-view carry pose keeps the path clear. Lower
  // the monitor when facing a wall rather than clipping through it.
  if(drink.third){
   const s=sign(carried.d)
   const a=Math.atan2(s*Math.sin(carried.screen.rotation.y),s*Math.cos(carried.screen.rotation.y))
   const u=cam.rotation.y
   const y=1.249+.008*Math.sin(t*3.5)
   m.rotation.set(0,u-a,0,'YXZ');m.scale.setScalar(1)
   m.position.set(cam.position.x-.284*Math.sin(u),y,cam.position.z-.284*Math.cos(u))
   m.visible=!nearTrace(cam.position,tmp.subVectors(m.position,cam.position).normalize(),.45)
   return
  }
  m.position.set(.035,-.212,-.69).applyQuaternion(view.quaternion).add(view.position)
  m.quaternion.copy(view.quaternion);m.rotateX(-.16);m.rotateY(-.14)
  m.scale.setScalar(Math.min(.79,.69/carried.width))
  m.position.y+=.009*Math.sin(t*4.3)
  m.visible=!nearTrace(view.position,tmp.subVectors(m.position,view.position).normalize(),.75)
 }
 function reset(d,immediate=false){
  if(!d)return
  d.raiseTo=0
  if(immediate)elevate(d,0)
  putBack(placed.get(d))
  if(d.smoking||d.damageMarks?.length)extinguish(d)
  for(const u of d.displays)repair(u)
  if(fallen.has(d))fallen.get(d).returning=true
  for(const x of d.drawers)x.open=false
  for(const o of pages)if(o.d===d)o.age=11
 }
 function nearest(){
  cam.getWorldDirection(dir)
  let best=null,bestScore=3.15
  for(const d of desks){
   const dx=d.x-cam.position.x,dz=d.z-cam.position.z
   if(Math.abs(dx)>1.98||Math.abs(dz)>3.12||dz*sign(d)>-.44)continue
   const dist=Math.hypot(dx,dz),off=Math.abs(dx*dir.z-dz*dir.x)
   if(dx*dir.x+dz*dir.z<0||off>1.03)continue
   const score=dist+off*.65
   if(score<bestScore){best=d;bestScore=score}
  }
  return best
 }
 function key(code){
  if(code==='Escape'&&carried){putBack(carried);say('显示器已归位');return true}
  if(!['KeyX','BracketLeft','BracketRight','Backspace','KeyQ'].includes(code))return false
  const d=nearest()
  if(code==='KeyQ'){
   if(!d||!fallen.has(d))return false
   fallen.get(d).returning=true;say('扶正座椅');return true
  }
  if(code==='KeyX'){lift(d);return true}
  if(code==='Backspace'){
   if(carried)putBack(carried)
   else if(d){reset(d);say('工位已复原')}
   else say('朝向要复原的工位')
   return true
  }
  if(!d||!d.pod.active||busy(d)||carried){say('请空手面对无人使用的电脑桌');return true}
  d.raiseTo=clamp(d.raiseTo+(code==='BracketRight'?.1:-.1),0,.30)
  if(d.raiseTo<.001)d.raiseTo=0
  changed.add(d)
  say('桌面高度　'+Math.round((.788+d.raiseTo)*100)+' cm')
  audio(280,.19,.024)
  return true
 }
 function hint(){
  if(carried)return 'X 放到共享长桌　·　Esc 归位'
  const d=nearest()
  if(!d)return ''
  if(d.smoking||d.displays.some(u=>broken.has(u)))return '退格键　复原工位'
  if(fallen.has(d))return 'Q 扶正座椅'
  if(placed.has(d))return placed.get(d).target===d?'X 搬起显示器':'退格键　取回显示器'
  return d.pod.active&&!busy(d)?'X 搬显示器　[ ] 升降桌　Q 推椅子':''
 }
 function tick(t,dt,view,quality){
  if(level()!==previousFloor){
   for(const d of desks)reset(d,true)
   for(const [d,r] of fallen)r.angle=0
   previousFloor=level()
  }
  for(const [d,u] of placed){
   if(d===u.d&&(!d.pod.active||busy(d)||u.target?.pod.active||carried===u&&(drink.gear||drink.action||drink.air||drink.crouch||drink.stairs||drink.kind||drink.stationView||Math.abs(cam.position.x)>27)))putBack(u)
   else if(u.moved)for(const o of u.parts)if(!o.batch)o.visible=false
  }
  for(const d of changed){
   if(busy(d)||!d.pod.active){d.raiseTo=0;elevate(d,0)}
   const delta=d.raiseTo-d.rise
   elevate(d,d.rise+clamp(delta,-dt*.34,dt*.34))
   if(!d.rise&&!d.raiseTo)changed.delete(d)
  }
  for(const d of desks){
   if(d.paperDelay>0)d.paperDelay-=dt
   mouse(d)
  }
  for(const [r,v] of broken)if(!r.d.pod.active||(v.age+=dt)>32)repair(r)
  carry(t,view);chairs(dt);drift(dt)
  if(smoke.size||puffs.length)haze(dt,quality)
 }
 return {tick,key,hint,hit,shock,mark,seat,reset,strike,smoke,broken,pages,fallen,get carried(){return carried}}
}
