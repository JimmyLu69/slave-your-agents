import * as T from '/three.module.js'

// Two reverse curves meet the main helix tangentially. Both landings point
// west so a single flight can be instanced on every storey without rotation.
const height=3.76,west=-15,centre=-7.53,upZ=centre-.86,downZ=centre+.86
const half=.66,cx=-10.86,r=1.31,bend=.97,entry=west-.32
const angle=Math.acos((centre-upZ+bend)/(r+bend))
const lead=cx-(r+bend)*Math.sin(angle)-entry
const arc=lead+bend*angle,length=2*arc+(Math.PI+2*angle)*r
const count=24,flat=lead-.36,run=length-2*flat,step=run/count
const clamp=T.MathUtils.clamp
function elevation(d){return height*clamp((d-flat)/run,0,1)}
function tread(d){
 if(d<=flat)return 0
 if(d>=length-flat)return height
 return (Math.floor((d-flat)/step)+.5)*height/count
}

// d is horizontal travel in metres and s a signed offset from the centreline.
function path(d,s=0){
 const tail=d>length/2,v=tail?length-d:d
 let x,z,h
 if(v<lead){
  x=entry+v;z=upZ;h=0
 }else if(v<arc){
  h=-(v-lead)/bend
  x=entry+lead-bend*Math.sin(h);z=upZ+bend*(Math.cos(h)-1)
 }else{
  h=(v-arc)/r-angle
  x=cx+r*Math.sin(h);z=centre-r*Math.cos(h)
 }
 if(tail){z=2*centre-z;h=Math.PI-h}
 const dx=Math.cos(h),dz=Math.sin(h)
 return {x:x-s*dz,y:elevation(d),z:z+s*dx,yaw:-Math.PI/2-h,dx,dz}
}
function pose(t){return path(clamp(t,0,1)*length)}

// Invert each piece of the centreline in its own polar frame. The inside
// and outside edges of a wedge are at the same height, even in a turn.
function distance(x,z){
 const nearZ=centre-Math.abs(z-centre)
 const dx=x-entry-lead
 let d=x-entry
 if(dx>0){
  const a=Math.atan2(dx,nearZ-upZ+bend)
  d=a<angle?lead+bend*a:arc+r*(Math.atan2(x-cx,centre-nearZ)+angle)
 }
 return z>centre?length-d:d
}
function surface(x,z){
 return tread(distance(x,z??this.pos.z))-this.base
}
// A heel can still be on the previous step while the toe is over the next.
// Probe the entire length and allow for the width of the shoe at the nosing.
function support(x,z,yaw,heel,tip){
 const dx=Math.sin(yaw),dz=Math.cos(yaw)
 const edge=Math.max(distance(x+heel*dx,z+heel*dz),distance(x+tip*dx,z+tip*dz))
 return tread(edge+.021)-this.base+.004
}

function at(t,baseHeight=0){
 const d=clamp(t,0,1)*length
 return {d,dir:1,step,base:-baseHeight,side:0,pos:path(d),surface,support}
}

function walk(state,p,mx,mz,yaw,level,top,cross){
 if(!state){
  if(p.x>entry+.05||p.x+mx<entry||mx<=0)return null
  const z=p.z+mz*clamp((entry-p.x)/mx,0,1)
  const dir=z<centre?1:-1
  if(dir>0?level>=top:level<=68)return null
  const side=(z-(dir>0?upZ:downZ))*dir
  if(Math.abs(side)>half-.27)return null
  const d=dir>0?0:length
  state={d,dir,step,low:dir>0?level:level-1,base:dir>0?0:height,side,pos:path(d,side),surface,support}
  const factor=clamp((p.x+mx-entry)/mx,0,1)
  mx*=factor;mz*=factor
 }
 const {dir,pos,low}=state
 const ahead=mx*pos.dx+mz*pos.dz
 const across=mz*pos.dx-mx*pos.dz
 let d=state.d+ahead
 if((d<=0||d>=length)&&ahead!==0){
  const through=dir>0?d>=length:d<=0
  const landing=low+Number(d>=length)
  if(landing===level||cross(landing)){
   const end=path(d<=0?0:length)
   p.x=entry-.018;p.z=end.z
   return {yaw:yaw+end.yaw-pos.yaw,state:null,rise:0,arrived:through?landing:null}
  }
  // A meeting or interaction can postpone the scope change. Keep the
  // player on the actual landing, with S available to turn back.
  d=clamp(d,.018,length-.018)
 }
 const limit=.148+.24*(1-T.MathUtils.smoothstep(Math.min(d,length-d),0,.9))
 state.side=clamp(state.side+across,-limit,limit)
 // Centre gently before the player steps through the opening onto the deck.
 if((d<1&&ahead<0)||(d>length-1&&ahead>0))state.side*=1-clamp(Math.abs(ahead)/Math.max(.05,Math.min(d,length-d)),0,1)
 let next=path(d,state.side)
 // Both directions share one fixed flight. Rebase the body, feet and chase
 // camera together, even when backing down before reaching the landing.
 const upper=level===low+1
 if(upper?next.y<height/2-.048:next.y>height/2+.048){
  if(cross(upper?low:low+1))state.base=upper?0:height
  else{d=state.d;next=path(d,state.side)}
 }
 state.pos=next;state.d=d
 p.x=next.x;p.z=next.z
 return {yaw:yaw+next.yaw-pos.yaw,state,rise:next.y-state.base}
}

// Look back along the arc rather than putting a straight camera boom through
// the central column. Keep the eye below the underside of the following flight.
function chase(state,aimPoint,camera,heading){
 const {d,dir,base,pos}=state
 if(heading==null){
  // The meeting cutaway follows the guest along the whole flight.
  const behind=path(d-dir*1.73)
  camera.position.set(behind.x,behind.y-base+1.75,behind.z)
 }else{
  // Entry direction is not the player's heading. Follow the bend when
  // aligned, shorten the boom to turn across the narrow flight.
  const dx=Math.sin(heading),dz=Math.cos(heading)
  const along=dx*pos.dx+dz*pos.dz
  const follow=T.MathUtils.smoothstep(Math.abs(along),.78,1)
  const behind=path(d+along*1.68,state.side)
  const x=aimPoint.x+.55*dx,z=aimPoint.z+.55*dz
  camera.position.set(x+follow*(behind.x-x),pos.y-base+1.82+follow*(behind.y-pos.y),z+follow*(behind.z-z))
 }
 camera.fov=72
 camera.lookAt(aimPoint)
 return camera
}

export const stairs={height,west,centre,upZ,downZ,half,entry,step,count,length,pose,at,walk,chase}

// Build curved stringers, handrails and individual hardwood treads into one
// indexed geometry per finish. Flight clones share all buffers and materials.
function builder(){
 const parts=new Map()
 function quad(mat,a,b,c,d,u=1,v=1){
  if(!parts.has(mat))parts.set(mat,{p:[],uv:[],index:[]})
  const {p,uv,index}=parts.get(mat),n=p.length/3
  p.push(...a,...b,...c,...d)
  uv.push(0,0,u,0,u,v,0,v)
  index.push(n,n+1,n+2,n,n+2,n+3)
 }
 function band(mat,a,b,l,h,y0,y1,level=null){
  const glass=l===h
  const pieces=a>=flat&&b<=length-flat?Math.ceil((b-a)/(y0>1?.095:.144)):1
  let prev
  for(let i=0;i<=pieces;i++){
   const d=a+i*(b-a)/pieces,p=path(d),y=level??p.y
   const corner=(s,v)=>[p.x-p.dz*s,y+v,p.z+p.dx*s]
   const q=[corner(l,y0),corner(h,y0),corner(h,y1),corner(l,y1)]
   if(!glass&&i===0)quad(mat,...q,h-l,y1-y0)
   if(prev){
    const uv=(b-a)/pieces
    if(!glass){
     quad(mat,prev[3],prev[2],q[2],q[3],h-l,uv)
     quad(mat,prev[0],q[0],q[1],prev[1],uv,h-l)
     quad(mat,prev[1],q[1],q[2],prev[2],uv,y1-y0)
    }
    quad(mat,prev[0],prev[3],q[3],q[0],y1-y0,uv)
   }
   if(!glass&&i===pieces)quad(mat,q[3],q[2],q[1],q[0],h-l,y1-y0)
   prev=q
  }
 }
 function finish(){
  const group=new T.Group()
  for(const [mat,{p,uv,index}] of parts){
   const geo=new T.BufferGeometry()
   geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
   geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
   geo.setIndex(index);geo.computeVertexNormals();geo.computeBoundingSphere()
   const model=new T.Mesh(geo,mat)
   model.receiveShadow=!mat.transparent
   group.add(model)
  }
  return group
 }
 return {band,quad,finish}
}

export function makeSpiral({walnut,brass,guardGlass,aluminum,officeStrips}){
 const {band,quad,finish}=builder()
 const graphite=new T.MeshStandardMaterial({color:0x343941,roughness:.37,metalness:.36})
 const ivory=new T.MeshStandardMaterial({color:0xeeeae0,roughness:.39})
 const start=west-entry,stop=length-start
 for(const [a,b] of [[start,flat],[length-flat,stop]]){
  band(ivory,a,b,-half,half,-.174,-.062)
  band(walnut,a,b,-half,half,-.062,.004)
  const end=a===start?a+.035:b-.035
  band(brass,end-.014,end+.014,-.595,.595,.0047,.007)
  // A pair of brass chevrons leads into each lane.
  const mid=a===start?a+.55:b-.55,y=a===start?.006:height+.006
  const direction=a===start?1:-1
  for(const side of [-1,1])for(const gap of [0,.16]){
   const point=(d,s)=>{const p=path(mid+direction*(d+gap),s*side);return [p.x,y,p.z]}
   const corners=[point(-.07,.146),point(.023,0),point(.068,0),point(-.025,.146)]
   if(direction*side>0)corners.reverse()
   quad(brass,...corners)
  }
 }
 for(let i=0;i<count;i++){
  const a=flat+step*i,b=a+step,y=tread(a+.5*step)
  // Raised hardwood nosing, a non-slip inlay and a recessed luminous reveal.
  band(walnut,a-.011,b+.004,-half,half,-.073,0,y)
  band(brass,a+.011,a+.024,-.613,.613,.0004,.0015,y)
  band(graphite,a+.025,b-.006,-.621,.621,-.102,-.073,y)
  band(officeStrips,a+.016,a+.027,-.51,.51,-.092,-.074,y)
  const mid=(a+b)*.5
  if(i%2&&mid>arc+.09&&mid<length-arc-.09){
   band(graphite,mid-.086,mid+.086,.54,1.053,-.23,-.1,y)
   band(brass,mid-.064,mid+.064,.58,1.052,-.241,-.23,y)
  }
 }
 for(const sign of [-1,1]){
  const s=sign*(half-.032)
  const sweep=(mat,offset,width,y0,y1)=>{
   for(const [a,b] of [[start,flat],[flat,length-flat],[length-flat,stop]]){
    const c=s+sign*offset
    band(mat,a,b,c-width*.5,c+width*.5,y0,y1)
   }
  }
  sweep(ivory,-.048,.105,-.24,-.068)
  sweep(brass,-.048,.07,-.254,-.24)
  sweep(graphite,.038,.048,-.167,.103)
  sweep(officeStrips,.04,.046,.103,.115)
  sweep(aluminum,.038,.049,1.036,1.059)
  sweep(walnut,.038,.073,1.059,1.102)
  // Short panels and edge clamps leave real vertical seams in the curves.
  const joint=[start,(start+flat)/2,flat]
  for(let i=1;i<=8;i++)joint.push(flat+i*run/8)
  joint.push((stop+length-flat)/2,stop)
  const rail=s+sign*.038
  for(let i=1;i<joint.length;i++){
   const a=joint[i-1],b=joint[i]
   band(guardGlass,a+.005,b-.005,rail,rail,.115,1.036)
   if(i>1)band(aluminum,a-.005,a+.005,rail-.007,rail+.007,.118,1.036)
   for(const d of [a+.14,b-.14])band(brass,d-.022,d+.022,rail-.023,rail+.023,.114,.165)
  }
 }
 // The hollow fluted newel keeps a narrow shaft of light open down the centre.
 const ring=(mat,radius,bottom,top,n=36,gap=0)=>{
  const p=(a,y)=>[cx+radius*Math.cos(a),y,centre+radius*Math.sin(a)]
  for(let i=0;i<n;i++){
   const a=(i+gap)*2*Math.PI/n,b=(i+1-gap)*2*Math.PI/n
   quad(mat,p(a,bottom),p(a,top),p(b,top),p(b,bottom),.07,top-bottom)
  }
 }
 ring(graphite,.265,0,height)
 ring(walnut,.288,0,height,32,.18)
 for(const y of [.12,height-.17]){
  ring(brass,.298,y,y+.05)
  ring(officeStrips,.3,y+.05,y+.063)
 }
 const group=finish()
 group.name='Helical stair'
 return group
}

// The top floor has a descent only. Close the unused ascent with glass.
export function makeLandingCap({walnut,guardGlass,aluminum,officeStrips}){
 const {band,quad,finish}=builder(),d=west-entry
 const corners=[[-half,.086],[half,.086],[half,1.051],[-half,1.051]].map(([s,y])=>[west,y,upZ+s])
 quad(guardGlass,...corners)
 band(aluminum,d-.028,d+.028,-half,half,.004,.086,0)
 band(officeStrips,d-.019,d+.019,-half,half,.086,.095,0)
 band(walnut,d-.036,d+.036,-half,half,1.051,1.102,0)
 return finish()
}

// Keep the silhouette continuous through the light well without drawing each
// distant tread, clamp and pane. This entire set costs one instanced draw.
export function makeDistantStairs(root){
 let mesh,geometry,material
 function create(){
  const xyz=[],rgb=[],indices=[]
  const tint=new T.Color()
  function strip(color,a,b,c,d){
   const n=xyz.length/3
   xyz.push(...a,...b,...c,...d)
   tint.setHex(color)
   for(let i=0;i<4;i++)rgb.push(tint.r,tint.g,tint.b)
   indices.push(n,n+1,n+2,n,n+2,n+3)
  }
  const cross=d=>(s,y)=>{
   const p=path(d,s)
   return [p.x,p.y+y,p.z]
  }
  const sections=[west-entry]
  for(let i=0;i<=16;i++)sections.push(flat+run*i/16)
  sections.push(length-(west-entry))
  for(let i=1;i<sections.length;i++){
   const a=cross(sections[i-1]),b=cross(sections[i])
   strip(0xae8866,a(-half,0),a(half,0),b(half,0),b(-half,0))
   for(const s of [-half,half]){
    strip(0x393c42,a(s,-.19),b(s,-.19),b(s,.084),a(s,.084))
    strip(0xb89166,a(s,1.04),b(s,1.04),b(s,1.11),a(s,1.11))
    if(i%2){
     const edge=cross(sections[i-1]+.039)
     strip(0x929493,a(s,.084),edge(s,.084),edge(s,1.04),a(s,1.04))
    }
   }
  }
  const p=(i,y)=>[cx+.28*Math.cos(i*Math.PI/4),y,centre+.28*Math.sin(i*Math.PI/4)]
  for(let i=0;i<8;i++)strip(0x765c42,p(i,0),p(i,height),p(i+1,height),p(i+1,0))
  geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geometry.setIndex(indices);geometry.computeVertexNormals()
  material=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide})
 }
 return (lo,hi,top)=>{
  const lower=Math.max(0,lo-69),count=lower+Math.max(0,top-hi)
  if(!count){if(mesh)mesh.visible=false;return}
  if(!geometry)create()
  if(!mesh||mesh.instanceMatrix.count<count){
   if(mesh){root.remove(mesh);mesh.dispose()}
   mesh=new T.InstancedMesh(geometry,material,Math.max(8,count*2))
   root.add(mesh)
  }
  const m=new T.Matrix4()
  mesh.visible=true;mesh.count=count
  for(let i=0;i<count;i++){
   const floor=i<lower?69+i:hi+1+i-lower
   mesh.setMatrixAt(i,m.makeTranslation(0,(floor-69)*height,0))
  }
  mesh.instanceMatrix.needsUpdate=true
  mesh.computeBoundingSphere()
 }
}
