import * as T from '/three.module.js'

const {smootherstep:ease,clamp,lerp}=T.MathUtils
const V=T.Vector3,Q=T.Quaternion,pi=Math.PI
const top=new V(-4.70,4.38,-5.24),end=new V(1.65,.62,-6.45)
const radius=1.28,cx=top.x+radius,cz=-7.51
const approach=top.z-cz,orbit=2.5*pi*radius,elbow=(end.z-cz+radius)/2
const arc=elbow*pi/2,run=approach+orbit+2*arc+(end.x-cx-2*elbow)
const easeLength=2.1,flat=.60,drop=(top.y-end.y)/(run-flat-easeLength)
const axisY=new V(0,1,0),axisZ=new V(0,0,1)

// Distance around the helix is measured in plan. The entry, full turn and
// two reversing bends have matching tangents. Ease the grade at each end.
function course(d){
 const h=clamp(d,0,run-flat),rem=run-flat-h
 const slope=drop*Math.min(1,h/easeLength,rem/easeLength)
 const y=h<easeLength?top.y-drop*h*h/(2*easeLength):
  rem<easeLength?end.y+drop*rem*rem/(2*easeLength):top.y-drop*(h-easeLength/2)
 let x,z,a
 if(d<approach){x=top.x;z=top.z-d;a=0}
 else if(d<approach+orbit){
  a=(d-approach)/radius
  x=cx-radius*Math.cos(a);z=cz-radius*Math.sin(a)
 }else if(d<approach+orbit+arc){
  const u=(d-approach-orbit)/elbow
  a=pi*.5+u
  x=cx+elbow*Math.sin(u);z=cz-radius+elbow*(1-Math.cos(u))
 }else if(d<approach+orbit+2*arc){
  const u=(d-approach-orbit-arc)/elbow
  a=pi-u
  x=cx+elbow*(2-Math.cos(u));z=end.z-elbow*(1-Math.sin(u))
 }else{x=end.x+d-run;z=end.z;a=pi/2}
 const forward=new V(Math.sin(a),-slope,-Math.cos(a)).normalize()
 const right=new V(Math.cos(a),0,Math.sin(a))
 return {position:new V(x,y,z),forward,right,up:right.clone().cross(forward)}
}

// Each sector follows the same transport frame, including through inflections.
// This keeps joints, LEDs and the transparent roof continuous at the seams.
function sector(start,stop,r,a,b,segments){
 const n=Math.max(2,Math.ceil((stop-start)*11))
 const points=[],normals=[],uv=[],idx=[]
 for(let i=0;i<=n;i++){
  const d=lerp(start,stop,i/n),{position,up,right}=course(d)
  for(let j=0;j<=segments;j++){
   const t=lerp(a,b,j/segments)
   const normal=right.clone().multiplyScalar(Math.sin(t)).addScaledVector(up,-Math.cos(t))
   points.push(...position.clone().addScaledVector(normal,r).toArray())
   normals.push(...normal.toArray());uv.push(d,j/segments)
   if(i<n&&j<segments){
    const k=i*(segments+1)+j,l=k+segments+1
    idx.push(k,l,k+1,k+1,l,l+1)
   }
  }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(points,3))
 g.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 g.setIndex(idx)
 return g
}

function shell(root,mesh,inox,contacts){
 const bed=.92,patina=new T.MeshStandardMaterial({color:0x35434a,roughness:.32,metalness:.37,side:T.DoubleSide})
 const steel=new T.MeshStandardMaterial({color:0xd2d5d7,roughness:.32,metalness:.24,side:T.DoubleSide})
 const warm=new T.MeshBasicMaterial({color:0xffeac1,side:T.DoubleSide})
 const glass=new T.ShaderMaterial({
  transparent:true,side:T.DoubleSide,depthWrite:false,
  vertexShader:`
   varying vec3 vEye,vNormalShade;
   varying float angle;
   void main(){
    vec4 p=modelViewMatrix*vec4(position,1.);
    vEye=-p.xyz;
    vNormalShade=normalMatrix*normal;
    angle=uv.y;
    gl_Position=projectionMatrix*p;
   }`,
  fragmentShader:`
   varying vec3 vEye,vNormalShade;
   varying float angle;
   void main(){
    vec3 normal=normalize(vNormalShade);
    float glancing=pow(max(0.,1.-abs(dot(normalize(vEye),normal))),3.);
    float strip=abs(abs(angle-.5)-.175);
    float reflection=.115*exp(-strip*strip*1800.)+.23*exp(-strip*strip*86000.);
    vec3 tint=mix(vec3(.29,.47,.55),vec3(.92,.98,1.),min(1.,glancing+reflection*2.));
    gl_FragColor=vec4(tint,.085+.47*glancing+reflection);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 })
 const band=(m,r,a,b,n,start=0,stop=run)=>mesh(sector(start,stop,r,a,b,n),m,0,0,0,root)
 // Project the rider's contact onto the bed using arc length. No shadow
 // map, render target or additional draw is needed inside the clear canopy.
 const lining=steel.clone()
 lining.roughness=.46
 lining.onBeforeCompile=shader=>{
  shader.uniforms.seats={value:contacts}
  shader.vertexShader='varying vec2 slideUV;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n slideUV=uv;')
  shader.fragmentShader='uniform vec2 seats; varying vec2 slideUV;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   float across=abs(slideUV.y-.5);
   float axial=slideUV.x;
   float edge=smoothstep(.21,.49,across);
   float satin=.94-.37*edge+.11*exp(-pow(abs(across-.31)*21.,2.));
   float shadow=0.;
   for(int i=0;i<2;i++){
    float delta=axial-seats[i];
    float body=delta*delta*18.+across*across*28.;
    float heel=(delta-.78)*(delta-.78)*36.+(across-.112)*(across-.112)*92.;
    shadow=max(shadow,.72*exp(-body)+.39*exp(-heel));
   }
   diffuseColor.rgb*=satin*(1.-shadow);
  `)
 }
 // The outer arc is an observation window on the underside as well.
 // A transparent bed keeps the second pass visible below the first.
 const windowBed=lining.clone()
 windowBed.color.set(0x728389)
 windowBed.transparent=true;windowBed.opacity=.30;windowBed.depthWrite=false
 windowBed.onBeforeCompile=shader=>{
  lining.onBeforeCompile(shader)
  shader.fragmentShader=shader.fragmentShader.replace('diffuseColor.rgb*=satin*(1.-shadow);','diffuseColor.rgb*=satin*(1.-shadow); diffuseColor.a+=.57*shadow;')
 }
 const from=run*3/14,to=run*8/14
 band(windowBed,.561,-bed,bed,20,from,to)
 for(const [start,stop] of [[0,from],[to,run]]){
  band(lining,.561,-bed,bed,20,start,stop)
  band(patina,.584,-bed,bed,16,start,stop)
 }
 band(glass,.574,bed,pi*2-bed,38)
 for(const side of [1,-1]){
  const strip=(m,r,a,b)=>band(m,r,...(side===1?[a,b]:[-b,-a]),1)
  strip(steel,.581,bed-.093,bed+.043)
  strip(warm,.587,bed-.048,bed-.005)
  strip(warm,.556,bed-.052,bed-.016)
 }
 // The two cowls taper visually into the clear roof; keep the main turn
 // unobstructed so observers on either landing can see a rider go past.
 for(const [start,stop] of [[0,.36],[run-.31,run]])band(steel,.584,bed,pi*2-bed,34,start,stop)
 const seams=14,ring=new T.TorusGeometry(.579,.021,6,42)
 const collars=new T.InstancedMesh(ring,inox,seams+1)
 const clips=new T.InstancedMesh(new T.BoxGeometry(.067,.092,.089),patina,(seams+1)*2)
 for(let i=0;i<=seams;i++){
  const {position,forward,right,up}=course(i/seams*run)
  collars.setMatrixAt(i,new T.Matrix4().makeRotationFromQuaternion(new Q().setFromUnitVectors(axisZ,forward)).setPosition(position))
  for(let j=0;j<2;j++){
   const p=position.clone().addScaledVector(right,j?.47:-.47).addScaledVector(up,-.355)
   clips.setMatrixAt(2*i+j,new T.Matrix4().makeBasis(right.clone().negate(),up,forward).setPosition(p))
  }
 }
 root.add(collars,clips)
 const rim=new T.TorusGeometry(.579,.032,10,58)
 for(const d of [0,run]){
  const {position,forward}=course(d)
  mesh(rim,inox,...position.toArray(),root).quaternion.setFromUnitVectors(axisZ,forward)
 }
 // Central stainless spine with radial brackets below the chute.
 const mast=(r,y,h,m)=>mesh(new T.CylinderGeometry(r,r,h,24),m,cx,y,cz,root)
 mast(.081,1.79,3.58,inox)
 mast(.244,.04,.08,patina)
 mast(.159,3.57,.063,steel)
 const bars=new T.InstancedMesh(new T.CylinderGeometry(.048,.048,1,10),inox,6)
 for(let i=0;i<6;i++){
  const {position,up}=course(approach+radius*i*pi/2)
  const to=position.clone().addScaledVector(up,-.604)
  const from=new V(cx,to.y-.22,cz)
  const diff=to.clone().sub(from)
  bars.setMatrixAt(i,new T.Matrix4().compose(from.lerp(to,.5),new Q().setFromUnitVectors(axisY,diff.clone().normalize()),new V(1,diff.length(),1)))
 }
 root.add(bars)
}

function timing(){
 const steps=256,dist=run/steps,times=[0],enter=1.18,exit=1.05
 // Integrate energy along the sloped tube. Limit side force in the
 // small-radius bends and bleed speed before the landing.
 function speed(d){
  const {position,forward}=course(d)
  const v=Math.sqrt(1.75**2+2*5.7*(top.y-position.y))
  const bankLimit=4.18-.55*ease(d,approach+orbit-1,approach+orbit+1)
  return lerp(Math.min(v,bankLimit),1.73,ease(d,run-3,run))*Math.hypot(forward.x,forward.z)
 }
 for(let i=0;i<steps;i++)times.push(times[i]+dist/speed((i+.5)*dist))
 const duration=enter+times[steps]+exit
 function state(t){
  const secs=clamp(t,0,1)*duration
  if(secs<=enter){
   const u=secs/enter
   const d=-1.16*(1-u*u*(3-2*u))-speed(0)*enter*u*u*(1-u)
   return {d,sit:ease(u,.03,.76),lean:Math.sin(pi*u),bank:0}
  }
  if(secs>=duration-exit){
   const u=(secs-duration+exit)/exit
   const d=run+1.31*u*u*(3-2*u)+speed(run)*exit*u*(1-u)**2
   return {d,sit:1-ease(u,.24,.95),lean:Math.sin(pi*u),bank:0}
  }
  const s=secs-enter
  let i=1
  while(i<steps&&times[i]<s)i++
  const d=dist*(i-1+(s-times[i-1])/(times[i]-times[i-1]))
  const bank=-(ease(d,approach-.45,approach+.52)-ease(d,approach+orbit+arc-.45,approach+orbit+arc+.45))*.149+
   (ease(d,approach+orbit+arc-.45,approach+orbit+arc+.45)-ease(d,run-3.24,run-2.46))*.123
  return {d,sit:1,lean:0,bank}
 }
 function pose(t){
  const {d,sit,lean,bank}=state(t),frame=course(d)
  const sight=course(d+.63).position.sub(course(d-.26).position)
  const position=frame.position.addScaledVector(frame.up,.96*(1-sit))
  return {position,yaw:Math.atan2(-sight.x,-sight.z),
   pitch:Math.atan2(sight.y,Math.hypot(sight.x,sight.z))-.15*lean,
   roll:bank}
 }
 return {duration,state,pose}
}

const world=o=>o.getWorldPosition(new V())
function pointAt(joint,child,vector){
 if(!joint||!child)return
 const axis=world(child).sub(world(joint)).normalize()
 const adjust=new Q().setFromUnitVectors(axis,vector.normalize())
 const local=joint.parent.getWorldQuaternion(new Q()).invert()
 joint.quaternion.copy(local.multiply(adjust).multiply(joint.getWorldQuaternion(new Q())))
}

// Read the shared Mixamo/office skeleton from the existing actor. Take a
// snapshot once per trip. Restore it even when an ESC or a recall cuts short.
function capture(actor){
 const joints={},snapshot=[],rest=[]
 let skeleton
 actor.traverse(o=>{
  if(o.isSkinnedMesh&&!skeleton)skeleton=o.skeleton
  if(!o.isBone)return
  joints[o.name.replace('mixamorig','')]=o
  snapshot.push([o,o.position.clone(),o.quaternion.clone()])
 })
 const head=actor.getObjectByName('Executive portrait'),showHead=head?.visible
 const origin=actor.position.clone(),orientation=actor.quaternion.clone(),visible=actor.visible
 if(skeleton){
  const indices=new Map(skeleton.bones.map((b,i)=>[b,i]))
  for(const [bone,i] of indices){
   const bind=skeleton.boneInverses[i].clone().invert()
   const parent=indices.get(bone.parent)
   if(parent!==undefined)bind.premultiply(skeleton.boneInverses[parent])
   const p=new V(),q=new Q()
   bind.decompose(p,q,new V())
   rest.push([bone,p,q])
  }
 }
 function reset(states){
  for(const [o,p,q] of states){o.position.copy(p);o.quaternion.copy(q)}
 }
 function prepare(){
  reset(rest)
  actor.visible=true
  if(head)head.visible=true
 }
 function restore(){
  reset(snapshot)
  actor.position.copy(origin);actor.quaternion.copy(orientation);actor.visible=visible
  if(head)head.visible=showHead
  actor.updateMatrixWorld(true)
  actor.userData.seatDrape?.()
 }
 return {joints,prepare,restore}
}

function animation(state,contacts){
 const actors=new WeakMap()
 // The camera travels beside the clear shell rather than following the
 // rider through it. Keep the boom inside the open void under both bridges.
 const dolly=new T.CatmullRomCurve3([
  [-4.17,6.03,-2.13],[-3.68,6.14,-2.54],[-2.18,6.08,-4.92],
  [-.80,4.59,-6.56],[-.47,3.75,-6.58],[-.27,1.96,-8.14],
  [-.24,2.34,-8.76],[.30,2.18,-8.19],[1.97,1.72,-8.37],
  [3.61,1.53,-8.10],[3.12,1.46,-8.36]
 ].map(v=>new V(...v)))
 function rider(actor,t,baseY=0,camera=null){
  if(!actors.has(actor))actors.set(actor,{...capture(actor),slot:camera?'x':'y'})
  const rig=actors.get(actor),j=rig.joints
  rig.prepare()
  const {d,sit,lean,bank}=state(t)
  const {position,right,up,forward}=course(d)
  contacts[rig.slot]=d
  position.y+=baseY
  const frame=new T.Matrix4().makeBasis(right.negate(),up,forward)
  actor.quaternion.setFromRotationMatrix(frame)
  actor.rotateZ(bank*.78)
  const rotate=v=>v.applyQuaternion(actor.quaternion)
  actor.position.copy(position)
  actor.updateMatrixWorld(true)
  const sway=Math.sin(t*31)*.019*sit
  // Tuck into the bend; counter-rotate the neck to keep the gaze ahead.
  j.Spine.rotateX(.23*lean-.107*sit)
  j.Spine1.rotateX(.086*lean-.061*sit+sway)
  j.Spine2.rotateZ(-bank*.21)
  j.Neck.rotateX(.27*sit-.17*lean)
  j.Neck.rotateY(.96*bank)
  const hips=world(j.Hips)
  const estimatedFloor=Math.min(world(j.LeftFoot).y,world(j.RightFoot).y)
  const shoe=lerp(.156,.118,sit)
  const drop=hips.y-estimatedFloor+shoe
  // Follow the centre of the bed. Fold the legs as the hips lower, then
  // extend both heels down the tube, steering the feet before the torso.
  const steer=course(d+.73).forward.dot(right)
  const legPitch=1.99*sit
  const shinPitch=1.14*sit-.63*Math.sin(pi*sit)
  for(const [side,s] of [['Left',1],['Right',-1]]){
   const aim=(a,b,x,y,z)=>pointAt(j[side+a],j[side+b],rotate(new V(x,y,z)))
   aim('UpLeg','Leg',.066*s+.39*steer*sit,-Math.cos(legPitch),Math.sin(legPitch))
   aim('Leg','Foot',-.041*s+.78*steer*sit,-Math.cos(shinPitch),Math.sin(shinPitch))
   aim('Foot','ToeBase',.48*steer*sit,-.46+1.15*sit,1)
   // Hands remain outside the knees. Keep the wrist neutral in the turn.
   aim('Arm','ForeArm',s*(.195-.06*sit),-1,.11+.42*lean+.23*sit+s*sway)
   aim('ForeArm','Hand',s*(.03-.21*sit),-.95+1.17*sit,.16+.93*sit-.06*s*sway)
   aim('Hand','HandMiddle1',-.14*s,-1+.83*sit,.18+.89*sit)
  }
  const ankleOffset=Math.min(world(j.LeftFoot).y,world(j.RightFoot).y)-hips.y
  const limit=Math.max(-.62+drop,-.62-ankleOffset+shoe)
  let seat=-.362+.007*Math.sin(pi*t*7)*sit+.091*Math.abs(bank)
  if(d<0||d>run){
   seat=Math.max(-.62-ankleOffset+shoe,lerp(limit,seat,sit))
  }
  const delta=position.clone().addScaledVector(up,seat).sub(hips)
  actor.position.add(delta)
  actor.updateMatrixWorld(true)
  actor.userData.seatDrape?.(.86*sit)
  if(camera){
   camera.position.copy(dolly.getPoint(clamp(t,0,1)))
   camera.position.y+=baseY
   const look=position.clone().addScaledVector(up,.31-.29*sit)
   look.addScaledVector(forward,.12*sit)
   camera.lookAt(look)
   camera.rotateZ(bank*.11)
  }
 }
 function restore(actor){
  const rig=actors.get(actor)
  if(!rig)return
  contacts[rig.slot]=-100
  rig.restore();actors.delete(actor)
 }
 return {rider,restore}
}

export function makeTube({root,box,mesh,inox}){
 const contacts=new T.Vector2(-100,-100)
 shell(root,mesh,inox,contacts)
 // Steel cheeks, flush safety mats and a light at the drop and runout.
 const graphite=0x34383b
 box(-4.70,3.773,-4.88,1.41,.026,.94,graphite,.01,root)
 box(2.5,.008,-6.45,1.98,.016,1.35,graphite,.007,root)
 for(const side of [-1,1]){
  box(-4.70+side*.684,4.19,-5.28,.084,.86,.21,inox,.025,root)
  box(-4.70+side*.635,3.79,-4.83,.024,.008,.75,'#fff2da',0,root)
  box(2.51,.017,-6.45+side*.615,1.79,.004,.018,0xbca483,0,root)
 }
 const saddle=new T.Shape()
 saddle.moveTo(-.46,0);saddle.lineTo(.46,0)
 saddle.absarc(0,.62,.578,-.64,-pi+.64,true)
 saddle.closePath()
 const bracket=new T.ExtrudeGeometry(saddle,{depth:.16,bevelEnabled:false,curveSegments:16})
 for(const x of [1.10,1.45])mesh(bracket,graphite,x,0,-6.45,root).rotation.y=pi/2
 const {duration,state,pose}=timing()
 const bed=t=>course(state(t).d).position
 return {duration,pose,bed,...animation(state,contacts)}
}
