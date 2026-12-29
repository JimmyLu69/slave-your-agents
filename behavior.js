import * as T from './three.module.js'

const V=T.Vector3,Q=T.Quaternion,up=new V(0,1,0)
const pos=o=>o.getWorldPosition(new V())
const {smoothstep:smooth,clamp}=T.MathUtils
const windowAt=(n,a,b,r)=>smooth(n,a,a+r)*(1-smooth(n,b-r,b))
const collaborative=new Set(['work','code','reply'])
const productive=new Set(['code','reply','work','terminal','image','review','read','test'])

// A handset is a prop, never a call to the OS. Share the shell, glass and
// camera geometry between people; no per-frame tessellation or texture work.
let handset,pageShape
function phone(){
 if(handset)return handset.clone()
 const body=new T.Group()
 const caseMat=new T.MeshStandardMaterial({color:0x26353e,roughness:.49,metalness:.5})
 const mill=new T.MeshStandardMaterial({color:0x586575,roughness:.36,metalness:.72})
 const lens=new T.MeshStandardMaterial({color:0x111521,roughness:.2})
 function shell(w,h,r,z,depth,material){
  const s=new T.Shape()
  const x=w*.5,y=h*.5
  s.moveTo(-x+r,-y);s.lineTo(x-r,-y);s.quadraticCurveTo(x,-y,x,-y+r)
  s.lineTo(x,y-r);s.quadraticCurveTo(x,y,x-r,y)
  s.lineTo(-x+r,y);s.quadraticCurveTo(-x,y,-x,y-r)
  s.lineTo(-x,-y+r);s.quadraticCurveTo(-x,-y,-x+r,-y)
  const o=new T.Mesh(new T.ExtrudeGeometry(s,{depth,curveSegments:4,bevelThickness:.0005,bevelSize:.0005,bevelSegments:1}),material)
  o.position.z=z;body.add(o);return o
 }
 shell(.072,.147,.011,-.0045,.009,mill)
 shell(.070,.145,.01,.0045,.0006,caseMat)
 shell(.068,.141,.01,-.005,.0005,lens)
 shell(.032,.036,.008,.005,.002,mill).position.set(-.016,.05,.005)
 for(const [x,y] of [[-.023,.058],[-.01,.05],[-.023,.043]]){
  for(const [r,z,mat] of [[.0065,.008,mill],[.0054,.009,lens]]){
   const disc=new T.Mesh(new T.CylinderGeometry(r,r,.0016,18),mat)
   disc.rotation.x=Math.PI/2;disc.position.set(x,y,z);body.add(disc)
  }
 }
 handset=body
 return body.clone()
}
function paper(){
 if(!pageShape){
  pageShape=new T.PlaneGeometry(.208,.268,14,4)
  const a=pageShape.attributes.position
  for(let i=0;i<a.count;i++)a.setZ(i,.009*(a.getX(i)/.104)**2+.003*a.getY(i)/.134)
  pageShape.computeVertexNormals()
 }
 const canvas=document.createElement('canvas')
 canvas.width=256;canvas.height=330
 const map=new T.CanvasTexture(canvas)
 map.colorSpace=T.SRGBColorSpace
 const result=new T.Mesh(pageShape,new T.MeshLambertMaterial({map,side:T.DoubleSide}))
 let stamp
 result.print=(d,title)=>{
  const next=[d.project,d.provider,title].join('/')
  if(next===stamp)return
  stamp=next
  const c=canvas.getContext('2d')
  c.fillStyle='#f5f2ea';c.fillRect(0,0,256,330)
  c.fillStyle='#1a5554';c.fillRect(16,15,224,4)
  c.font='bold 21px Manrope, Microsoft YaHei';c.fillText(d.project||'',16,46,223)
  c.font='14px Manrope, Microsoft YaHei';c.fillText(d.provider||'',16,68,222)
  c.fillStyle='#1d252b';c.font='600 14px Manrope, Microsoft YaHei';c.fillText(title,16,95,222)
  c.fillStyle='#a7afac'
  for(let i=0;i<9;i++)c.fillRect(16,112+i*8,i===4||i===8?144:223-i%4*6,2)
  for(let i=0;i<2;i++){
   c.fillStyle=i?'#dbd4ca':'#dee5e1';c.fillRect(16+i*115,199,108,76)
   c.fillStyle=i?'#966946':'#477877'
   for(let j=0;j<6;j++){
    const h=15+Math.sin(i+j)*9+(6*i+j)*2.4
    c.fillRect(25+i*115+15*j,264-h,10,h)
   }
  }
  c.fillStyle='#a7afac'
  for(let i=0;i<4;i++)c.fillRect(16,289+i*7,i===3?160:220,2)
  map.needsUpdate=true
 }
 return result
}

export function workHabits({drink,aim,reachArm,fingers}){
 const props=new WeakMap()
 let clock=0,home=false
 function begin(t,working){clock=t;home=working}
 function clear(actor,d){
  const set=props.get(actor)
  if(set?.document)set.document.visible=false
  if(set?.phone)set.phone.visible=false
  if(set?.thumbs?.size){
   for(const [bone,rotation] of set.thumbs)bone.quaternion.copy(rotation)
   set.thumbs.clear()
  }
  if(d?.mouse&&d.mouseOwner===actor){
   d.mouse.position.x=d.mouse.position.z=0
   if(d.mouseButton)d.mouseButton.position.y=d.mouseButtonRest
   d.mouseOwner=null
  }
 }
 function release(actor,d){
  clear(actor,d)
  const p=actor.userData.deskPose
  if(p){p.habit='';p.blend=0;p.speaks=false;p.peerEye=null}
 }
 // Pair only real, occupied seats next to each other on the same side.
 // Sharing the wall clock keeps the exchange in sync across animation LOD.
 function colleague(d){
  if(!d.projectKey)return
  const now=clock+d.pod.id*8.73+(d.reverse?19:0)
  const age=now%67
  if(age<18||age>=26)return
  const row=d.pod.seats.filter(o=>{
   if(o.reverse!==d.reverse||o.projectKey!==d.projectKey)return false
   if(o.real)return home&&collaborative.has(drink.workPhase)&&!drink.conferenceSeat
   const m=o.occupant
   return m?.live&&m.d===o&&m.phase==='work'&&m.onDuty&&!m.meeting&&!m.talking&&
    !m.actor.userData.physics&&!m.actor.userData.peer&&collaborative.has(m.behavior)&&!drink.traffic?.away(m.live)
  })
  const first=row.length>2?Math.floor(now/67)%2:0
  const i=row.indexOf(d)
  if(i<first||i>first+1)return
  const other=row[i===first?first+1:first]
  if(!other||Math.abs(other.x-d.x)>2.5)return
  return {age:age-18,first:i===first,other}
 }
 function pose(actor,j,d,p,t,dt){
  clear(actor,d)
  const {stage}=p
  if(!productive.has(stage)||p.glance>.15||actor.userData.physics||actor.userData.peer){
   release(actor,d);return
  }
  const cycle=p.elapsed%63
  const peer=colleague(d)
  let kind='',goal=0
  if(peer){
   kind='discuss';goal=windowAt(peer.age,0,8,.8)
   p.stretch=p.rub=0
   const x=peer.other.x
   p.side=Math.sign(x-d.x)*(d.reverse?1:-1)
   p.peerEye={position:new V(x,1.306,actor.position.z)}
   p.beat=peer.first?windowAt(peer.age,.5,3.85,.59):windowAt(peer.age,3.73,7.4,.54)
  }else if(p.rub<.01&&p.stretch<.01){
   if(stage==='read'||cycle>14&&cycle<21&&stage==='work'){
    kind='document';goal=stage==='read'?1:windowAt(cycle,14,21,1)
   }else if(['review','image','test'].includes(stage)||cycle>6&&cycle<12||cycle>31&&cycle<37){
    kind='mouse';goal=['test','review','image'].includes(stage)?1:windowAt(cycle,cycle<20?6:31,cycle<20?12:37,.66)
   }else if(cycle>45&&cycle<53&&stage!=='terminal'){
    kind='phone';goal=windowAt(cycle,45,53,1.02)
   }
  }
  // Set down the last object before reaching for another one.
  const last=p.habit||''
  p.blend=T.MathUtils.damp(p.blend||0,last===kind||!last?goal:0,10,dt)
  if(!last||p.blend<.012)p.habit=kind
  const a=p.blend
  p.speaks=false
  if(p.habit!=='discuss')p.peerEye=null
  if(!p.habit||a<.006)return
  p.drive*=1-smooth(a,0,.13)
  if(p.habit==='discuss'){
   const direction=p.side*a
   p.speaks=a>.55&&p.beat>.3
   j.Spine1.rotateY(direction*.502)
   j.Neck.rotateY(direction*.915)
   j.Neck.rotateX(a*(-.106+.074*Math.sin(t*4.9)*(1-p.beat)))
   j.Spine1.rotateX(-.086*a)
   return
  }
  if(p.habit==='mouse'){
   const side=d.reverse?-1:1
   const move=smooth(a,.72,.99)
   p.click=windowAt((t+.41)%1.54,0,.232,.084)*move
   p.dx=(.026*Math.sin(2.45*t)+.008*Math.sin(5*t))*move
   p.dz=(.017*Math.cos(3.13*t)+.012*Math.cos(t*4.4))*move
   j.Neck.rotateY(-.111*a+.091*Math.cos(t*2.1)*a)
   if(d.mouse){
    d.mouseOwner=actor;d.mouse.position.x=side*p.dx;d.mouse.position.z=side*p.dz
    if(d.mouseButton)d.mouseButton.position.y=d.mouseButtonRest-p.click*.002
   }
   return
  }
  const reading=p.habit==='document'
  if(reading){
   j.Spine1.rotateX(-.06*a)
   j.Neck.rotateX(a*(.34+.039*Math.sin(1.33*t)))
   j.Neck.rotateY(.04*a*Math.sin(t*3))
  }else{
   p.speaks=a>.88&&Math.sin(t*2.3)>.13
   j.Neck.rotateZ(-.098*a)
   j.Neck.rotateX(a*(.012+.039*Math.sin(3.7*t)))
  }
  let set=props.get(actor)
  if(!set){set={};props.set(actor,set)}
  if(!set[p.habit]){
   const obj=reading?paper():phone()
   obj.name='desk-'+p.habit
   obj.scale.set(1,1,1).divide(actor.scale)
   actor.add(obj);set[p.habit]=obj
  }
  const prop=set[p.habit]
  p.item=prop
  prop.visible=a>.08
  const lift=smooth(a,.08,1)
  const turn=new Q().setFromAxisAngle(up,actor.rotation.y)
  if(reading){
   prop.print(d,String(d.real?drink.leadTitle||'':d.occupant?.liveTitle||'').slice(0,24))
   prop.position.set(.017,.902-actor.position.y+.191*lift+.006*Math.sin(t*2.1),.371-.048*lift)
   prop.position.divide(actor.scale)
   prop.rotation.set(1.46-1.079*lift,Math.PI,.024*Math.sin(t*1.55))
  }else{
   const cheek=actor.userData.portrait
   const ear=cheek.localToWorld(new V(-.115,.048,.014))
   const point=new V(-.295,.867-actor.position.y,.283).applyQuaternion(turn).add(actor.position)
   point.lerp(ear,lift).add(new V(-.145,.075,.136).applyQuaternion(turn).multiplyScalar(Math.sin(lift*Math.PI)))
   prop.position.copy(actor.worldToLocal(point))
   prop.rotation.set(-.205,-Math.PI/2,1.5*(1-lift)-.089*lift,'YXZ')
  }
 }
 // Keep wrists in reach of their shoulder and turn the palm about its
 // long axis. Reuse the same two-bone solver as typing and drinking.
 function hand(actor,j,bone,s,p,local,t){
  const a=p.blend
  if(!p.habit||a<.006)return
  const side=s===1?'Left':'Right'
  const wrist=bone('Hand'),old=pos(wrist)
  const axis=pos(bone('HandMiddle1')).sub(old).normalize()
  let goal,along,across,amount,weight=a
  const held=p.habit==='phone'||p.habit==='document'
  const frame=held?p.item.getWorldQuaternion(new Q()):null
  const inFrame=v=>held?v.applyQuaternion(frame):local(v)
  if(p.habit==='document'){
   goal=pos(p.item).add(inFrame(new V(-s*.159,-.088,.036)))
   along=new V(s*.49,.555,-.713)
   across=new V(-s*.25,.766,.554)
   amount=.13
  }else if(p.habit==='phone'){
   if(s===1)return
   goal=pos(p.item).add(inFrame(new V(.011,-.099,.049)))
   along=new V(-.146,1,-.287)
   across=new V(-1,.013,.02)
   amount=.15
  }else if(p.habit==='mouse'){
   if(s===1)return
   goal=local(new V(-.33-p.dx,.874-actor.position.y,.38-p.dz)).add(actor.position)
   along=new V(-.143,.053,1);across=new V(1,0,0);amount=.108
  }else{
   if(s!==p.side)return
   const beat=p.beat
   weight*=.087+.913*beat
   goal=local(new V(s*(.318+.096*beat),1.015-actor.position.y+beat*(.113+.063*Math.sin(t*5.07)),.286+.057*Math.sin(t*2.3))).add(actor.position)
   along=new V(s*.65,.17+.41*beat,.78)
   across=new V(s,.2,-1)
   amount=.142-.073*beat
  }
  const swing=Math.sin(Math.PI*weight)
  goal.lerp(old,1-weight).add(local(new V(.038*s*swing,.072*swing,0)))
  const pole=local(new V(s*.695,-1,-.407))
  reachArm(bone,goal,pole)
  const dir=axis.lerp(inFrame(along.normalize()),weight).normalize()
  aim(wrist,bone('HandMiddle1'),dir.clone())
  const row=pos(bone('HandIndex1')).sub(pos(bone('HandPinky1'))).projectOnPlane(dir).normalize()
  const desired=inFrame(across).projectOnPlane(dir).normalize()
  const roll=Math.atan2(dir.dot(row.clone().cross(desired)),row.dot(desired))
  wrist.rotateOnAxis(dir.applyQuaternion(wrist.getWorldQuaternion(new Q()).invert()),roll*weight)
  fingers(j,side,.12+(amount-.12)*weight,t)
  if(held){
   // Keep the pads on the correct face of the page / back of the handset.
   // Aim each phalanx toward a tangent to the contact surface. Keep
   // lengths fixed, including for hands with different knuckle spacing.
   const sheet=p.habit==='document',item=p.item,contact=smooth(weight,.22,.85)
   const thumbs=props.get(actor).thumbs??=new Map()
   for(const [i,n] of ['Index','Middle','Ring','Pinky','Thumb'].entries()){
    const thumb=i===4
    for(let k=1;k<=3;k++){
     const from=bone('Hand'+n+k),to=bone('Hand'+n+(k+1))
     if(!from||!to)continue
     if(thumb)thumbs.set(from,from.quaternion.clone())
     const old=pos(to).sub(pos(from)),span=old.length(),start=item.worldToLocal(pos(from))
     const target=sheet?(thumb?.019:-.012):thumb?.006:.0155
     const z=clamp((target-start.z)/span,-.57,.57)
     const dx=sheet?(thumb?.715:.84+.16*i):thumb?-.896:-.036-.018*i
     const dy=sheet?(thumb?.82:.532-.108*i):1
     const dir=new V(sheet?s*dx:dx,dy,0).setLength(Math.sqrt(1-z*z))
     dir.z=z
     aim(from,to,old.normalize().lerp(inFrame(dir),contact))
    }
   }
  }
  if(p.habit==='mouse'){
   for(const [i,n] of ['Index','Middle','Ring','Pinky'].entries()){
    const click=i===0?p.click:0
    for(let k=1;k<=3;k++){
     const from=bone('Hand'+n+k),to=bone('Hand'+n+(k+1))
     const curl=[0,.138,.434,.743][k]+i*.026+click*.051
     const dst=local(new V(-.122+.024*i,-Math.sin(curl),Math.cos(curl))).normalize()
     aim(from,to,pos(to).sub(pos(from)).normalize().lerp(dst,weight))
    }
   }
   const tip=pos(bone('HandIndex4'))
   const target=local(new V(-.328-p.dx,.852-.002*p.click-actor.position.y,.533-p.dz)).add(actor.position)
   const adjust=target.sub(tip).clampLength(0,.024).multiplyScalar(smooth(weight,.75,.995))
   const q=wrist.getWorldQuaternion(new Q())
   reachArm(bone,pos(wrist).add(adjust),local(new V(-.695,-1,-.407)))
   wrist.quaternion.copy(wrist.parent.getWorldQuaternion(new Q()).invert().multiply(q))
  }
 }
 return {begin,release,pose,hand}
}
