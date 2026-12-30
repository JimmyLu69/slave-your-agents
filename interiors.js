import * as T from '/three.module.js'

// The 68F conversation pit has a stepped entrance on its long north side.
// Keep these extents shared by the slab cut, the treads and the actor rig.
const west=6.84,east=11.84,north=-7.34,south=-5.46,depth=.32,tread=.29
const axis=new T.Vector3(0,1,0)
const pi=Math.PI

export function createInteriors({scene,ground,groundBounds,limits,box,mesh,lobbyOak,boards,oak,walnut,brass,graphite,officeStrips,upholstery,clay,sand,shade,station}){
 const levels=[],art=new T.Group(),bar=new T.Group(),pit=new T.Group()
 art.name='North promenade · studios'
 bar.name='Open espresso bar'
 pit.name='Conversation pit'
 scene.add(art,bar)
 ground.add(pit)
 let level=68
 function grade(x,z){
  if(level!==68)return 0
  // The stone threshold is above the timber subfloor, including the lobby.
  if(x>11.5&&x<20.7&&z>5.05&&z<12.95)return .021
  if(x<west||x>east||z<north||z>south)return 0
  // Smooth the eye over each riser while keeping full foot support at rest.
  const ease=(v,at)=>T.MathUtils.smoothstep(v,at-.073,at+.073)
  return -depth*(ease(z,north+.073)+ease(z,north+tread))/2
 }
 const create=(c,r=.76,m=.0)=>new T.MeshStandardMaterial({color:c,roughness:r,metalness:m})
 const claystone=create(0xb56143),chalk=create(0xede7d8),oat=create(0xd4c4a5)
 const lacquer=create(0x29443e,.36),indigo=create(0x314964,.39)
 const bottle=create(0x527160,.22),umber=create(0x714435,.3)
 const amber=new T.MeshBasicMaterial({color:0xffedcc})
 const pale=new T.MeshBasicMaterial({color:0xfff6e7})
 const silk=create(0xdcb97e,.36,.36)
 const greens=[0x294935,0x5a7850,0x74925b].map(c=>new T.MeshStandardMaterial({color:c,side:T.DoubleSide}))
 const leaf=new T.PlaneGeometry(1,1,4,7),lv=leaf.attributes.position
 for(let i=0;i<lv.count;i++){
  const u=lv.getX(i),v=lv.getY(i)+.5
  lv.setXYZ(i,Math.pow(Math.sin(pi*v),.71)*u,v*(1-.21*v),.23*v*v+Math.abs(u)*.16*Math.sin(pi*v))
 }
 leaf.computeVertexNormals()
 const cylinder=new T.CylinderGeometry(1,1,1,24),sphere=new T.SphereGeometry(1,24,14)
 const ring=new T.TorusGeometry(1,.032,6,48)
 const lines=new T.PlaneGeometry(1,1)
 const bulb=new T.MeshStandardMaterial({color:0xffe6bf,emissive:0xffdda4,emissiveIntensity:.65})
 const pot=new T.LatheGeometry([[0,0],[.79,0],[.87,.04],[.99,.16],[1,.89],[.95,.99],[.87,1],[.87,.84],[0,.84]].map(p=>new T.Vector2(...p)),24)
 function room(root){
  const b=(x,y,z,w,h,d,mat,r=0)=>box(x,y,z,w,h,d,mat,r,root)
  const object=(geo,x,y,z,w,h,d,mat)=>{
   const o=mesh(geo,mat,x,y,z,root)
   o.scale.set(w,h,d)
   return o
  }
  function cyl(x,y,z,r,h,mat){return object(cylinder,x,y,z,r,h,r,mat)}
  function ball(x,y,z,r,mat){return object(sphere,x,y,z,r,r,r,mat)}
  function pole(a,b,r,mat){
   const u=new T.Vector3(...a),v=new T.Vector3(...b),q=u.clone().lerp(v,.5)
   const p=cyl(q.x,q.y,q.z,r,u.distanceTo(v),mat)
   p.quaternion.setFromUnitVectors(axis,v.sub(u).normalize())
   return p
  }
  function flora(x,y,z,size,mat,count=30){
   const h=size*1.46
   object(pot,x,y,z,size,h,size,mat)
   cyl(x,y+.852*h,z,size*.874,.034,0x46311f)
   for(let i=0;i<count;i++){
    const a=i*2.4+x,k=i/count
    const length=(1.68+1.13*k+.32*Math.sin(a*5))*size
    const v=object(leaf,x+size*.39*Math.sin(a),y+h*.86,z+size*.39*Math.cos(a),size*(.47+.31*Math.sin(a*3)**2),length,length,greens[i%3])
    v.rotation.set(1.37-k*1.14,a,.19*Math.cos(a),'YXZ')
   }
  }
  function light(x,y,z,r){
   pole([x,3.35,z],[x,y,z],.008,graphite)
   cyl(x,y+r,z,.044,.165,brass)
   ball(x,y,z,r,bulb)
  }
  function shadow(x,y,z,w,d){
   const o=object(lines,x,y,z,w,d,1,shade)
   o.rotation.x=-pi/2
  }
  return {b,cyl,pole,ball,light,flora,shadow,object}
 }
 function obstacle(x,z,w,d,h,lobby=false){
  const a=[x,z,w*.5+.24,d*.5+.24,h]
  limits.push(a)
  if(lobby)groundBounds.push(a)
  return a
 }
 // Batch locally, so the gallery at the north windows can be culled in one
 // pass from the café. Keep each installed set resident across elevator trips.
 function batch(parent){
  const sets=new Map()
  for(const obj of parent.children){
   if(!obj.isMesh||obj.isInstancedMesh||obj.material.transparent)continue
   const id=obj.geometry.id+'-'+obj.material.id
   if(!sets.has(id))sets.set(id,[])
   sets.get(id).push(obj)
  }
  for(const parts of sets.values()){
   if(parts.length<2)continue
   const first=parts[0],group=new T.InstancedMesh(first.geometry,first.material,parts.length)
   parts.forEach((o,i)=>{o.updateMatrix();group.setMatrixAt(i,o.matrix);parent.remove(o)})
   group.receiveShadow=true
   parent.add(group)
  }
 }
 function print(w,h){
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
  return {g:canvas.getContext('2d'),mat:new T.MeshBasicMaterial({map}),map}
 }
 // Split both the structural subfloor and the oak finish at the recess.
 // Use transformed UVs instead of stretching every new board to the full room.
 function floor(x1,x2,z1,z2,m,z0,z1Full,h=0){
  const x=(x1+x2)/2,z=(z1+z2)/2
  const geo=new T.BoxGeometry(x2-x1,.11,z2-z1)
  const p=geo.attributes.position,uv=geo.attributes.uv
  for(let i=0;i<uv.count;i++)uv.setXY(i,(x+p.getX(i)+25)/50,(z1Full-z-p.getZ(i))/(z1Full-z0))
  mesh(geo,m,x,h-.055,z,ground)
 }
 floor(-25,25,-17.4,-9.68,lobbyOak,-17.4,1)
 floor(-25,25,-5.38,1,lobbyOak,-17.4,1)
 for(const [a,b,c,d] of [[-25,25,-9.68,north],[-25,west,north,south],[east,25,north,south],[-25,25,south,-5.38]])floor(a,b,c,d,boards,-9.68,-5.38,.001)
 function conversationPit(){
  const {b,cyl,object,flora,shadow,pole}=room(pit),cx=(west+east)*.5,width=east-west
  // Pinched corners and a convex middle give the throw pillows a sewn edge.
  const pillow=new T.SphereGeometry(1,24,16),points=pillow.attributes.position
  const compress=u=>Math.sign(u)*Math.pow(Math.abs(u),.36)
  for(let j=0;j<points.count;j++){
   const a=compress(points.getX(j)),v=compress(points.getY(j)),w=points.getZ(j)
   const pinch=.83+.17*a*a
   points.setXYZ(j,a*(.82+.18*v*v),v*pinch,compress(w)*(.21+.79*Math.sqrt(Math.abs(w))))
  }
  pillow.computeVertexNormals()
  const moss=sand.clone();moss.color.set(0x486351)
  b(cx,-.378,(north+south)/2,width,.116,south-north,oak)
  for(const x of [east,west])b(x,-.154,(north+south)/2,.027,.326,south-north+.024,walnut)
  b(cx,-.16,south,width,.32,.026,walnut)
  for(let i=0;i<2;i++){
   const z=north+i*tread,y=-.16*i
   if(!i)b(cx,y-.24,z+tread/2,width,.16,tread,walnut)
   b(cx,y-.081,z+.003,width,.162,.018,walnut)
   b(cx,y-.022,z+.014,width-.024,.012,.012,amber)
   b(cx,y-.002,z-.024,width-.024,.008,.034,brass)
  }
  // One continuous plinth with independently stitched seat pads.
  b(cx,-.26,-6.01,4.34,.119,.82,walnut,.027)
  b(cx,-.195,-6.416,4.21,.014,.014,amber)
  shadow(cx,-.318,-6.09,5.48,1.72)
  b(cx,-.075,-6.007,4.24,.25,.9,sand,.067)
  b(cx,.138,-5.642,4.22,.634,.207,sand,.061)
  for(let j=-35;j<=35;j++)b(cx+j*.058,-.074,-6.46,.032,.153,.018,walnut)
  obstacle(cx,-5.995,4.26,.981,.62,true)
  for(const [i,x] of [7.95,9.34,10.73].entries()){
   b(x,.143,-6.088,1.376,.216,.804,upholstery,.092)
   b(x,.152,-6.488,1.247,.005,.004,sand)
   b(x,.427,-5.779,1.37,.517,.272,upholstery,.097).rotation.x=.142
   const sign=i===0?-1:1
   const cushion=object(pillow,x+sign*.469,.403,-6.026,.222,.235,.109,i===1?clay:moss)
   cushion.rotation.set(.283,-sign*.249,-.077*sign)
   station('rest','下沉会客区 · 坐下',x,-6.417,1.08,[x,1.08,-6.206,0,-.045],{atrium:1,seatHeight:.251,lobby:true})
  }
  for(const x of [7.038,11.642]){
   b(x,-.14,-6,.376,.357,1.067,walnut,.031)
   b(x,.054,-6,.391,.053,1.086,oat,.019)
   flora(x,.081,-5.749,.163,chalk,21)
   cyl(x,.093,-6.246,.131,.023,brass)
   obstacle(x,-6.001,.398,1.08,.58,true)
  }
  // Kinetic ribbon suspended from the underside of the south balustrade.
  // Its three arcs leave the sightline to the upper gallery completely open.
  for(let i=0;i<3;i++){
   const x=8.045+1.31*i,z=-6.187+i*.074,y=2.683+.181*Math.sin(i*3.93)
   pole([x,3.486,-5.446],[x,3.486,z],.021,brass)
   pole([x,3.486,z],[x,y,z],.007,graphite)
   const halo=object(ring,x,y,z,.851,.53,.814,silk)
   halo.rotation.set(pi/2+(i-1)*.224,.172,.1)
   const stripe=object(ring,x,y-.023,z,.847,.525,.475,amber)
   stripe.rotation.copy(halo.rotation)
   pole([x-.835,y,z],[x+.835,y,z],.005,brass).quaternion.copy(new T.Quaternion().setFromUnitVectors(axis,new T.Vector3(1,0,0).applyEuler(halo.rotation)))
  }
  batch(pit)
 }

 const ceramic=create(0xede0c8,.26)
 function cafe(){
  const {b,object,cyl,light,flora}=room(bar)
  // The original dispensers, cup tray and their interaction zones remain
  // unobstructed. The additional service wing sits west of both nozzles.
  const x=-6.382
  obstacle(-7.786,4.279,1.196,.787,2.44)
  b(-7.786,.499,4.28,1.196,.98,.75,lacquer,.024)
  b(-7.796,1.009,4.24,1.218,.057,.86,chalk,.013)
  b(x,.504,3.814,3.947,.936,.026,lacquer)
  for(let j=0;j<57;j++)b(-8.333+j*.069,.502,3.792,.036,.933,.028,lacquer)
  b(x,.924,3.778,3.91,.013,.009,amber)
  b(x,.072,3.791,3.94,.106,.019,graphite)
  b(x,1.895,4.71,3.956,1.917,.071,oak)
  b(x,1.908,4.666,3.91,1.89,.047,chalk)
  b(x,2.844,4.272,4.196,.094,1.196,walnut,.031)
  for(let i=0;i<32;i++)b(-8.384+i*.129,2.751,4.26,.072,.124,1.144,oak)
  for(const u of [-8.389,-4.398]){
   b(u,1.823,4.221,.084,1.889,.954,walnut,.019)
   b(u,1.856,3.733,.026,1.807,.025,brass)
   b(u,3.05,4.31,.041,.456,.041,brass)
  }
  // Stacked handmade porcelain splashback.
  for(let i=0;i<22;i++)b(-8.239+i*.176,1.517,4.632,.173,.934,.023,i%5?ceramic:chalk)
  for(let j=1;j<4;j++)b(x,1.047+j*.235,4.617,3.884,.003,.009,oat)
  for(const [v,len] of [[2.349,3.872],[1.564,.939]]){
   const u=v>2?x:-7.746
   b(u,v,4.453,len,.037,.382,walnut,.01)
   b(u,v-.024,4.314,len-.024,.014,.023,amber)
   b(u,v+.074,4.286,len,.011,.012,brass)
   for(const s of [-1,1])b(u+s*(len/2-.012),v+.047,4.286,.014,.077,.015,brass)
   for(let i=0;i<(len>3?7:4);i++){
    const a=u-len/2+.154+i*.208,h=.159+(i%3)*.047
    cyl(a,v+h/2+.019,4.456,.081,h,[chalk,umber,bottle,oat][i%4])
    cyl(a,v+h+.028,4.456,.083,.024,brass)
    b(a,v+.085,4.371,.094,.064,.005,ceramic)
    b(a,v+.092,4.367,.048,.009,.003,graphite)
   }
  }
  flora(-4.798,2.369,4.449,.077,oat)
  flora(-8.059,1.038,4.112,.118,bottle)
  for(const u of [-7.669,-7.416]){
   cyl(u,1.135,4.128,.107,.186,ceramic)
   cyl(u,1.24,4.128,.106,.027,oak)
   cyl(u,1.268,4.128,.029,.031,brass)
  }
  for(const u of [-7.971,-6.412,-4.853])light(u,2.34,3.818,.116)
  // The fascia has its own warm enamel surface. No HUD labels.
  const plate=print(1280,128)
  const g=plate.g
  g.fillStyle='#243834';g.fillRect(0,0,1280,128)
  g.fillStyle='#d0b48d';g.font='500 30px Manrope'
  g.fillText('E S P R E S S O',46,75)
  g.textAlign='right';g.fillText('F I L T E R',1234,75)
  g.fillStyle='#fff4dc';g.font='500 87px Fraunces, Georgia'
  g.textAlign='center';g.fillText('Café',640,93)
  b(x,2.753,3.63,4.181,.433,.103,lacquer,.012)
  object(lines,x,2.754,3.575,4.144,.415,1,plate.mat).rotation.y=pi
  for(const y of [2.547,2.96])b(x,y,3.572,4.145,.011,.015,brass)
  batch(bar)
 }
 const label=print(1280,256)
 const themes=[
  {title:'G A L L E R Y',wall:chalk,accent:brass,ink:'#e9d4af',base:'#30302f'},
  {title:'L I B R A R Y',wall:lacquer,accent:oak,ink:'#d9c8a8',base:'#233733'},
  {title:'S T U D I O',wall:indigo,accent:chalk,ink:'#bdd4ef',base:'#24374a'},
  {title:'A T E L I E R',wall:claystone,accent:brass,ink:'#ffd6a6',base:'#914831'}
 ]
 function drawLabel(f,k){
  const {ink,base,title}=themes[k],g=label.g
  g.fillStyle=base;g.fillRect(0,0,1280,256)
  g.fillStyle=ink;g.textAlign='left';g.font='500 95px Manrope, sans-serif';g.fillText(f.num+'F',43,155,226)
  g.fillRect(301,61,2,141)
  g.font='600 35px Manrope, sans-serif';g.fillText(title,353,85)
  g.fillStyle='#fcf6ea';g.font='500 83px Fraunces, Microsoft YaHei, sans-serif'
  g.fillText(f.name||'Gallery',350,186,886)
  label.map.needsUpdate=true
 }
 const stages=[
  // x, z, width, depth, collision height, in gallery-local metres
  [[-2.32,.12,2.21,.78,2.47],[1.52,.08,2.62,.71,1.45]],
  [[-2.47,.02,2.24,.59,2.65],[.29,-.078,2.6,.371,2.65],[2.73,.23,1.82,.976,1.38]],
  [[-.73,-.077,5.44,.278,2.6],[.58,.38,2.81,.641,.96],[2.784,.03,.529,.632,1.39]],
  [[-2.7,.24,1.19,.94,1.74],[-.32,.08,2.862,.71,1.16],[2.63,.17,1.4,.743,2.76]]
 ]
 const active=Array.from({length:3},()=>obstacle(0,0,0,0,0))
 const anchor=-20,centre=-17.906
 // A loft gallery, a wood library, a design studio and a ceramic atelier
 // have different footprints. They share the window aisle and its exits.
 function gallery(i){
  const root=new T.Group(),theme=themes[i]
  art.add(root);root.position.set(anchor,0,centre)
  const {b,cyl,light,object,flora,shadow}=room(root)
  const wood=i===1?walnut:oak
  const top=i===1?3.22:3.14
  b(0,top,0,7.73,.09,1.3,theme.wall)
  for(const x of [-3.56,3.56])b(x,(top+3.39)/2,0,.044,3.39-top,.044,brass)
  for(let n=0;n<51;n++)b(-3.75+n*.15,top-.085,0,.061,.102,1.21,wood)
  for(const z of [-.579,.579])b(0,top-.145,z,7.61,.016,.029,pale)
  const sx=[1.594,-.49,1.416,-1.584][i]
  for(const x of [sx-1.26,sx+1.26])b(x,top-.24,.532,.012,.29,.012,brass)
  b(sx,2.562,.527,2.97,.62,.082,theme.accent,.015)
  object(lines,sx,2.562,.572,2.921,.584,1,label.mat)
  object(lines,sx,2.562,.482,2.921,.584,1,label.mat).rotation.y=pi
  for(const [x,z,w,d] of stages[i])shadow(x,.006,z,1.5*w,d*1.9)
  function pedestal(x,z,w,h,d,mat){
   b(x,.068,z,w-.124,.132,d-.11,graphite)
   b(x,h/2+.051,z,w,h-.102,d,mat,.028)
   b(x,h-.023,z,w+.014,.041,d+.013,chalk,.014)
   b(x,h-.065,z+d/2+.002,w-.083,.008,.009,brass)
  }
  function bookStack(x,y,z,size=1){
   for(let j=0;j<3;j++){
    const u=x+.016*Math.sin(j),v=y+(.032+j*.057)*size
    const side=.32*size
    b(u,v,z,side,.054*size,.236*size,[theme.wall,oak,umber][j])
    b(u,v,z+.009*size,side-.002,.041*size,.224*size,chalk)
   }
  }
  function vase(x,y,z,r,h,mat){
   const profile=[[0,0],[.49,0],[.69,.025],[.99,.34],[.98,.56],[.79,.7],[.42,.82],[.39,.97],[.414,1],[.31,1],[.291,.83],[.32,.601]]
   const geo=new T.LatheGeometry(new T.SplineCurve(profile.map(p=>new T.Vector2(...p))).getPoints(28),32)
   object(geo,x,y,z,r,h,r,mat)
  }
  if(i===0){
   // A patinated brass knot over travertine, with a bronze shadow line.
   pedestal(-2.32,.12,2.21,.615,.78,oat)
   const knot=new T.TorusKnotGeometry(.519,.096,128,12,2,3)
   object(knot,-2.32,1.469,.12,1,1.057,.68,silk).rotation.z=.541
   cyl(-2.32,.639,.12,.322,.049,graphite)
   pedestal(1.52,.08,2.62,.46,.71,wood)
   flora(.631,.46,.09,.223,chalk)
   for(const [j,h] of [.286,.499,.379].entries())vase(1.258+j*.459,.46,.089,.137,h,[umber,ceramic,bottle][j])
   for(const x of [.25,1.73,2.66])light(x,1.809+.156*Math.cos(x*4),-.089,.111)
  }else if(i===1){
   // Open shelf backs frame the skyline. The lower shelves step forward.
   for(const [k,x] of [-2.47,.29].entries()){
    const [,,w,d]=stages[i][k],z=k?-.078:.02
    for(const s of [-1,1])b(x+s*(w/2-.035),1.356,z,.069,2.71,d,walnut)
    b(x,.49,z,w-.046,.98,d-.036,theme.wall)
    for(let j=0;j<4;j++){
     const y=1+j*.429
     b(x,y,z,w,.039,d,wood)
     b(x,y-.021,z+d*.36,w-.1,.009,.024,amber)
     for(let m=0;m<12;m++){
      const u=x-w*.5+.16+.083*m+((k+j)%2)*.726
      const h=.243+.095*Math.sin(u*14+j)**2
      b(u,y+.024+h/2,z+.02,.069,h,.231,[claystone,chalk,bottle,indigo,oat,umber][(j+m)%6])
      b(u,y+.094,z+.137,.055,.011,.005,brass)
     }
    }
    for(let j=0;j<30;j++)b(x+(j-14.5)*w*.031,.474,z+d*.5,.03,.774,.026,wood)
   }
   flora(-1.83,1.023,.03,.103,chalk,18)
   vase(1.204,1.021,-.034,.122,.336,bottle)
   bookStack(-1.812,1.458,.03,.78)
   pedestal(2.73,.23,1.82,.733,.97,wood)
   bookStack(2.39,.733,.184)
   light(2.51,2.016,.21,.186)
   flora(3.26,.736,.18,.162,bottle)
  }else if(i===2){
   // A relief mural of inlaid concentric discs rather than a flat poster.
   b(-.73,1.255,-.077,5.44,2.51,.193,theme.wall,.077)
   for(const x of [-3.182,-2.987,-2.79,1.695,1.864])b(x,1.242,.034,.044,2.3,.05,chalk)
   for(const [x,y,r,mat] of [[-1.528,1.338,1.015,brass],[-1.523,1.338,.887,indigo],[-1.522,1.33,.66,chalk],[-.664,1.089,.742,oat],[.252,1.26,.843,indigo],[.703,1.642,.472,claystone]]){
    cyl(x,y,.114+x*.029,r,.02,mat).rotation.x=pi/2
   }
   for(let j=0;j<7;j++)object(ring,-.247,1.443,.19,.43+.08*j,.431+.08*j,.167,pale)
   pedestal(.58,.38,2.81,.86,.554,chalk)
   bookStack(1.31,.861,.391)
   vase(-.47,.861,.372,.104,.244,umber)
   flora(2.784,0,.039,.298,chalk)
   light(2.784,2.041,.04,.144)
  }else{
   pedestal(-2.7,.24,1.19,.491,.94,oat)
   flora(-2.7,.491,.24,.328,umber,43)
   pedestal(-.32,.08,2.862,.621,.71,theme.wall)
   for(let k=0;k<35;k++)b(-.32+(k-17)*.074,.321,.443,.042,.42,.036,oak)
   for(let j=0;j<5;j++){
    const h=[.336,.547,.438,.779,.442][j]
    vase(-1.38+j*.519,.621,.046,.166,h,[ceramic,bottle,umber,chalk,indigo][j])
   }
   b(2.63,1.305,.134,1.4,2.61,.438,theme.wall,.084)
   for(let j=0;j<13;j++)b(2.63+(j-6)*.092,1.218,.364,.043,2.27,.112,wood)
   object(ring,2.63,1.36,.475,.494,.497,.359,amber)
   for(const x of [-.48,.05,.63])light(x,1.978+Math.sin(x*5)*.152,.239,.116)
  }
  batch(root)
  return root
 }
 function change(f){
  level=f.num
  const k=level===68?0:1+(level-69)%3
  levels[k]??=gallery(k)
  levels.forEach((group,i)=>group.visible=i===k)
  drawLabel(f,k)
  active.forEach((a,i)=>{
   const stage=stages[k][i]
   if(!stage){a[2]=a[3]=0;return}
   const [x,z,w,d,h]=stage
   a.splice(0,5,anchor+x,centre+z,w*.5+.24,d*.5+.24,h)
  })
 }
 conversationPit()
 cafe()
 change({num:68,name:'总部'})
 return {grade,change}
}
