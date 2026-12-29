import * as T from '/three.module.js'

import {stairs} from './spiral.js'
export {stairs}

export function makeGallery({root,box,mesh,walnut,brass,guardGlass,aluminum,plaster,officeStrips,level=69}){
 const deck=stairs.height,north=-9.68,south=-5.38,west=stairs.west,east=15
 const bridges=[-7.02,5.45],half=.98,mid=(north+south)/2,span=south-north
 const graphite=new T.MeshStandardMaterial({color:0x323438,metalness:.27,roughness:.37})
 const pane=new T.PlaneGeometry(1,1)
 const panes=new Map()
 const beam=(x,y,z,w,h,d,mat,r=0)=>box(x,y,z,w,h,d,mat,r,root)
 const face=(surface,x,y,z,w,h,yaw,mat)=>{
  const part=mesh(surface,mat,x,y,z,root)
  part.scale.set(w,h,1)
  part.rotation.y=yaw
  return part
 }
 // Use flat laminated glass rather than drawing both sides of a solid box.
 // Vertical joints stay plumb even where the rail follows the stair pitch.
 function rail(x,z,length,alongZ=false,fall=0){
  const angle=Math.atan2(-fall,length),yaw=alongZ?-Math.PI/2:0
  const px=u=>alongZ?x:x+u,pz=u=>alongZ?z+u:z,py=u=>deck-u*fall/length
  function strip(y,h,d,mat){
   const u=length/2
   const part=beam(px(u),py(u)+y,pz(u),Math.hypot(length,fall),h,d,mat)
   part.rotation.set(0,yaw,angle,'YXZ')
  }
  strip(.035,.084,.074,graphite)
  strip(.078,.008,.056,aluminum)
  strip(1.054,.027,.063,graphite)
  strip(1.087,.043,.074,walnut)
  const count=Math.max(1,Math.ceil(length/1.44)),step=length/count
  if(!panes.has(fall)){
   const glass=fall?pane.clone():pane
   if(fall){
    const p=glass.attributes.position
    const slope=(step-.007)*fall/(length*.98)
    for(let i=0;i<p.count;i++)p.setY(i,p.getY(i)-p.getX(i)*slope)
   }
   panes.set(fall,{glass,matrices:[]})
  }
  const {matrices}=panes.get(fall)
  for(let i=0;i<count;i++){
   const u=(i+.5)*step
   const transform=new T.Matrix4().makeRotationY(yaw)
   transform.scale(new T.Vector3(step-.007,.98,1)).setPosition(px(u),py(u)+.56,pz(u))
   matrices.push(transform)
   if(i)beam(px(i*step),py(i*step)+.56,pz(i*step),.009,.984,.013,aluminum).rotation.y=yaw
  }
 }
 // Warm reveal below the edge, with the source set slightly forward of the
 // concrete fascia. End the trim at the openings so no rail crosses a path.
 function edge(x,z,length,alongZ,side){
  const yaw=alongZ?-Math.PI/2:0
  function band(offset,y,w,h,mat){
   const u=side*offset
   beam(alongZ?x+u:x+length/2,deck+y,alongZ?z+length/2:z+u,length,h,w,mat).rotation.y=yaw
  }
  band(.013,-.111,.038,.217,plaster)
  band(.036,-.031,.015,.053,graphite)
  band(.039,-.067,.013,.01,brass)
  band(.016,-.232,.078,.03,graphite)
  band(.016,-.25,.037,.009,officeStrips)
  rail(x,z,length,alongZ)
 }
 for(const z of [north,south]){
  const gaps=bridges.map(x=>[x-half,x+half])
  if(level===69&&z===south)gaps.splice(1,0,[-5.55,-3.85])
  let start=west
  for(const [a,b] of gaps){
   edge(start,z,a-start,false,z===north?1:-1)
   start=b
  }
  edge(start,z,east-start,false,z===north?1:-1)
 }
 edge(east,-7.57,south+7.57,true,-1)
 for(const [a,b] of [[north,stairs.upZ-stairs.half],[stairs.upZ+stairs.half,stairs.downZ-stairs.half],[stairs.downZ+stairs.half,south]])edge(west,a,b-a,true,1)

 for(const x of bridges){
  // Slim steel stringers, longitudinal oak boards and a recessed soffit.
  beam(x,deck-.147,mid,half*2,.19,span,graphite)
  beam(x,deck-.237,mid,1.75,.032,span,plaster)
  for(let i=-4;i<=4;i++){
   beam(x+.21*i,deck-.026,mid,.207,.052,span,walnut)
  }
  for(const side of [-1,1]){
   beam(x+side*.96,deck-.025,mid,.04,.05,span,brass)
   beam(x+side*.725,deck-.256,mid,.034,.014,span-.09,officeStrips)
   beam(x+side*.955,deck-.235,mid,.062,.055,span,aluminum)
   rail(x+side*half,north,span,true)
   beam(x,deck+.001,mid+side*(span/2-.028),1.88,.004,.029,brass)
  }
 }


 // Each pane has the same tint and depthWrite=false. One batch for the
 // vertical panels and another for the incline avoids a draw per glass sheet.
 for(const {glass,matrices} of panes.values()){
  const batch=new T.InstancedMesh(glass,guardGlass,matrices.length)
  matrices.forEach((m,i)=>batch.setMatrixAt(i,m))
  root.add(batch)
 }

 // Fixed enamel blades mounted on the rail itself, clear of head height.
 // The two faces tell people where they are going from either storey.
 function blade(){
  const canvas=document.createElement('canvas')
  canvas.width=1024;canvas.height=256
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
  const material=new T.MeshBasicMaterial({map})
  function draw(n,upper){
   const g=canvas.getContext('2d')
   g.fillStyle='#25282a';g.fillRect(0,0,1024,256)
   g.fillStyle='#faf6e9';g.font='700 180px Manrope, sans-serif'
   g.textAlign='right'
   g.fillText(String(n),296,192,266)
   g.textAlign='left'
   g.font='600 74px Manrope, sans-serif'
   g.fillText('F',313,190)
   g.fillStyle='#cbae7a';g.fillRect(416,43,4,170)
   g.font='600 75px "Microsoft YaHei", sans-serif'
   g.fillStyle='#f4f2eb';g.fillText(upper?'上层回廊':'下层中庭',488,124)
   g.fillStyle='#dec79e';g.font='600 38px Manrope, sans-serif'
   g.fillText(upper?'G A L L E R Y':'A T R I U M',493,191)
   g.save();g.translate(914,128);g.scale(1,upper?1:-1)
   g.strokeStyle='#dec79e';g.lineWidth=13
   g.beginPath();g.moveTo(0,53);g.lineTo(0,-51)
   g.moveTo(-48,-4);g.lineTo(0,-52);g.lineTo(48,-4)
   g.stroke();g.restore()
   map.needsUpdate=true
  }
  return {material,draw}
 }
 const up=blade(),down=blade()
 function sign(x,z,yaw){
  const y=deck+.58
  beam(x,y,z,1.57,.402,.069,graphite).rotation.y=yaw
  for(const side of [1,-1]){
   const dx=.035*side*Math.sin(yaw),dz=.035*side*Math.cos(yaw)
   face(pane,x+dx,y,z+dz,1.55,.3875,yaw+(side<0?Math.PI:0),side>0?up.material:down.material)
  }
 }
 sign(0,north,0)
 sign(9.7,south,Math.PI)
 sign(bridges[0]+half,mid,Math.PI/2)
 sign(bridges[1]-half,mid,-Math.PI/2)
 const setLevel=n=>{up.draw(n,true);down.draw(n-1,false)}
 setLevel(level)
 return {setLevel}
}
