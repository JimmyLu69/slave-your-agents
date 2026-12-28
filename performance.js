// Sample wall time, not the simulation delta (which is clamped for physics).
export function frameGovernor(){
 let last=0,elapsed=0,frames=0,slow=0,fast=0,hold=0
 function reset(now=0){
  last=now;elapsed=frames=slow=fast=0
 }
 function sample(now,level,paused){
  const dt=now-last
  if(paused||!last||dt<=0||dt>1000){reset(paused?0:now);return}
  last=now
  if(now<hold)return
  elapsed+=dt;frames++
  if(elapsed<2000)return
  const fps=frames*1000/elapsed
  slow=fps<34?slow+1:0
  fast=fps>55?fast+1:0
  elapsed=frames=0
  const next=slow>=2?Math.max(0,level-1):fast>=6?Math.min(2,level+1):level
  if(next!==level){hold=now+8000;reset(now)}
  return {fps:Math.round(fps),level:next}
 }
 return {reset,sample}
}

// Conservative occlusion. A single opaque panel must cover the projected
// bounds of the entire object. Never join spans across a door or glass wall.
export function hiddenByWall(walls,eye,p,r,height){
 if(eye.y>3.45||eye.y<.08||eye.x>11.4&&eye.z>6.7)return false
 for(const wall of walls){
  const {axis,across,plane,mid,half}=wall
  const offset=plane-eye[axis],delta=p[axis]-eye[axis]
  if(offset*delta<=0||Math.abs(delta)<=Math.abs(offset)+r)continue
  const a=offset/(delta-r),b=offset/(delta+r)
  const span=p[across]-eye[across],base=eye[across]-mid
  if(Math.max(Math.abs(base+a*span)+a*r,Math.abs(base+b*span)+b*r)>=half)continue
  if(eye.y+(height-eye.y)*Math.max(a,b)<3.5)return true
 }
 return false
}
