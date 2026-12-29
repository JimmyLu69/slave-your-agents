import assert from 'node:assert/strict'
import {Vector3,Quaternion} from 'three'
import {rollChair,debrisContact,impactPose} from './dynamics.js'

for(const s of [-1,1]){
 const d={x:4,z:2,reverse:s<0}
 for(const player of [false,true]){
  const seat={position:new Vector3()},r={v:5,age:0,seat}
  const eye=new Vector3(player?4:2,1.6,2+s*1.61)
  const wall=[4,2+s*1.61,.47,.475,1]
  const free=rollChair(d,r,.03,eye,player?[]:[wall])
  assert(free>0&&free<.23)
  const blocked=rollChair(d,r,.04,eye,player?[]:[wall])
  assert(Math.abs(blocked-.23)<.0001&&r.v<0&&s*seat.position.z===blocked)
 }
}
const normal={walls:[[1,0,.34,2,2]],tops:[]}
const piece=new Vector3(.89,.7,.03),speed=new Vector3(3,-1,0)
debrisContact(piece,speed,.71,normal,.02,1/120)
assert(piece.x<=.881&&speed.x<0)
for(const floor of [0,.788,1.18]){
 const near={walls:[],tops:floor?[{x:0,z:0,ledge:{h:floor}}]:[]}
 const p=new Vector3(0,1.52,0),v=new Vector3(.5,-1,0),dt=1/120
 let bounced=false
 for(let i=0;i<320;i++){
  const old=p.y
  v.y-=9.81*dt
  p.addScaledVector(v,dt)
  if(debrisContact(p,v,old,near,.014,dt)&&v.y>0)bounced=true
  assert(p.y>=floor+.014-.00001)
 }
 assert(bounced&&v.length()===0)
 assert(Math.abs(p.y-floor-.014)<.0001)
}
const actor={position:new Vector3(),quaternion:new Quaternion(),userData:{}}
const hit=x=>impactPose(actor,new Vector3(x,1.5,0),new Vector3(0,0,1),1)
assert(hit(-.25).twist>0&&hit(.25).twist<0&&hit(0).twist===0)
const links=Array.from({length:6},()=>({v:new Vector3()}))
actor.userData.physics={age:1,home:1,links}
const impulse=hit(.25)
assert(impulse.age<=.32&&impulse.home===0&&links[2].v.x>links[3].v.x)
for(let i=0;i<25;i++)hit(.25)
assert(links.every(({v})=>Math.abs(v.x)<=8&&Math.abs(v.y)<=6&&Math.abs(v.z)<=8))
console.log('PASS 12 seats clear player and furniture in both directions, wall rebound, debris settles on floor and raised desks, directional bounded joint impulses')
