// Office character meshes. Rest positions are in 1/50 mm units.
// The uniform, footwear and fittings share one indexed surface.
// All actors share the authored meshes, each actor has an independent skeleton.
import * as T from './three.module.js'
let wardrobe
const colors=[0xe1ab8b,0xf4c7a9,0xe6b090,0xeac3a5,0xe8b596,0xf2c3a7]
export const skinTone=id=>new T.Color(colors[id%colors.length])
export async function loadWardrobe(request=fetch){
 const r=await request('/assets/office-wardrobe.bin')
 if(!r.ok)throw Error('office wardrobe '+r.status)
 wardrobe=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json()
}
function surface(parts,palette){
 const xyz=[],index=[],bones=[],weights=[],rgb=[],finishes=parts.some(q=>q.finish)?[]:null
 const tints=palette.map(c=>new T.Color(c))
 for(const {p,i,b,w,m,d,finish} of parts){
  const offset=xyz.length/3
  for(const v of i)index.push(v+offset)
  for(const x of p)xyz.push(x/50000)
  for(let k=0;k<m.length;k++){
   const c=tints[m[k]],shade=d[k]/175
   rgb.push(c.r*shade,c.g*shade,c.b*shade)
   bones.push(b[2*k],b[2*k+1],0,0)
   weights.push(1-w[k]/255,w[k]/255,0,0)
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
 return geo
}
const shirts=[0xe7e2d7,0xf1ede5,0x29405b,0x773e47,0x83a69b,0x495869,0xabc3d8,0xe4e4df,0xb7aea6,0x546e84,0x653246,0x454c5c,0x7f8469,0xc7ced0,0x373949,0x778ca7]
// Cut in the rest frame of the office skeleton. Fabric panels, lapels,
// waistcoat and shirt are skinned together; the cuffs stop at the wrist.
function tailoredSuit(base,palette){
 const cloth=palette.push(0x303c50,0x263043,0x222c3e,0xf2f2ed,0x131822,0x242e40,0x793042,0xa1937c,0x455063)-9
 const lapel=cloth+1,vest=cloth+2,shirt=cloth+3,button=cloth+4,pants=cloth+5,tie=cloth+6,metal=cloth+7,edge=cloth+8
 const out={p:[],i:[],m:[],b:[],w:[],d:[]}
 const joint=name=>wardrobe.joints.findIndex(j=>j[0]===name)
 const {smoothstep:blend,lerp}=T.MathUtils
 const spine=[1.065,1.16,1.31,1.445]
 function vertex(x,y,z,color,light=1,skin){
  const lo=y<spine[1]?0:y<spine[2]?1:2
  const [a,b,t]=skin||[lo,lo+1,blend(y,spine[lo],spine[lo+1])]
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
 // Height, half width, front and back depths, opening and lapel roll.
 const cut=[
  [.854,.211,.157,.154,.128],[.858,.211,.157,.154,.109],
  [.869,.211,.158,.154,.085],[.887,.209,.159,.153,.064],
  [.91,.206,.16,.151,.051],[.936,.202,.16,.149,.043],
  [.964,.198,.161,.145,.038],[.991,.194,.159,.14,.035],
  [1.02,.189,.156,.136,.033],[1.047,.183,.152,.129,.032],
  [1.075,.178,.149,.123,.031],[1.109,.174,.145,.117,.032,.033],
  [1.145,.17,.144,.112,.034,.043],[1.18,.17,.144,.111,.037,.057],
  [1.22,.175,.146,.111,.041,.071],[1.265,.183,.15,.113,.046,.087],
  [1.31,.193,.154,.116,.052,.105],[1.355,.202,.153,.118,.058,.124],
  [1.397,.209,.148,.115,.063,.139],[1.424,.212,.142,.112,.066,.144],
  [1.441,.214,.134,.108,.068,.12],[1.446,.214,.132,.107,.069,.119],
  [1.454,.213,.128,.104,.069,.148],[1.475,.208,.118,.101,.07,.127],
  [1.494,.19,.108,.095,.07,.107],[1.506,.159,.1,.092,.069,.096],
  [1.518,.128,.093,.087,.067,.086],[1.531,.086,.083,.079,.058,.076],
  [1.544,.074,.075,.072,.049,.065],[1.551,.073,.072,.07,.047,.064]]
 // A flatter chest than an ellipse, with a dart each side of the waist.
 function depth(row,x){
  const [y,w,front]=row,s=x/w
  return Math.sqrt(Math.max(0,1-s*s))*(front+.029*s*s)+
   .005*bell((x-.091)/.056)*bell((y-1.36)/.078)-.0016*bell((x-.093)/.008)*bell((y-1.176)/.11)
 }
 // Rise at the nape and roll down towards the tie. Leave a narrow band
 // of shirt above the jacket all the way round the neck.
 const neckline=(y,z)=>y-blend(y,1.465,1.551)*(.008+.294*z)
 const start=11,columns=44
 const tailRanges=[]
 function stud(x,y,z,size,mat=button,skin){
  panel(6,16,(j,u)=>{
   const a=Math.PI*j/6,t=2*Math.PI*u
   vertex(x+size*Math.sin(a)*Math.cos(t),y+size*Math.sin(a)*Math.sin(t),z+size*.41*Math.cos(a),mat,1+.24*Math.sin(a*2),skin)
  },true)
 }
 for(const side of [-1,1]){
  const first=out.m.length
  panel(cut.length-1,columns,(r,u)=>{
   const row=cut[r],[y,w,,,opening]=row
   const a=Math.asin(opening/w),theta=a+u*(Math.PI-a),v=Math.cos(theta)
   const x=w*Math.sin(theta),vent=.006*(1-blend(y,.854,.988))*blend(u,.9,1)
   const hem=(1-blend(y,.854,.977))*blend(u,.1,.53)
   const z=v>0?depth(row,x):v*(row[3]+.023*(x/w)**2)
   // Shape the back over the shoulder blades, with two waist darts
   // fading out before the split vent. Keep the front lapels untouched.
   const rear=blend(-z,0,.077)
   const dart=bell((u-.773-.019*bell((y-1.19)/.18))/.015)*bell((y-1.192)/.212)
   const blade=bell((x-.104)/.063)*bell((y-1.373)/.108)
   const back=rear*(.009*blade-.0038*dart-.0025*blend(u,.949,1))
   const seam=1-.23*bell((u-.517)/.012)-.31*blend(u,.97,1)-.24*(1-blend(u,0,.053))-.124*dart
   vertex(side*(x+vent),neckline(y,z)+.033*(1-blend(y,.854,1.052))-.009*hem,z-back,cloth,seam*(r===0?.76:1))
  },side<0)
  tailRanges.push([first,first+(columns+1)*(start+1)])
  // The lapel folds back onto the coat. Roll and piped edge are separate
  // from the gorge, keeping a sharp notch at the collar.
  panel(cut.length-start-1,14,(r,u)=>{
   const row=cut[r+start],[y,,,,inner,outer]=row,x=lerp(inner,outer,u)
   const fold=blend(y,1.11,1.32)
   vertex(side*x,neckline(y,depth(row,x)),depth(row,x)+.002+.009*Math.sin(Math.PI*u)*fold+.0025*fold*(1-u),
    u===1?edge:lapel,.78+.29*u+.07*fold)
  },side<0)
  // Waistcoat, shirt, and tie share spine weights even on deep turns.
  for(const layer of ['waistcoat','shirt']){
   const from=layer==='waistcoat'?10:15
   panel(cut.length-from-1,12,(r,u)=>{
    const row=cut[r+from],[y,,,,inner]=row
    const gap=.067*blend(y,1.263,1.526)
    if(layer==='waistcoat'){
     const x=lerp(gap,inner+.013,u)
     vertex(side*x,neckline(y,depth(row,x))-(r===0?.018*blend(x,0,.03):0),depth(row,x)-.003,vest,1-.19*blend(u,.74,1))
    }else{
     const x=(inner+.008)*u
     vertex(side*x,neckline(y,depth(row,x))+.004*blend(y,1.488,1.55),depth(row,x)-.012,shirt,.92-.32*blend(u,.57,1)-.24*bell((y-1.508)/.027))
    }
   },side<0)
  }
  // Turned-down collar points and the stand wrapped around the neck.
  const collar=[[1.451,.05,.051,.127,.127],[1.469,.04,.057,.119,.115],[1.491,.03,.06,.108,.098],
   [1.51,.02,.056,.095,.074],[1.526,.013,.048,.08,.049],[1.532,.01,.053,.068,.035]]
  panel(collar.length-1,12,(r,u)=>{
   const [y,a,b,z0,z1]=collar[r]
   const z=lerp(z0,z1,u)+.006*Math.sin(Math.PI*u)
   vertex(side*lerp(a,b,u),y+.009*u*blend(y,1.492,1.532),z,shirt,.95-.19*u-.23*blend(u,.83,1))
  },side<0)
  // Rounded fold, inside facing and concealed inner edge. The facing
  // extends below the neck so high and low views can't see past the band.
  const band=[[.074,.04,.7],[.069,.022,.86],[.066,.005,.92],[.065,.001,.93],
   [.063,0,.95],[.06,.001,.68],[.058,.004,.54],[.047,.016,.41],[.04,.039,.35]]
  panel(band.length-1,36,(r,u)=>{
   const a=u*Math.PI,[w,drop,shade]=band[r],z=.001+(w+.002)*Math.cos(a)
   vertex(side*w*Math.sin(a),1.554-.32*z-drop,z,shirt,shade)
  },side<0)
  // Follow the shoulder panels round the nape, turning in at the stand.
  panel(5,24,(r,u)=>{
   const [y,w,,back]=cut[r+24]
   const t=u*lerp(.79,.986,r/5),x=w*t
   const base=-Math.sqrt(1-t*t)*(back+.023*t*t)
   const roll=[.001,.006,.008,.007,.004,.001][r]
   const z=base-roll*(1-blend(u,.74,1))
   vertex(side*x,neckline(y,base),z,lapel,[.67,.95,1.09,1.12,1,.78][r])
  },side<0)
  function pocket(lo,hi,rowIndex,height,square){
   panel(5,14,(r,u)=>{
    const x=lerp(lo,hi,u),row=cut[rowIndex],t=r/5
    const y=row[0]+height*t+(x-lo)*.078
    const z=lerp(depth(row,x),depth(cut[rowIndex+1],x),(y-row[0])/(cut[rowIndex+1][0]-row[0]))
    vertex(side*x,y,z+.003+.002*Math.sin(t*Math.PI),r>=4&&square?shirt:cloth,[.45,.82,1.08,1.16,.88,.99][r])
   },side<0)
  }
  pocket(.086,.166,12,.021,false)
  if(side===1)pocket(.112,.184,18,.015,true)
  // A sloping sleeve head and a separate elbow bisector keep the
  // upper sleeve round when the arm bends. The shirt shows 11 mm.
  const arm=joint(side>0?'LeftArm':'RightArm'),elbow=arm+1
  const roll=wardrobe.joints.length+(side>0?0:5)
  const shape=[[.125,.028],[.151,.052],[.174,.063],[.187,.063],[.202,.064],[.217,.066],[.236,.067],
   [.264,.065],[.292,.062],[.332,.059],[.365,.055],[.397,.052],[.421,.05],[.44,.049],
   [.451,.048],[.46,.049],[.475,.048],[.496,.05],[.521,.05],[.555,.047],[.591,.044],
   [.629,.041],[.666,.0395],[.678,.039],[.686,.0385],[.687,.034],[.684,.032],
   [.685,.031],[.696,.031],[.698,.03],[.697,.018]]
  panel(shape.length-1,28,(r,u)=>{
   const [x,rad]=shape[r],a=u*2*Math.PI
   const crease=.0021*Math.cos(x*233+2.5*Math.sin(a))*bell((x-.447)/.054)
   const size=rad*(1+.013*Math.cos(3*a+x*9))+crease
   const skin=x<.28?[3,arm,blend(x,.128,.247)]:x<.461?[arm,roll,blend(x,.388,.461)]:[roll,elbow,blend(x,.461,.534)]
   const drop=.0035*blend(x,.52,.67)-.0045*bell((x-.193)/.044)
   vertex(side*x,1.453+size*Math.sin(a)-drop,size*Math.cos(a),r>=27?shirt:cloth,r===26||r===30?.51:1,skin)
  },side<0)
  for(let i=0;i<3;i++)stud(side*(.644+.013*i),1.47,.036,.0055,button,[elbow,elbow,0])
 }
 for(const r of [11,13,15]){
  const [y,,z]=cut[r]
  stud(0,y,z+.0005,.007)
 }
 for(const r of [12,15]){
  const row=cut[r],x=row[4]+.015
  stud(-x,row[0],depth(row,x)+.004,.0095)
 }
 // A continuous silk blade with a dimple below the knot.
 panel(11,14,(r,u)=>{
  const row=cut[r+15],[y]=row,v=u*2-1
  const x=v*lerp(.029,.012,blend(y,1.285,1.52))
  const rib=.0024*(1-v*v)-.002*bell(v/.23)*bell((y-1.488)/.023)
  vertex(x,y-.011*blend(y,1.45,1.518),depth(row,x)-.006+rib,tie,.79+.16*(1-v*v))
 })
 const knot=[[1.492,.011,.096],[1.494,.011,.104],[1.5,.014,.107],[1.521,.021,.094],[1.53,.019,.084],[1.534,.017,.068]]
 panel(knot.length-1,14,(r,u)=>{
  const [y,w,z]=knot[r],v=u*2-1
  vertex(w*v,y-.002*v*v,z-.006*v*v,tie,.72+.33*u)
 })
 panel(4,12,(r,u)=>{
  const x=.02-.026*u
  vertex(x,1.388+.0009*r,.148-.085*x+.00065*Math.sin(Math.PI*r/4),metal,.78+.2*r)
 })
 out.tailRanges=tailRanges
 out.tailStride=columns+1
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
 const y=legs.p[i+1]/50000,ease=blend(y,.745,1.03)
 legs.p[i]*=1-.138*ease;legs.p[i+2]*=1-.185*ease
 // Transfer the waistband progressively to the pelvis. Preserve the
 // trouser crease below the hip instead of pinning the entire thigh.
 const k=i/3,hold=blend(y,.792,.973)
 if(hold){
  if(legs.b[k*2+1]===0)legs.w[k]+=hold*(255-legs.w[k])
  else if(legs.b[k*2]===0)legs.w[k]*=1-hold
 }
 }
 return [out,legs]
}
export const femaleFits=[0,10,14,15],maleFits=[6,7,1,2,9,11,13]
const bell=x=>Math.exp(-x*x)
// Millimetres in the original T-pose. Back and front ease are independent.
// In particular the side seam stays under the arm as the front curves out.
const bodice=[
 // height     blouse            shirt      (half-width, front, back)
 [1026,144,106,94,  151,111,98],
 [1042,147,107,95,  155,113,99],
 [1056,149,109,96,  156,114,100],
 [1064,154,114,100, 162,120,106],
 [1076,156,116,102, 164,122,108],
 [1091,154,114,100, 162,119,107],
 [1104,152,113,99,  159,118,106],
 [1125,149,112,98,  157,117,105],
 [1150,148,112,98,  157,116,104],
 [1174,149,113,98,  160,117,104],
 [1198,151,115,99,  165,119,105],
 [1220,154,118,100, 171,121,106],
 [1240,157,121,101, 176,123,108],
 [1259,159,126,102, 181,126,110],
 [1276,161,131,103, 185,130,111],
 [1292,163,135,104, 188,134,112],
 [1309,165,138,105, 190,137,113],
 [1326,166,139,105, 191,139,114],
 [1342,167,138,105, 191,140,115],
 [1358,167,136,105, 190,139,115],
 [1377,166,131,104, 189,136,114],
 [1398,167,125,101, 188,131,113],
 [1420,171,117,98,  190,125,110],
 [1441,184,107,95,  200,116,105],
 [1458,185,98,91,   201,106,100],
 [1470,164,88,86,  181,96,94],
 [1480,142,81,82,  155,87,89],
 [1488,125,75,79,  134,81,86],
 [1495,101,69,76,  108,74,82],
 [1501,80,63,74,   85,68,79],
 [1505,70,59,72,   73,63,76]
]
function fittedTop(id,cut,palette){
 const f=femaleFits.includes(id),long=cut===1
 const tailored=f?cut!==2&&id!==14:![9,11].includes(id)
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
  const chest=bell((y-1323)/104),base=row[i]*(1+size*chest)
  const x=base*u,r=Math.abs(x)
  let z=v*row[v>0?i+1:i+2]
  const relief=f?5*bell((y-1325)/78):7*bell((y-1343)/54)*bell((r-88)/51)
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
 const open=tailored&&!tie,neckline=22
 function opening(y){
  return open?Math.max(0,(y-bodice[neckline][0])/85)*(f?24:29):0
 }
 function arc(row,t){
  const gap=Math.asin(opening(row[0])/row[f?1:4])
  return gap+t*(2*Math.PI-2*gap)
 }
 // Keep the edges of each armhole as shared vertices, including when
 // the collar is open. No hidden panels underneath the moving sleeve.
 const links=[]
 const body=bodyGrid()
 function bodyGrid(){
  const grid=[]
  for(let i=0;i<bodice.length;i++){
   const row=bodice[i],ring=[]
   for(let j=0;j<=(open?64:63);j++){
    if(i>18&&i<26&&Math.abs(j%32-16)<6)continue
    const [x,y,z,light]=cloth(row,arc(row,j/64))
    ring[j]=q.m.length
    pt(x,y,z,1,light)
   }
   if(!open)ring[64]=ring[0]
   grid[i]=ring
   if(i)bridge(grid[i-1],ring,false)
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
 if(open){
  // A V opening in the front panels, with a neck insert tapering
  // underneath the portrait. Leave the seam edges tucked inside the shirt.
  const rows=bodice.slice(neckline-1)
  const inset=rows.concat([[1518,36,43],[1535,32,36],[1551,28,31]])
  panel(inset,14,(row,t)=>{
   const y=row[0],u=2*t-1
   if(y>1505){
    pt(row[1]*u,y,row[2]-u*u*9+(f?0:4),0,f?.76:.69)
    return
   }
   const x=u*(opening(y)+7)
   const z=cloth(row,Math.asin(x/row[f?1:4]))[2]
   pt(x,y,z-2.5,0,(f?.91:.83)-.14*smooth(y,1448,1505))
  },false,false)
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
  const rows=bodice.slice(1,open?neckline:26)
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
   if(tie||!i||![5,9,13,17,21,25].includes(i+1))continue
   const [,y,z]=cloth(row,0)
   const below=rows[i-1],above=bodice[i+2]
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
 if(f&&open)q.finish=q.m.map(m=>m===0?4:0)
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
function trousersAndShoes(id,cut,palette){
 const narrow=femaleFits.includes(id)
 const src=wardrobe.outfits[cut]
 const q={p:[],i:[],b:[],w:[],m:[],d:[],finish:[]}
 const cloth=palette.push([0x353946,0x30384a,0x44434a,0x30333a][id%4],id%3===0?0x302523:0x201f25,0xb7aca0,0x15151a,0x59483a)-5
 const calf=cloth+1,steel=cloth+2,sole=cloth+3,welt=cloth+4
 const smooth=T.MathUtils.smoothstep,lerp=T.MathUtils.lerp
 const index=new Int32Array(src.m.length).fill(-1)
 function vertex(x,y,z,m,d,a,b,t){
  // Keep the tucked shirt, waistband and buckle on the same scale.
  // Below the hip, taper about each leg instead of moving the foot pivot.
  if(narrow){
   const waist=smooth(y,885,1020),shoe=1-smooth(y,148,270)
   const axis=105*Math.sign(x)*(1-smooth(y,620,824))
   x-=(x-axis)*(.05*waist+.075*shoe)
   z*=1-.045*waist
  }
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
 return q
}
function uniform(id,cut,palette){
 return [fittedTop(id,cut,palette),trousersAndShoes(id,cut,palette)]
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
 armBones(nodes,bones)
 root.updateMatrixWorld(true)
 const skeleton=new T.Skeleton(bones)
 const palette=[skinTone(id),shirts[id]]
 if(player)palette.push(0,0,0,0,0,0x302b29,0x241e1d,0x493a36)
 const style=id===1||(!player&&[6,7,13].includes(id))?1:(id+Math.floor(id/3))%3
 root.userData.cut=style
 const outfit=player?tailoredSuit(wardrobe.outfits[style],palette):uniform(id,style,palette)
 if(player){
  root.userData.coatVertices=outfit[0].m.length
  root.userData.tailRanges=outfit[0].tailRanges
  root.userData.tailStride=outfit[0].tailStride
 }
 for(const [name,parts] of [['Office_Outfit',player?[...outfit,...wardrobe.shoes]:outfit],['Office_Body',player?wardrobe.hands.map((p,s)=>armSurface(p,s,true,false)):wardrobe.hands]]){
  const mat=new T.MeshStandardMaterial({roughness:.81,vertexColors:true,side:T.DoubleSide})
  const arms=!player&&name==='Office_Body'
  if(arms){mat.color.copy(palette[0]);mat.roughness=.6}
  // The player skin shader already supplies the complexion.
  const surfacePalette=player&&name==='Office_Body'?[0xdec5ba]:palette
  const mesh=new T.SkinnedMesh(arms?officeArms(style,id):surface(parts,surfacePalette),mat)
  mesh.name=name
  mesh.bind(skeleton)
  root.add(mesh)
 }
 return root
}

export function officeOutfit(id,cut,color){
 const palette=[skinTone(id),color||shirts[id]]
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
