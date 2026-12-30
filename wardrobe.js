// Office character meshes. Rest positions are in 1/50 mm units.
// The uniform, footwear and fittings share one indexed surface.
// All actors share the authored meshes, each actor has an independent skeleton.
import * as T from './three.module.js'
let wardrobe
const colors=[0xe1ab8b,0xf4c7a9,0xe6b090,0xeac3a5,0xe8b596,0xf2c3a7]
export const skinTone=id=>new T.Color(colors[id%colors.length])
export async function loadWardrobe(){
 const r=await fetch('/assets/office-wardrobe.bin')
 if(!r.ok)throw Error('office wardrobe '+r.status)
 wardrobe=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json()
}
function surface(parts,palette){
 const xyz=[],index=[],bones=[],weights=[],rgb=[],finishes=parts.some(q=>q.finish)?[]:null
 const tints=palette.map(c=>new T.Color(c))
 for(const {p,i,b,w,m,d,finish,third} of parts){
  const offset=xyz.length/3
  for(const v of i)index.push(v+offset)
  for(const x of p)xyz.push(x/50000)
  for(let k=0;k<m.length;k++){
   const c=tints[m[k]],shade=d[k]/175
   rgb.push(c.r*shade,c.g*shade,c.b*shade)
   bones.push(b[2*k],b[2*k+1],0,0)
   const hips=third?.[k]||0
   weights.push(Math.max(0,1-w[k]/255-hips),w[k]/255,hips,0)
   finishes?.push(finish?.[k]||0)
  }
 }
 const geo=new T.BufferGeometry()
 geo.setIndex(index)
 if(finishes)geo.setAttribute('finish',new T.Uint8BufferAttribute(finishes,1))
 geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
 geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
 geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(bones,4))
 geo.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
 geo.computeVertexNormals()
 if(parts[0].flex)fitTargets(geo,parts[0].m.length)
 return geo
}
const shirts=[0xe7e2d7,0xf1ede5,0x29405b,0x773e47,0x83a69b,0x495869,0xabc3d8,0xe4e4df,0xb7aea6,0x546e84,0x653246,0x454c5c,0x7f8469,0xc7ced0,0x373949,0x778ca7]
// Cut in the rest frame of the office skeleton. Fabric panels, lapels,
// waistcoat and shirt are skinned together; the cuffs stop at the wrist.
function tailoredSuit(base,palette){
 const cloth=palette.push(0x413943,0x211c27,0x34243d,0x365577,0x18171b,0x10101a)-6
 const lapel=cloth+1,vest=cloth+2,shirt=cloth+3,button=cloth+4,pants=cloth+5
 const out={p:[],i:[],m:[],b:[],w:[],d:[]}
 const joint=name=>wardrobe.joints.findIndex(j=>j[0]===name)
 const blend=T.MathUtils.smoothstep
 function vertex(x,y,z,color,light=1,skin){
 const axis=[1,1.15,1.3,1.44],lo=y<axis[1]?0:y<axis[2]?1:2
 const [a,b,t]=skin||[lo,lo+1,blend(y,axis[lo],axis[lo+1])]
 out.p.push(x*50000,y*50000,z*50000)
 out.b.push(a,b);out.w.push(255*t);out.m.push(color);out.d.push(175*light)
 }
 function panel(rows,cols,point,flip=false){
 const start=out.m.length
 for(let r=0;r<=rows;r++)for(let k=0;k<=cols;k++){
 point(r,k/cols)
 if(r&&k){
 const d=start+r*(cols+1)+k,c=d-1,b=d-cols-1,a=b-1
 if(flip)out.i.push(a,c,b,b,c,d)
 else out.i.push(a,b,c,b,d,c)
 }
 }
 }
 // y, half-width, front & back depths, coat opening, lapel edge.
 const cut=[
 [.86,.222,.157,.161,.139,.14],[.885,.222,.158,.162,.108,.109],
 [.94,.211,.166,.16,.087,.088],[1,.198,.166,.146,.07,.071],
 [1.055,.183,.161,.134,.062,.063],[1.12,.175,.15,.117,.061,.066],
 [1.18,.17,.143,.112,.063,.078],[1.24,.18,.148,.111,.066,.095],
 [1.29,.187,.152,.112,.068,.107],[1.35,.197,.153,.113,.071,.121],
 [1.4,.205,.147,.111,.075,.137],[1.46,.211,.127,.104,.077,.15],
 [1.469,.209,.121,.101,.076,.119],[1.476,.205,.114,.096,.076,.149],
 [1.51,.179,.091,.082,.07,.114],[1.54,.089,.075,.069,.058,.081],
 [1.56,.077,.068,.065,.054,.07]]
 for(const side of [-1,1]){
 panel(cut.length-1,32,(r,u)=>{
 const [y,w,front,back,opening]=cut[r]
 const a=Math.asin(opening/w),theta=a+u*(Math.PI-a),z=Math.cos(theta)
 const vent=(1-blend(y,.86,1))**2*blend(u,.88,1)
 vertex(side*(w*Math.sin(theta)+.008*vent),y-.058*(1-blend(y,.86,.98))*blend(u,.22,.8),z*(z>0?front:back),r>14?lapel:cloth,1-.28*blend(u,.975,1))
 },side<0)
 panel(cut.length-5,7,(r,u)=>{
 const [y,w,front,,inner,outer]=cut[r+4],x=inner+(outer-inner)*u
 vertex(side*x,y,front*Math.sqrt(1-(x/w)**2)+.003+.007*Math.sin(Math.PI*u),lapel,.76+.31*u)
 },side<0)
 // The open waistcoat leaves a V of blue shirt visible above its top button.
 for(const shirtLayer of [true,false])panel(cut.length-5,10,(r,u)=>{
 const [y,w,front,,inner]=cut[r+4]
 const gap=shirtLayer?0:.067*blend(y,1.35,1.55)
 const x=gap+(inner+.009-gap)*u
 vertex(side*x,y,.003*(1-u)+(shirtLayer?-.008:-.002)+front*Math.sqrt(1-(x/w)**2),shirtLayer?shirt:vest,1-.22*blend(u,.74,1))
 },side<0)
 const arm=joint(side>0?'LeftArm':'RightArm'),elbow=arm+1
 const shape=[[.123,.029],[.155,.072],[.185,.082],[.206,.083],[.235,.08],[.29,.076],[.345,.066],[.4,.061],[.427,.062],[.45,.058],[.467,.059],[.49,.06],[.53,.059],[.58,.054],[.633,.05],[.679,.047],[.68,.042],[.68,.038],[.705,.036],[.706,.028]]
 panel(shape.length-1,32,(r,u)=>{
 const [x,rad]=shape[r],a=u*2*Math.PI
 const size=rad*(1+.02*Math.cos(4*a+r*.66))
 const skin=x<.28?[3,arm,blend(x,.124,.256)]:[arm,elbow,blend(x,.411,.51)]
 vertex(side*x,1.453+size*Math.sin(a),size*Math.cos(a),r>=17?shirt:cloth,r===16?.57:1,skin)
 },side<0)
 }
 for(const r of [5,7,9]){
 const [y,,z]=cut[r]
 panel(8,14,(j,u)=>{
 const a=Math.PI*j/8,t=2*Math.PI*u
 vertex(.011*Math.sin(a)*Math.cos(t),y+.011*Math.sin(a)*Math.sin(t),z+.003+.006*Math.cos(a),button)
 },true)
 }
 // Retain the rig's fitted trousers, narrowing the waistband under the jacket.
 const legs={p:[],i:[],m:[],b:[],w:[],d:[]},remap=new Map()
 function trouser(k){
 if(!remap.has(k)){
 remap.set(k,legs.m.length)
 legs.p.push(...base.p.slice(3*k,3*k+3))
 legs.m.push(pants);legs.d.push(base.d[k])
 legs.w.push(base.w[k]);legs.b.push(base.b[k*2],base.b[k*2+1])
 }
 return remap.get(k)
 }
 for(let k=0;k<base.i.length;k+=3)if(base.m[base.i[k]]===2)legs.i.push(trouser(base.i[k]),trouser(base.i[k+1]),trouser(base.i[k+2]))
 for(let i=0;i<legs.p.length;i+=3){
 const ease=blend(legs.p[i+1]/50000,.815,1.04)
 legs.p[i]*=1-.135*ease;legs.p[i+2]*=1-.2*ease
 }
 return [out,legs]
}
export const femaleFits=[0,10,14,15],maleFits=[6,7,1,2,9,11,13]
const bell=x=>Math.exp(-x*x)
// Millimetres in the original T-pose. Back and front ease are independent.
// In particular the side seam stays under the arm as the front curves out.
const bodice=[
 // height     blouse            shirt      (half-width, front, back)
 [1026,123,88,81,  151,111,98],
 [1042,126,90,83,  155,113,99],
 [1056,128,91,85,  156,114,100],
 [1064,129,92,85,  162,120,106],
 [1076,129,93,86,  164,122,108],
 [1091,128,94,86,  162,119,107],
 [1104,126,95,86,  159,118,106],
 [1125,124,96,85,  157,117,105],
 [1150,124,98,84,  157,116,104],
 [1174,127,101,84, 160,117,104],
 [1198,132,105,85, 165,119,105],
 [1220,138,109,87, 171,121,106],
 [1240,143,115,90, 176,123,108],
 [1259,148,124,92, 181,126,110],
 [1276,152,136,93, 185,130,111],
 [1292,154,146,94, 188,134,112],
 [1309,156,151,95, 190,137,113],
 [1326,157,152,96, 191,139,114],
 [1342,158,150,97, 191,140,115],
 [1358,159,146,97, 190,139,115],
 [1377,160,137,97, 189,136,114],
 [1398,162,126,96, 188,131,113],
 [1420,168,116,94, 190,125,110],
 [1441,184,104,92, 200,116,105],
 [1458,185,96,89,  201,106,100],
 [1470,164,88,86,  181,96,94],
 [1480,142,81,82,  155,87,89],
 [1488,125,75,79,  134,81,86],
 [1495,101,69,76,  108,74,82],
 [1501,80,63,74,   85,68,79],
 [1505,70,59,72,   73,63,76]
]
// Relative targets are shared across instances, including their normals.
// Keep the neckline facing, print and fasteners on the same moving panel.
function fitTargets(geo,count){
 const {position,normal}=geo.attributes
 const smooth=T.MathUtils.smoothstep
 const lift=new Float32Array(position.array.length),sway=new Float32Array(lift.length)
 for(let i=0;i<count;i++){
  const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
  const mask=smooth(z,.057,.124)*(1-smooth(Math.abs(x),.095,.16))*
   smooth(y,1.226,1.304)*(1-smooth(y,1.36,1.478))
  if(!mask)continue
  const r=T.MathUtils.clamp(x/.075,-1,1)
  lift[i*3+1]=.020*mask
  lift[i*3+2]=.004*mask
  sway[i*3]=.009*mask
  sway[i*3+1]=.003*r*mask
  sway[i*3+2]=-.002*r*mask
 }
 geo.morphTargetsRelative=true
 geo.morphAttributes.position=[lift,sway].map(delta=>new T.BufferAttribute(delta,3))
 geo.morphAttributes.normal=[lift,sway].map(delta=>{
  const posed=position.clone()
  for(let i=0;i<delta.length;i++)posed.array[i]+=delta[i]
  const temp=new T.BufferGeometry().setIndex(geo.index).setAttribute('position',posed)
  temp.computeVertexNormals()
  const n=temp.attributes.normal
  for(let i=0;i<delta.length;i++)n.array[i]-=normal.array[i]
  return n
 })
}
function fittedTop(id,cut,palette){
 const f=femaleFits.includes(id),long=cut===1
 const tailored=f?cut===0&&id!==14:![9,11].includes(id)
 const tie=!f&&[1,6,13].includes(id)
 const q={p:[],i:[],b:[],w:[],m:[],d:[]}
 const smooth=T.MathUtils.smoothstep,lerp=T.MathUtils.lerp
 const pearl=palette.push(0xd8cbbc)-1
 const trim=f&&!tailored&&id!==10?pearl:1
 const size=((id*7)%5-2)*.015
 function spine(y){
  const stops=[995,1140,1260,1400,1550]
  const a=y<1140?0:y<1260?1:y<1400?2:3
  return [a,a+1,smooth(y,stops[a],stops[a+1])]
 }
 function pt(x,y,z,m=1,light=1,[a,b,t]=spine(y)){
  q.p.push(x*50,y*50,z*50);q.m.push(m);q.d.push(light*175)
  q.b.push(a,b);q.w.push(255*t)
 }
 function panel(rows,n,vertex,flip=false,closed=true){
  const start=q.m.length,count=closed?n:n+1
  for(const [i,row] of rows.entries())for(let j=0;j<count;j++){
   vertex(row,j/n)
   if(!i||!closed&&j===n)continue
   const a=start+(i-1)*count+j,b=start+(i-1)*count+(j+1)%count
   if(flip)q.i.push(a,a+count,b,b,a+count,b+count)
   else q.i.push(a,b,a+count,b,b+count,a+count)
  }
 }
 // Rest-space darts and narrow gathers at the waistband. The facing,
 // buttons and collar sample this very same surface in order to follow it.
 function cloth(row,a){
  const [y]=row,i=f?1:4,u=Math.sin(a),v=Math.cos(a)
  const chest=bell((y-1323)/104),base=row[i]*(1+size*chest+(f?.038*bell((y-1312)/76):0))
  const x=base*u,r=Math.abs(x)
  let z=v*row[v>0?i+1:i+2]
  const relief=f?bell((y-1314)/78)*(12+size*83+(31+size*121)*bell((r-69)/61)):
   bell((y-1343)/54)*7*bell((r-88)/51)
  z+=smooth(v,.19,.74)*relief
  // Roll the shoulder line into the sleeve, leaving a shallow back yoke.
  const depth=1-.055*bell((y-1396)/65)*smooth(Math.abs(u),.53,1)
  const dart=bell((r-(f?72:98)-.12*(y-1160))/6)*bell((y-1161)/128)
  const gather=bell((y-1099)/69)*smooth(r,34,126)
  const fold=gather*(1.8*Math.sin(a*19+.019*y)+.94*Math.sin(33*a-.023*y))+
   smooth(r,91,149)*bell((y-1255)/139)*Math.sin(y*.082+r*.051)*1.1
  z=z*depth+(fold-1.6*dart)*v
  const drop=smooth(y,1420,1500)*(1-smooth(y,1460,1505))
  return [x+fold*u,y-drop*u*u*6,z,1-.12*dart+.031*fold]
 }
 const open=f||tailored&&!tie
 const neckline=f?[14,15,14][cut]:22
 const first=f?[11,10,12][cut]:0
 function opening(y){
  if(!f)return open?Math.max(0,(y-1420)/85)*29:0
  const rise=Math.max(0,y-bodice[neckline][0])
  const spread=[48,56,52][cut]
  return spread*Math.min(1,Math.pow(rise/145,cut===1?.63:.87))-(spread-39)*smooth(y,1430,1505)
 }
 function arc(row,t){
  const gap=Math.asin(opening(row[0])/row[f?1:4])
  if(f)return t*2*Math.PI+gap*Math.sign(.5-t)*(1-smooth(Math.min(t,1-t),0,.158))
  return gap+t*(2*Math.PI-2*gap)
 }
 // Keep the edges of each armhole as shared vertices, including when
 // the collar is open. No hidden panels underneath the moving sleeve.
 const links=[]
 const body=bodyGrid()
 function bodyGrid(){
  const grid=[]
  for(let i=first;i<bodice.length;i++){
   const row=bodice[i],ring=[]
   for(let j=0;j<=(open?64:63);j++){
    if(i>18&&i<26&&Math.abs(j%32-16)<6)continue
    const [x,y,z,light]=cloth(row,arc(row,j/64))
    ring[j]=q.m.length
    pt(x,y,z,1,light)
   }
   if(!open)ring[64]=ring[0]
   grid[i]=ring
   if(i>first)bridge(grid[i-1],ring,false)
  }
  return grid
 }
 function bridge(start,end,flip){
  for(let j=0;j<start.length-1;j++){
   const a=start[j],b=start[j+1],c=end[j],d=end[j+1]
   if(a==null||b==null||c==null||d==null)continue
   for(const [k,n] of [[a,b],[b,d],[d,c],[c,a]]){
    const from=flip?n:k,to=flip?k:n
    ;(links[from]??=[]).push(to)
   }
   if(flip)q.i.push(a,c,b,b,c,d)
   else q.i.push(a,b,c,b,d,c)
  }
 }
 if(f){
  // Turn the lower edge inwards. The facing and its topstitching
  // sample the same section as the last row of the front and back.
  const row=bodice[first],base=row[0]
  panel([[-2,.85,.54],[-3,1,.72],[-1,1.012,.95],[3,1.015,1.04],[5,1.015,.81],[7,1.013,1],[9,.982,.96]],64,([dy,r,d],t)=>{
   const [x,,z]=cloth(row,t*2*Math.PI)
   pt(r*x,base+dy,r*z,dy===3?trim:1,d)
  })
  const waist=[
   [1008,144,102,99],[1028,144,102,97],[1047,138,101,94],
   [1066,131,100,92],[1078,127,99,90],[1085,125,98,89],
   [1091,124,97,88],[1095,123,96,87],[1099,122,95,87],
   [1103,121,94,86],[1110,119,93,85],[1126,117,91,84],
   [1143,116,89,82],[1160,117,90,82],[1184,120,92,82],
   [1207,124,96,82],[1235,128,99,83],[1254,132,101,84],[1271,132,102,85]
  ]
  panel(waist,64,([y,w,front,back],t)=>{
   const a=2*Math.PI*t
   // Concentrate samples on the centre line without a separate decal.
   const u=a-.73*Math.sin(a),v=Math.cos(u),x=w*Math.sin(u)
   const hollow=v>0?bell(x/5.6)*bell((y-1095)/7.8):0
   const ridge=v>0?bell(x/9)*bell((y-1095)/11):0
   const furrow=v>0?bell(x/13)*bell((y-1142)/60):0
   const z=v*(v>0?front:back)-6.8*hollow+1.6*ridge-1.4*furrow
   const shade=.928-.44*hollow-.03*furrow-.14*bell((y-1040)/12)-.18*bell((y-base)/17)
   pt(x,y,z,0,shade)
  })
 }
 if(open){
  // A V opening in the front panels, with a neck insert tapering
  // underneath the portrait. Leave the seam edges tucked inside the shirt.
  const rows=bodice.slice(neckline-1)
  const inset=rows.concat([[1518,36,43],[1535,32,36],[1551,28,31]])
  panel(inset,f?28:14,(row,t)=>{
   const y=row[0],u=2*t-1
   if(y>1505){
    pt(row[1]*u,y,row[2]-u*u*9+(f?0:4),0,f?.76:.69)
    return
   }
   const x=u*(opening(y)+7)
   const z=cloth(row,Math.asin(x/row[f?1:4]))[2]
   const shape=f?bell((y-1331)/72):0
   const recess=shape*bell(x/(8+15*smooth(y,1350,1420)))
   const contour=shape*bell(x/28)
   const shade=(f?.91:.83)-.14*smooth(y,1448,1505)-.31*recess-.09*contour
   pt(x,y,z-2.5-15*recess-6*contour,0,shade)
  },false,false)
  if(f)for(const s of [-1,1]){
   // Roll the edge under the facing so oblique views cannot see a gap.
   panel(rows.slice(1),6,(row,t)=>{
    const offset=[-.2,-.5,0,1.8,3.6,5.2,6.1][Math.round(t*6)]
    const a=Math.asin(Math.max(0,opening(row[0])+offset)/row[1])
    const [x,y,z]=cloth(row,a)
    const lip=[-7,-1,1.2,2,1.6,1,-1][Math.round(t*6)]
    pt(s*x,y,z+lip,t>.22&&t<.7?trim:1,t<.25?.56:t>.8?.82:1.07)
   },s<0,false)
  }
 }
 // A soft neckline for the knit. A taller stand and a pair of folded
 // leaves for the spread collar. The inner facing meets the neck scan.
 const stand=tailored?17:7
 panel([[-1,1,.97],[1,1.026,1],[stand-2,1.011,1],[stand,1,.92],[stand+1,.963,.84],[stand-6,.78,.65],[-14,.54,.58]],40,([dy,scale,d],t)=>{
  const a=arc(bodice.at(-1),t),v=Math.cos(a)
  const [x,y,z]=cloth(bodice.at(-1),a)
  pt(x*scale,y+dy*(1-.54*smooth(v,.82,1)),z*scale,dy===stand-2?trim:1,d)
 },false,!open)
 if(tailored){
  const rows=bodice.slice(first||1,open?neckline+Number(f):26)
  if(!tie)panel(rows,8,(row,t)=>{
   const a=(t-.5)*22/row[f?1:4], [x,y,z]=cloth(row,a)
   pt(x,y,z-.6+2.15*Math.sqrt(Math.sin(Math.PI*t)),1,t===0||t===1?.53:1.03)
  },false,false)
  if(tie){
   const silk=palette.push(id===1?0x532d3a:0x26364c)-1
   const blade=bodice.slice(3,27)
   panel(blade,10,(row,t)=>{
    const [y]=row,tip=smooth(y,1064,1104),w=lerp(30,13,smooth(y,1104,1460))
    const [x,h,z]=cloth(row,Math.asin((2*t-1)*w*tip/row[4]))
    const ridge=3.7*Math.sin(Math.PI*t)-3*bell((t-.5)/.16)*smooth(y,1375,1465)
    pt(x,h,z-.55+2.1*smooth(Math.min(t,1-t),0,.13)+ridge*.54,silk,.91+.32*t-.13*bell((t-.5)/.18))
   },false,false)
   panel([[1466,12,99],[1474,14,93],[1495,23,80],[1502,19,73],[1503,9,68]],24,([y,w,z],t)=>{
    const a=t*2*Math.PI
    pt(w*Math.sin(a),y,z+13*Math.cos(a),silk,1.08)
   })
  }
  for(const [i,row] of rows.entries()){
   if(tie||!i||![5,9,13,17,21,25].includes(i+(first||1)))continue
   const [,y,z]=cloth(row,0)
   const below=rows[i-1],above=bodice[i+(first||1)+1]
   const tilt=Math.atan2(cloth(above,0)[2]-cloth(below,0)[2],above[0]-below[0])
   panel([[0,.3],[4.1,.8],[4.1,2.7],[3.2,3.1],[2.6,2.8],[0,2.8]],12,([radius,h],t)=>{
    const a=2*Math.PI*t,dy=radius*Math.cos(a)
    const height=y+dy*Math.cos(tilt)-h*Math.sin(tilt)
    pt(radius*Math.sin(a),height,z+dy*Math.sin(tilt)+h*Math.cos(tilt),pearl,h>2?1:.68)
   })
  }
  for(const side of [-1,1]){
   const rows=[
    [  8,1511, 65,  48,1519, 50],
    [  6,1498, 77,  62,1513, 34],
    [  9,1484, 92,  73,1508, 26],
    [ 19,1471,104,  82,1494, 38],
    [ 28,1459,117,  88,1483, 62],
    [ 41,1447,122,  82,1466, 92],
    [ 55,1437,122,  72,1448,112],
    [ 65,1431,121,  66,1432,120]
   ]
   panel(rows,7,([ax,ay,az,bx,by,bz],t)=>{
    const y=lerp(ay,by,t),x=lerp(open?Math.max(ax,opening(y)+6):Math.max(ax,19),bx,t)*(f?.92:1)
    const k=bodice.findIndex(row=>row[0]>y)
    let z=lerp(az,bz,t)
    if(k>0){
     const face=row=>cloth(row,Math.asin(Math.min(1,x/row[f?1:4])))[2]
     const a=bodice[k-1],b=bodice[k]
     z=lerp(face(a),face(b),(y-a[0])/(b[0]-a[0]))+6
    }
    pt(side*x,y,z+Math.sin(t*Math.PI)*6,1,t===1?.67:1.15)
   },side>0,false)
  }
 }
 // Fit the sleeve head from the yoke down to the underarm. Work in the
 // relaxed pose, then undo the rest-to-hanging arm blend at each point.
 // Each guide gives outer, front and inner (x, y, arm weight), then depth.
 const cap=[
  [166,1468,.18, 157,1416,.23, 148,1340,.45, 66],
  [188,1457,.38, 167,1410,.47, 139,1334,.71, 69],
  [205,1443,.61, 174,1400,.71, 134,1326,.89, 65],
  [216,1426,.83, 176,1386,.90, 131,1316,.98, 59],
  [221,1407,.97, 175,1370,.98, 129,1307,1,   54],
  [222,1386,1,   174,1350,1,   128,1301,1,   50]
 ]
 for(const side of [-1,1]){
  const arm=side>0?7:35,mid=wardrobe.joints.length+(side>0?0:5)
  let seam=[]
  const add=(i,j)=>seam.push(body[i][side>0?j:64-j])
  for(let i=22;i<26;i++)add(i,10)
  for(let j=10;j<22;j++)add(26,j)
  for(let i=26;i>18;i--)add(i,22)
  for(let j=22;j>10;j--)add(18,j)
  for(let i=18;i<=22;i++)add(i,10)
  const count=seam.length-1
  const blend=[...seam.slice(0,-1)]
  const nextRing=()=>Array.from({length:count+1},(_,j)=>q.m.length+j%count)
  for(const guide of cap){
   const next=nextRing()
   for(let j=0;j<count;j++){
    const a=j*2*Math.PI/count,u=Math.sin(a),v=Math.cos(a)
    const sample=k=>lerp(guide[k+3],guide[k+(u>0?0:6)],Math.abs(u))
    const w=sample(2),h=1-w,det=h*h+w*w
    const x=sample(0)-179+(f?0:13*u+5*h),y=sample(1)-1453
    const z=v*(guide[9]+(f?0:12))+1.5
    pt(side*(179+(h*x-w*y)/det),1453+(w*x+h*y)/det,z,1,1,[3,arm,w])
   }
   bridge(seam,next,side>0)
   if(guide!==cap.at(-1))blend.push(...next.slice(0,-1))
   seam=next
  }
  // Relax both geometry and joint weights over the seam. The first
  // and last fixed loops keep the collar and the sleeve width intact.
  const values=blend.map(k=>{
   if(q.b[k*2+1]!==arm){q.b[2*k]=3;q.b[2*k+1]=arm;q.w[k]=0}
   return [0,0,0,0]
  })
  for(let pass=0;pass<7;pass++){
   for(let j=0;j<blend.length;j++){
    const k=blend[j],v=values[j],adj=links[k]
    v.fill(0)
    for(const n of adj){
     for(let c=0;c<3;c++)v[c]+=q.p[3*n+c]
     if(q.b[2*n+1]===arm)v[3]+=q.w[n]
    }
   }
   for(let j=0;j<blend.length;j++){
    const k=blend[j],v=values[j],num=links[k].length
    for(let c=0;c<3;c++)q.p[3*k+c]=lerp(q.p[3*k+c],v[c]/num,.64)
    q.w[k]=lerp(q.w[k],v[3]/num,.64)
   }
  }
  bridge(seam,nextRing(),side>0)
  const rows=[[273,57],[295,56],[314,55],[326,54],[333,54]]
  if(long)rows.push([361,53],[391,52],[415,49],[437,48],[446,48],[456,47],
    [462,47],[469,48],[482,49],[499,48],[526,47],[554,44],[579,40],[602,37],[624,35],
    [641,35],[650,37],[659,34],[661,32],[665,33],[703,31],[706,31],[706,24])
  else if(cut===2)rows.push([357,53],[385,52],[397,51],[398,55],[403,56],[419,54],[423,55],[430,54],[431,44])
  else rows.push([335,56],[338,56],[355,55],[357,55],[357,49])
  panel(rows,count,([r,radius],t)=>{
   const a=2*Math.PI*t,u=Math.sin(a),v=Math.cos(a)
   const upper=1-smooth(r,534,672)
   const cuff=long?r>=661:cut===2?r>=398:r>=335
   const crease=smooth(r,242,383)*(1-smooth(r,476,532))
   const ripple=Math.sin(r*.16+3*u)*crease+(long?1.4*bell((r-640)/33)*Math.sin(r*.17+a*4):0)
   const R=radius*(f?1-.179*upper:1+.049*upper)+(cuff?0:ripple)
   const x=r+Math.max(0,330-r)*(.51-.49*u)
   const y=1448+R*u,z=R*v*.992+1.5
   const b=r<387?[arm,0,0]:r<461?[arm,mid,lerp((r-387)/74,smooth(r,387,461),.29)]:
    r<535?[mid,arm+1,lerp((r-461)/74,smooth(r,461,535),.29)]:[arm+1,0,0]
   const piping=cuff&&(long?r<665:cut===2?r<403:r<=338)
   const tipped=long?r===665:cut===2?r===423:r===338
   pt(side*x,y,z,tipped?trim:1,piping?.78:cuff?1.035:1+.034*ripple,b)
  },side>0)
 }
 if(f){q.finish=q.m.map(m=>m===0?4:0);q.flex=true}
 return q
}

// Closed ring lofts share vertices across the back seam. Rings run from
// the floor up, with zero angle on the front centre line.
function loft(q,rows,count,point){
  const start=q.m.length
  for(const [row,section] of rows.entries())for(let j=0;j<count;j++){
   const a=2*Math.PI*j/count,u=Math.sin(a),v=Math.cos(a)
   point(section,u,v,a)
   if(!row)continue
   const top=start+row*count+j,next=start+row*count+(j+1)%count
   q.i.push(top-count,next-count,top,top,next-count,next)
  }
 }
function menswear(id,cut,palette){
 const src=wardrobe.outfits[cut]
 const q={p:[],i:[],b:[],w:[],m:[],d:[],finish:[]}
 const cloth=palette.push([0x353946,0x30384a,0x44434a,0x30333a][id%4],id%3===0?0x302523:0x201f25,0xb7aca0,0x15151a,0x59483a)-5
 const calf=cloth+1,steel=cloth+2,sole=cloth+3,welt=cloth+4
 const smooth=T.MathUtils.smoothstep,lerp=T.MathUtils.lerp
 const index=new Int32Array(src.m.length).fill(-1)
 function vertex(x,y,z,m,d,a,b,t){
  q.p.push(50*x,50*y,50*z);q.m.push(m);q.d.push(175*d)
  q.b.push(a,b);q.w.push(255*t);q.finish.push(m===calf?2:m===steel?3:0)
 }
 // Pressed flat-front trousers. Keep the original hip/knee weights.
 for(let k=0;k<src.m.length;k++){
  if(src.m[k]!==2)continue
  index[k]=q.m.length
  const j=k*3,s=src.p[j]<0?-1:1
  let x=Math.abs(src.p[j]/50),y=src.p[j+1]/50,z=src.p[j+2]/50
  const low=1-smooth(y,606,877),high=smooth(y,897,1040)
  const shin=bell((y-354)/111),thigh=bell((y-768)/118)
  const axis=105+(1-smooth(y,120,476))*6
  const drape=1-smooth(y,120,360)
  x=lerp(x*.947,axis+(x-axis)*(1+.04*drape-.133*shin-.084*thigh),low)
  z=z*(1+.08*drape-.113*shin-.115*thigh)+13*shin
  y+=bell(x/62)*bell((y-839)/77)*28
  z-=29*bell(x/49)*bell((y-875)/75)*smooth(z,4,94)
  x*=1-.27*bell(x/49)*bell((y-825)/91)
  // Round the waistband onto the belt, with a little room underneath.
  const angle=Math.atan2(x/188,(z-10)/137)
  x=lerp(x,162*Math.sin(angle),high)
  z=lerp(z,7+113*Math.cos(angle),high)
  const fold=smooth(Math.abs(z),15,52)*(1-smooth(y,802,933))
  const seam=bell((x-axis)/12)*fold
  z+=Math.sign(z)*seam*4
  const pocket=bell((x-152+.37*(y-928))/7)*smooth(y,895,930)*(1-smooth(y,989,1015))*smooth(z,4,40)
  const hem=bell((y-102)/12)
  x+=hem*1.6*(x-axis)/54
  const light=.94+.164*seam-.126*fold*bell((x-axis+12)/9)-.38*pocket-.125*hem
  vertex(s*x,y,z,cloth,light*src.d[k]/175,src.b[2*k],src.b[2*k+1],src.w[k]/255)
 }
 for(let k=0;k<src.i.length;k+=3){
  const a=index[src.i[k]],b=index[src.i[k+1]],c=index[src.i[k+2]]
  if(a>=0&&b>=0&&c>=0)q.i.push(a,b,c)
 }
 // Rolled belt edges, keepers and brushed metal frame.
 loft(q,[[1023,160,111],[1025,168,118],[1027,169,119],[1053,169,119],[1055,168,118],[1056,148,102]],96,([y,rx,rz],u,v)=>{
  const loop=Math.abs(Math.abs(u)-.5)<.034||Math.abs(v)<.034
  const x=u*(rx+(loop?3:0)),z=8+v*(rz+(loop?3:0))
  vertex(x,y,z,loop?cloth:calf,1,0,1,smooth(y,986,1150))
 })
 // Rounded hollow buckle follows the belt curvature rather than floating.
 loft(q,[[24,13,0],[24,13,3.3],[23,12,4],[20,9,4],[19,8,3.5],[19,8,0]],32,([rx,ry,d],u,v)=>{
  const x=rx*Math.sign(u)*Math.pow(Math.abs(u),.42)
  const y=1040+ry*Math.sign(v)*Math.pow(Math.abs(v),.42)
  vertex(x,y,126.8+d-.002*x*x,steel,.92+.09*v,0,1,smooth(y,986,1150))
 })
 loft(q,[[1038,1],[1039,13],[1041,13],[1042,1]],12,([y,w],u,v)=>{
  vertex(11+w*u,y,129+1.8*v,steel,.84,0,1,smooth(y,986,1150))
 })
 for(const s of [-1,1]){
  const foot=s>0?12:40
  // Heel and forefoot both touch y=4, matching the walk solver.
  function shoe([c,l,r,h,t,m],u,v){
   const z=c+l*v,f=smooth(z,0,135)
   const x=105*s+r*u*(.87+.19*f)+3*s*f
   const y=lerp(h,t,f)
   vertex(x,y,z,m,.94+.06*v,foot,foot+1,smooth(z,127,210)*.69)
  }
  loft(q,[[74,0,0,18,4,sole],[74,95,42,18,4,sole],[77,132,52,18,4,sole],
   [77,133,52,29,14,sole],[77,133,52,31,17,welt],[77,130,49,34,20,calf],
   [77,128,49,53,38,calf],[73,125,48,71,48,calf],[67,116,46,84,53,calf],
   [65,111,45,87,54,calf],[60,106,43,90,52,calf],[46,91,40,98,59,calf],
   [35,79,39,102,67,calf],[29,74,38,104,72,calf],[17,61,37,110,81,calf],
   [8,49,36,111,102,calf],[0,39,32,112,111,sole],[0,36,32,153,145,sole],
   [0,0,0,153,145,sole]],36,shoe)
  // Stitched saddle across the instep. Keep the welt separate from the
  // sole profile so both stay curved over the toe through push-off.
  loft(q,[[42,86,41,97,61,sole],[42,87,42,99,63,calf],
   [41,86,42,100,65,calf],[35,80,41,104,70,calf],
   [34,79,41,105,71,calf],[28,74,40,107,75,calf],
   [28,73,39,106,73,sole]],32,(row,u,v)=>{
    const r=[...row]
    if(r[0]===35&&v>.95)r[5]=sole
    if(v<.08){r[1]*=.83;r[2]-=4;r[3]-=8;r[4]-=9}
    shoe(r,u,v)
   })
  loft(q,[[-14,0,0,4,4,sole],[-14,39,38,4,4,sole],[-14,41,39,9,9,sole],[-14,40,39,29,27,calf]],28,shoe)
 }
 return [q]
}


function skirtAndHosiery(id,cut,palette){
 const q={p:[],i:[],b:[],w:[],m:[],d:[],third:[],finish:[]}
 const skirt=palette.push([0x252633,0x25232a,0x342f31][cut],0x191921,0xaf9168,0x493d3f,0x201d22,0x15151a)-6
 const belt=skirt+1,brass=skirt+2,silk=skirt+3,leather=skirt+4,sole=skirt+5
 const smooth=T.MathUtils.smoothstep
 function vertex(x,y,z,color,light,[a,b,t,extra=0]){
  q.p.push(50*x,50*y,50*z);q.m.push(color);q.d.push(175*light)
  q.b.push(a,b);q.w.push(255*t);q.third.push(extra)
  q.finish.push(color===silk?1:color===leather?2:color===brass?3:0)
 }
 // The waistband follows the torso at the hips. Below
 // the seat, each panel follows its own leg with a soft bridge in between.
 function drape(x,y,z){
  if(y>=1024)return [0,1,smooth(y,995,1140)]
  // A longer transition across the lap rounds the crease when seated.
  const front=smooth(z,-100,98)
  const lift=1-smooth(y,802+front*13,993+front*30)
  const left=smooth(x,-68,68)
  return [10,38,lift*(1-left),1-lift]
 }
 const hem=[id===14?818:809,795,822][cut],flare=[id===14?14:8,4,18][cut],hips=201+(id%3-1)*3
 const skirtRows=[
  [hem+8,0,0,.39],[hem,185+flare,101,.55],[hem+3,195+flare,110,.8],
  [hem+7,196+flare,111,.96],[hem+11,196+flare,111,.92],
  [hem+17,196+flare*.86,113,1],[845,197+flare*.54,116,1],
  [855,hips,120,1],[865,hips+.5,123,1],[876,hips+1,126,1],
  [889,hips,131,1],[914,hips-2,134,1],[938,hips-6,134,1],
  [960,hips-13,132,1],[985,hips-24,126,1],[1005,hips-35,119,1],
  [1024,156,111,1],[1036,151,109,.91],[1040,150,109,.97],
  [1042,149,108,.93],[1043,141,102,.79],[1034,123,86,.57]
 ]
 loft(q,skirtRows,56,([y,rx,rz,light],u,v,a)=>{
  const lower=1-smooth(y,hem,936),fold=lower*(cut===2?7.2:id===14?4:1.6)*Math.cos(14*a)
  const round=1-.32*(1-smooth(y,830,1034))
  const curve=t=>Math.sign(t)*Math.pow(Math.abs(t),round)
  const x=(rx+fold)*curve(u)
  const back=bell((y-918)/80)
  const z=(rz+fold+15*(1-smooth(y,840,895)))*curve(v)+4-22*back+back*v*2-9*back*bell(x/32)*Math.min(0,v)
  const seam=bell((Math.abs(u)-.624)/.041)
  vertex(x,y+lower*(fold*.45-9*v*v),z,skirt,light*(1-.08*seam+.021*fold),drape(x,y,z))
 })
 loft(q,[[1017,162,116,.66],[1019,162,117,1],[1032,157,114,1],[1034,155,111,.74]],64,([y,rx,rz,d],u,v)=>{
  const x=rx*u,z=4+rz*v
  vertex(x,y,z,belt,d,drape(x,y,z))
 })
 // Rounded rectangular buckle with a recessed centre, in the belt mesh.
 loft(q,[[11,4,121],[12,5,125],[16,8,125],[17,9,120]],32,([w,h,z],u,v)=>{
  const rect=t=>Math.sign(t)*Math.pow(Math.abs(t),.34)
  const x=w*rect(u),y=1026+h*rect(v)
  vertex(x,y,z,brass,1+.2*v,drape(x,y,z))
 })
 // Semi-sheer hosiery. The thigh ends inside the opaque hem. The knee
 // shares both leg pivots, and the ankle follows the shoe through toe-off.
 const leg=[
  [43,29,32,1,.5],[74,31,37,0,.65],[92,33,37,0,.74],
  [112,32,36,-1,.84],[142,28,33,-2,.92],[166,28,33,-4,1],
  [199,30,36,-6,1],[251,35,42,-9,1],[292,40,47,-12,1],
  [336,45,52,-13,1],[370,46,53,-12,1],[401,45,51,-9,1],
  [435,42,48,-3,.97],[467,42,46,2,.94],[489,44,48,5,.92],
  [508,46,50,7,.94],[524,49,53,7,.96],[542,53,57,9,1],
  [571,59,65,11,1],[608,67,75,12,1],[655,77,85,12,.98],
  [691,82,90,12,.97],[721,85,92,12,.97],[749,86,93,10,.96],
  [769,87,94,8,.95],[789,87,95,6,.91],[806,86,94,3,.94],[828,85,92,1,.87],[841,80,87,0,.77],
  [849,73,79,-2,.63],[856,63,68,-3,.48]
 ]
 for(const s of [-1,1]){
  const thigh=s>0?10:38,shin=thigh+1,foot=shin+1
  loft(q,leg,28,([y,rx,rz,cz,d],u,v)=>{
   const calf=bell((y-354)/79),knee=bell((y-509)/32)
   const x=105*s+u*rx+s*(3*calf-4*knee+3*smooth(y,550,718))
   const z=cz+rz*v+3.6*knee*Math.pow(Math.max(v,0),6)+4.2*calf*u*s
   const skin=y>420?[shin,thigh,smooth(y,441,588)]:[foot,shin,smooth(y,76,136)]
   vertex(x,y,z,silk,d*(.93+.05*v-.09*knee),skin)
  })
  // Low block heel, tapered toe box, welt and curved instep.
  const shoe=[ // centre, length radii, width, heel height, toe height
   [76,0,0,25,4,sole],[76,58,21,25,4,sole],[76,104,36,25,4,sole],
   [76,127,43,25,4,sole],[76,130,44,29,8,sole],[76,130,44,34,12,leather],
   [76,129,44,49,25,leather],[67,121,43,66,37,leather],[49,98,39,79,44,leather],
   [28,73,35,89,51,leather],[10,54,33,92,65,leather],[2,41,30,91,74,leather],
   [2,32,23,86,73,sole],[2,0,0,77,70,sole]
  ]
  function shoePoint([centre,rz,rx,heel,toe,m],u,v){
   const z=centre+rz*v,t=smooth(z,22,135)
   const y=heel+(toe-heel)*t+5*smooth(z,166,204)
   const x=105*s+rx*u*(.85+.23*t)+4*s*t
   vertex(x,y,z,m,.89+.085*v,[foot,foot+1,smooth(z,120,207)*.7])
  }
  loft(q,shoe,36,shoePoint)
  loft(q,[[-13,0,0,4,4,sole],[-13,17,15,4,4,sole],[-13,25,22,4,4,sole],[-13,26,23,9,9,leather],[-13,30,29,37,37,leather]],24,shoePoint)
 }
 return q
}
function uniform(id,cut,palette){
 const top=fittedTop(id,cut,palette)
 return femaleFits.includes(id)?[top,skirtAndHosiery(id,cut,palette)]:[top,...menswear(id,cut,palette)]
}
const rolls=[.32,.62,.84,1]
function armBones(nodes,bones){
 for(const side of ['Left','Right']){
  const fore=nodes[side+'ForeArm']
  for(const [i,u] of [0,...rolls].entries()){
   const b=new T.Bone()
   b.name=side+'Roll'+i
   if(i===0){fore.parent.add(b);b.position.copy(fore.position)}
   else {fore.add(b);b.position.copy(nodes[side+'Hand'].position).multiplyScalar(u)}
   bones.push(b)
  }
 }
}
// One pivot bisects elbow flexion. The others distribute pronation down
// the radius, leaving just the swing and final bend for the hand.
export function poseForearms(j){
 for(const side of ['Left','Right']){
  const hand=j[side+'Hand'],fore=j[side+'ForeArm']
  j[side+'Roll0'].quaternion.identity().slerp(fore.quaternion,.5)
  const {x,w}=hand.quaternion
  const angle=2*Math.atan2(w<0?-x:x,Math.abs(w))
  for(let i=0;i<rolls.length;i++){
   const pivot=j[side+'Roll'+(i+1)],u=rolls[i]
   const a=angle*u*u*(3-2*u)*.5
   pivot.position.copy(hand.position).multiplyScalar(u)
   pivot.quaternion.set(Math.sin(a),0,0,Math.cos(a))
  }
 }
}
const armCache=new Map()
export function officeArms(cut,id){
 const long=cut===1,female=femaleFits.includes(id),key=2*long+Number(female)
 if(armCache.has(key))return armCache.get(key)
 const shape=surface(wardrobe.hands.map((part,i)=>armSurface(part,i,long,female)),[0xffffff])
 shape.setAttribute('knuckle',new T.BufferAttribute(new Float32Array(shape.attributes.position.count),1))
 armCache.set(key,shape)
 return shape
}
function armSurface(src,side,long,female){
 const {p,i,b,w,m,d}=structuredClone(src)
 const s=side?-1:1,elbow=side?36:8,hand=elbow+1,aux=wardrobe.joints.length+side*5
 const smooth=T.MathUtils.smoothstep,lerp=T.MathUtils.lerp
 const edge=new Set(),len=m.length,neighbors=Array.from({length:len},()=>[])
 for(let k=0;k<i.length;k+=3)for(let j=0;j<3;j++){
  const a=i[k+j],c=i[k+(j+1)%3],key=Math.min(a,c)*len+Math.max(a,c)
  if(!edge.delete(key))edge.add(key)
  neighbors[a].push(c)
 }
 const ends=new Set()
 for(const key of edge){ends.add(Math.floor(key/len));ends.add(key%len)}
 const theta=k=>Math.atan2(p[3*k+2],p[3*k+1]-72495)
 const rim=[...ends].sort((a,c)=>theta(a)-theta(c))
 const angles=rim.map(theta)
 function bind(k,a,c,t){
  b[k*2]=a;b[k*2+1]=c;w[k]=Math.round(255*t)
 }
 // The scan has several triangles spanning the thumb all the way to
 // the wrist. Distribute the bend over the first metacarpal and the web.
 const thumb=hand+5
 const contact=m.map((_,k)=>{
  const a=b[2*k],c=b[2*k+1],t=w[k]/255
  return (a>=thumb&&a<thumb+3?1-t:0)+(c>=thumb&&c<thumb+3?t:0)
 })
 for(let k=0;k<len;k++){
  if(ends.has(k)||!neighbors[k].length)continue
  const ring=neighbors[k],share=ring.reduce((sum,n)=>sum+contact[n],0)/ring.length
  if((contact[k]||share)&&b[2*k]<=thumb+2&&(b[2*k]===hand||b[2*k+1]===hand)){
   const x=s*p[k*3]/50,y=p[k*3+1]/50-1453,z=p[k*3+2]/50
   const web=smooth(.83*z-.55*y,13,46)*smooth(x,719,763)
   const t=lerp(lerp(contact[k],share,.7),web,.68)
   if(b[2*k]===thumb+2)bind(k,thumb+2,thumb+1,1-t)
   else if(t>.93&&b[2*k]===thumb+1)bind(k,thumb+1,thumb,(1-t)/.07)
   else bind(k,hand,thumb,t)
  }
  // Fair the original scan at the finger joints before fitting the nails.
  const factor=(female?.53:.36)*smooth(Math.abs(src.p[3*k])/50,708,758)
  for(let c=0;c<3;c++){
   const avg=ring.reduce((sum,n)=>sum+src.p[n*3+c],0)/ring.length
   p[3*k+c]=lerp(src.p[3*k+c],avg,factor)
  }
 }
 // Match the hand scan to an elliptical wrist instead of burying the
 // narrow cut edge inside an unrelated forearm.
 for(let k=0;k<len;k++){
  const x=ends.has(k)?696:s*p[3*k]/50,y=p[3*k+1]/50-1453,z=p[3*k+2]/50
  const angle=theta(k),f=1-smooth(x,708,747)
  if(f>0){
   p[k*3]=s*x*50
   p[k*3+1]=50*(1453+lerp(y,-4.4+18.8*Math.cos(angle),f))
   p[k*3+2]=50*lerp(z,25.0*Math.sin(angle),f)
   bind(k,aux+4,hand,smooth(x,677,746))
  }
  const knuckle=Math.exp(-(((x-806)/11)**2))*Math.max(0,Math.cos((z-3)*.295))
  const back=smooth(y,0,11)
  p[k*3+1]+=50*back*knuckle*(female?.81:1.18)
  if(female){
   const taper=1-smooth(x,746,815)
   p[3*k+1]=72445+(p[3*k+1]-72445)*(1-.095*taper)
   p[3*k+2]*=1-.083*taper
  }
  d[k]=155+5*back+knuckle*6-8*smooth(x,807,867)
 }
 // Millimetres, from inside the sleeve to the flattened distal radius.
 const profile=[[331,44,44,-5,1],[355,45,44,-6,1],[383,44,42,-6,1],
 [405,42,39,-5,1],[422,39,36,-4,1],[441,36,34,-3,1],[453,35,34,-2,0],
 [461,36,34,-2,0],[469,36,34,-2,0],[483,36,35,-3,1],[503,37,36,-3,2],
 [524,36,35,-4,2],[547,34,33,-4,2],[569,31,31,-4,1],[593,27,29,-4,0],
 [615,23,27,-4,0],[636,20.7,25,-4,0],[652,19.4,24.5,-4,0],[665,18.6,24,-4,0],
 [676,18.5,24.5,-4,0],[683,18.5,24.8,-4.1,0],[689,18.7,24.9,-4.3,0]]
 if(!female&&!long){
  profile[0]=[331,49,46,-8,1]
  profile[1]=[355,47,45,-7,1]
  profile.unshift([275,45,43,-6,1],[290,50,47,-7,1],[306,51,48,-8,1],[318,50,47,-8,1])
 }
 const stops=[[387,elbow-1],[461,aux],[535,aux+1],[618,aux+2],[674,aux+3],[696,aux+4]]
 let previous=rim
 for(const [x,ry,rz,cy,cz] of profile.reverse()){
  if(long&&x<676)break
  const size=1+(1-smooth(x,545,667))*(female?-.16-.042*bell((x-352)/65):.063+.049*bell((x-356)/61))-.15*(1-smooth(x,female?331:274,female?358:295))
  const row=[],index=Math.max(1,stops.findIndex(stop=>stop[0]>=x))
  const [lo,l]=stops[index-1],[hi,h]=stops[index]
  for(let j=0;j<angles.length;j++){
   const a=angles[j],u=Math.cos(a),v=Math.sin(a),k=m.length
   const muscle=Math.exp(-(((x-524)/65)**2))*Math.cos(2*a-.75)
   const tendon=Math.exp(-(((x-659)/45)**2))*Math.max(0,u)*Math.cos(5*a)
   const bulge=size+.055*muscle+.034*tendon+.018*Math.cos(3*a+.011*x)*smooth(x,440,521)*(1-smooth(x,602,675))-(female?.088*smooth(x,557,667):0)
   p.push(50*x*s,50*(1453+cy+ry*u*bulge),50*(cz+rz*v*bulge))
   row.push(k);m.push(0);d.push(155+4*u+2*muscle-8*Math.exp(-(((x-461)/14)**2)))
   // Preserve the bisector across the elbow. A smoothstep on both sides
   // of that pivot pinches the skin into a ring at deep flexion.
   const t=T.MathUtils.clamp((x-lo)/(hi-lo),0,1)
   bind(k,l,h,x<=535?lerp(t,smooth(t,0,1),.29):smooth(t,0,1))
  }
  for(let j=0;j<row.length;j++){
   const n=(j+1)%row.length,a=row[j],c=row[n],e=previous[j],f=previous[n]
   if(s===1)i.push(a,c,e,c,f,e)
   else i.push(a,e,c,c,e,f)
  }
  previous=row
 }
 return {p,i,b,w,m,d}
}
export function figure(id,player=false){
 const root=new T.Group(),nodes={},bind={}
 const bones=wardrobe.joints.map(([name,parent,x,y,z])=>{
  const bone=nodes[name]=new T.Bone()
  bone.name=name
  bind[name]=new T.Vector3(x,y,z)
  bone.position.copy(bind[name])
  if(parent)bone.position.sub(bind[parent])
  ;(nodes[parent]||root).add(bone)
  return bone
 })
 // The player interaction solver uses local Y along the middle finger
 // and +Z toward the palm. Preserve office bind positions in that frame.
 if(player)for(const s of [-1,1]){
  const wrist=nodes[(s===1?'Left':'Right')+'Hand']
  const frame=new T.Matrix4().makeBasis(new T.Vector3(0,0,-s),new T.Vector3(s,0,0),new T.Vector3(0,-1,0))
  wrist.quaternion.setFromRotationMatrix(frame)
  const inv=wrist.quaternion.clone().invert()
  for(const digit of wrist.children)digit.traverse(b=>b.position.applyQuaternion(inv))
 }
 if(!player)armBones(nodes,bones)
 root.updateMatrixWorld(true)
 const skeleton=new T.Skeleton(bones)
 const palette=[skinTone(id),shirts[id]]
 if(player)palette.push(0,0,0,0,0,0x2c2d31,0xc6bfb6,0x404351)
 const style=id===1||(!player&&[6,7,13].includes(id))?1:(id+Math.floor(id/3))%3
 const outfit=player?tailoredSuit(wardrobe.outfits[style],palette):uniform(id,style,palette)
 if(player)root.userData.coatVertices=outfit[0].m.length
 for(const [name,parts] of [['Office_Outfit',player?[...outfit,...wardrobe.shoes]:outfit],['Office_Body',wardrobe.hands]]){
  const mat=new T.MeshStandardMaterial({roughness:.81,vertexColors:true,side:T.DoubleSide})
  const arms=!player&&name==='Office_Body'
  if(arms){mat.color.copy(palette[0]);mat.roughness=.6}
  const mesh=new T.SkinnedMesh(arms?officeArms(style,id):surface(parts,palette),mat)
  mesh.name=name
  mesh.bind(skeleton)
  root.add(mesh)
 }
 return root
}

export function officeOutfit(id,cut,color){
 const palette=[skinTone(id),color]
 return surface(uniform(id,cut,palette),palette)
}

// Vertex clustering in bind space keeps the original skeleton, joint weights
// and garment palette. Separate dominant bones prevent fusing adjacent legs.
const distant=new WeakMap()
export function distantUniform(source){
 if(distant.has(source))return distant.get(source)
 const {position,skinIndex,color,finish}=source.attributes
 const cells=new Map(),remap=new Uint32Array(position.count),vertices=[],faces=[]
 for(let i=0;i<position.count;i++){
  const x=Math.round(position.getX(i)*36),y=Math.round(position.getY(i)*36),z=Math.round(position.getZ(i)*36)
  const cell=((skinIndex.getX(i)*160+x+80)*160+y+80)*160+z+80
  const key=cell*32+4*(finish?.getX(i)||0)+Math.floor(color.getX(i)*3)
  let index=cells.get(key)
  if(index==null){index=vertices.length;vertices.push(i);cells.set(key,index)}
  remap[i]=index
 }
 const src=source.index.array
 for(let i=0;i<src.length;i+=3){
  const a=remap[src[i]],b=remap[src[i+1]],c=remap[src[i+2]]
  if(a!==b&&b!==c&&a!==c)faces.push(a,b,c)
 }
 const result=new T.BufferGeometry()
 for(const [key,attr] of Object.entries(source.attributes)){
  if(key==='normal')continue
  const data=new attr.array.constructor(vertices.length*attr.itemSize)
  vertices.forEach((v,i)=>{
   for(let k=0;k<attr.itemSize;k++)data[i*attr.itemSize+k]=attr.array[v*attr.itemSize+k]
  })
  result.setAttribute(key,new T.BufferAttribute(data,attr.itemSize,attr.normalized))
 }
 result.setIndex(faces);result.computeVertexNormals()
 source.addEventListener('dispose',()=>{result.dispose();distant.delete(source)})
 distant.set(source,result)
 return result
}
