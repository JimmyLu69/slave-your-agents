// Motion constraints in metres. Navigation rectangles include 24 cm of
// player clearance. Contacts below use the physical edge instead.
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
export function rollChair(d,r,dt,eye,obstacles){
 const s=d.reverse?-1:1
 const current=s*r.seat.position.z
 r.v*=Math.exp(-dt*3.7)
 if(r.age>2)r.v-=dt*5.1*current
 let target=clamp(current+r.v*dt,0,.44)
 const z=d.z+s*.8
 function block(x,pz,w,b){
  if(Math.abs(x-d.x)>w+.35)return
  const dz=(pz-z)*s
  const edge=dz-Math.sign(dz)*(b+.345)
  if(dz>=current&&target>current&&target>=edge||dz<current&&target<current&&target<=edge){
   target=clamp(edge,Math.min(current,target),Math.max(current,target))
   r.v*=-.18
  }
 }
 for(const limit of obstacles){
  if(limit===d.chairLimit||limit===d.limit||limit[4]<.04)continue
  block(limit[0],limit[1],Math.max(0,limit[2]-.24),Math.max(0,limit[3]-.24))
 }
 if(eye.y<2.46)block(eye.x,eye.z,.235,.235)
 r.seat.position.z=s*target
 return target
}
// Resolve side contacts along the least-penetrating axis. A short substep
// prevents a fast chip from stepping through a glass edge or a desk top.
export function debrisContact(p,v,oldY,near,r,dt){
 for(const [x,z,w,d,h] of near.walls){
  if(p.y>h+r)continue
  const dx=p.x-x,dz=p.z-z,sx=w-.24+r-Math.abs(dx),sz=d-.24+r-Math.abs(dz)
  if(sx<=0||sz<=0)continue
  if(oldY>=h+r-.0001&&v.y<=0){
   p.y=h+r;v.y=Math.abs(v.y)>.47?-v.y*.24:0
   v.x*=.84;v.z*=.84
  }else if(sx<sz){
   const side=Math.sign(dx)||-Math.sign(v.x)||1
   p.x+=side*sx
   if(v.x*side<0)v.x*=-.36
  }else{
   const side=Math.sign(dz)||-Math.sign(v.z)||1
   p.z+=side*sz
   if(v.z*side<0)v.z*=-.36
  }
 }
 let floor=0
 for(const d of near.tops){
  const top=d.ledge?.h??.788
  if(oldY>=top-.001+r&&Math.abs(d.x-p.x)<1.17&&Math.abs(d.z-p.z)<.55)floor=Math.max(floor,top)
 }
 if(p.y<=floor+r&&v.y<=0){
  p.y=floor+r
  v.y=v.y<-.41?-v.y*(floor?.28:.34):0
  const friction=Math.exp(-dt*(floor?10:8))
  v.x*=friction;v.z*=friction
  if(v.y===0&&v.x*v.x+v.z*v.z<.000144)v.x=v.z=0
  return true
 }
 return false
}
// Blend a new hit into an existing compliant pose instead of resetting all
// joints in one frame. Keep the hips controlled by the seat / walking rig.
export function impactPose(actor,point,ray,force){
 const inv=actor.quaternion.clone().invert()
 const dir=ray.clone().normalize()
 const local=dir.clone().applyQuaternion(inv)
 const arm=point.clone().sub(actor.position).applyQuaternion(inv)
 const leverage=clamp(arm.x/.29,-1,1)
 const twist=clamp((arm.z*local.x-arm.x*local.z)*10,-3.5,3.5)*force
 const r=actor.userData.physics
 if(!r?.links)return {age:0,dir,force,twist,leverage}
 for(const [i,link] of r.links.entries()){
  const response=force*(i===1?.5:i===0?.8:i===2?1+.45*leverage:i===3?1-.45*leverage:.58)
  link.v.x=clamp(link.v.x+local.z*3*response,-8,8)
  link.v.y=clamp(link.v.y+twist*(i===1?-.24:.67),-6,6)
  link.v.z=clamp(link.v.z-local.x*3.5*response,-8,8)
 }
 return {...r,home:0,age:Math.min(.32,r.age),dir,force,twist,leverage}
}
