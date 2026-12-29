import {tr,canvasSans,typographyKey} from './language.js'
import * as T from '/three.module.js'

// A dedicated express stop above the public directory. As with the roof
// terrace, the private interior lives outside the 100 m public camera frustum.
// It has no staff roster of its own and never changes a session's scope.
export const skyX=-332
export const insidePH=x=>x< -250
export const privateLanding={x:12.12,z:.811}
const X=skyX,pi=Math.PI,ease=T.MathUtils.smootherstep
const carDepth=6.53
export function penthouse({scene,box,mesh,oval,panel,shade,timberMat,stone,carpet,walnut,graphite,brass,inox,station,solid,board}){
 const group=new T.Group(),walls=[],screens=[],cars=[]
 group.name='Private office';group.position.x=X;group.visible=false;scene.add(group)
 const cream=0xf1eae0,ink=0x22352f,saddle=0x985538,sand=0xc7b599,trim=0x484036
 const warm='#fff0cf',flat=new T.PlaneGeometry(1,1),stick=new T.CylinderGeometry(1,1,1,18)
 const part=(x,y,z,w,h,d,c,r=0)=>box(x,y,z,w,h,d,c,r,group)
 const ball=(x,y,z,w,h,d,c)=>oval(x,y,z,w,h,d,c,group)
 const wall=(x,z,w,d,h=4.4,pad=.29)=>walls.push([X+x,z,w/2+pad,d/2+pad,h])
 const tag=(type,name,x,z,range,extra={})=>station(type,name,X+x,z,range,null,extra)
 function round(x,y,z,r,h,c){
  const m=mesh(stick,c,x,y,z,group)
  m.scale.set(r,h,r);return m
 }
 function line(start,end,r,c){
  const a=new T.Vector3(...start),d=new T.Vector3(...end).sub(a)
  const p=a.addScaledVector(d,.5)
  const m=round(p.x,p.y,p.z,r,d.length(),c)
  m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize())
 }
 function plane(x,y,z,w,h,c,parent=group){
  const m=mesh(flat,c,x,y,z,parent)
  m.scale.set(w,h,1);return m
 }
 function shadow(x,z,w,d,y=.015){plane(x,y,z,w,d,shade).rotation.x=-pi/2}
 function finish(base,u,v,tint){
  const m=base.clone()
  for(const k of ['map','normalMap'])if(m[k]){
   m[k]=base[k].clone();m[k].repeat.set(u,v)
  }
  m.color.set(tint)
  return m
 }
 // Merge identical material / geometry combinations. Keep dynamic display
 // textures and sliding doors independent of these static instance batches.
 function batch(parent){
  const bins=new Map()
  for(const m of parent.children){
   if(!m.isMesh||m.material.transparent)continue
   const k=m.geometry.uuid+'/'+m.material.uuid
   if(!bins.has(k))bins.set(k,[])
   bins.get(k).push(m)
  }
  for(const items of bins.values())if(items.length>1){
   const b=new T.InstancedMesh(items[0].geometry,items[0].material,items.length)
   items.forEach((m,i)=>{m.updateMatrix();b.setMatrixAt(i,m.matrix);m.removeFromParent()})
   parent.add(b)
  }
 }
 function car(parent,x,z,high){
  const frame=new T.Group(),leaves=[]
  frame.position.set(x,0,z);parent.add(frame)
  const b=(a,y,c,w,h,d,m,r=0)=>box(a,y,c,w,h,d,m,r,frame)
  b(0,1.295,2.21,2.1,2.59,.114,walnut)
  b(0,.009,1.08,2.08,.023,2.2,stone)
  b(0,2.53,1.1,2.1,.1,2.23,ink)
  b(0,2.47,1.1,1.68,.02,1.81,warm)
  b(0,2.426,1.1,1.59,.044,1.71,cream)
  for(const side of [-1,1]){
   b(side*1.01,1.79,1.09,.089,3.58,2.26,walnut)
   b(side*.785,1.79,0,.508,3.58,.148,ink)
   for(let j=0;j<6;j++)b(side*(.615+j*.071),1.79,-.085,.055,3.58,.037,walnut)
   b(side*.54,1.211,-.063,.05,2.42,.12,brass)
   b(side*.565,1.205,-.114,.012,2.4,.012,warm)
   b(side*.963,.926,1.05,.04,.057,2.05,brass)
   b(side*.931,1.247,2.088,.039,2.49,.031,warm)
   b(side*.657,1.255,2.148,.029,2.49,.024,brass)
   const door=box(side*.266,1.194,.085,.532,2.388,.052,brass,.007,frame)
   const seam=box(0,0,-.028,.014,2.38,.005,trim,0,door)
   seam.position.x=-side*.259
   // Nested leaves remain dynamic.
   const holder=new T.Group();holder.add(door);frame.add(holder)
   leaves.push(holder)
  }
  b(0,2.986,0,1.095,1.19,.145,ink)
  b(0,2.407,-.055,1.14,.048,.123,brass)
  b(.817,1.248,-.122,.195,.327,.036,graphite,.012)
  b(.817,1.3,-.143,.116,.027,.013,warm)
  b(.817,1.209,-.143,.083,.068,.013,brass)
  b(0,.911,2.086,1.82,.053,.064,brass)
  const label=panel(768,240,g=>{
   g.textAlign='center';g.fillStyle='#1c312b';g.fillRect(0,0,768,240)
   g.fillStyle='#fce9be';g.font='500 126px Fraunces';g.fillText('PH',384,134)
   g.font='500 43px Manrope';g.fillText(high?'PRIVATE   /   RETURN':'PRIVATE   /   EXPRESS',384,209)
  })
  label.transparent=false
  for(const [y,d,w] of [[2.839,-.078,1.058],[1.608,2.142,.792]])plane(0,y,d,w,.3125*w,label,frame).rotation.y=pi
  batch(frame)
  cars.push(open=>leaves.forEach((o,i)=>o.position.x=(i?1:-1)*.538*open))
 }
 car(scene,privateLanding.x,2.54,false)
 solid(privateLanding.x,3.615,2.11,2.32,3.58)
 station('privateLift','私人电梯 · 直达老板顶层',privateLanding.x,2.43,2.04,null)
 let built=false,last='',next=0
 const skyGlass=new T.MeshStandardMaterial({color:0xaecce0,opacity:.039,transparent:true,depthWrite:false,roughness:.2})
 function shell(){
  const wood=finish(timberMat,5.7,3.9,0xe3cfbd)
  const ceiling=0xebe9e4
  part(0,-.08,0,21.8,.16,15.72,wood)
  part(0,4.396,0,21.8,.18,15.72,ceiling)
  for(const s of [-1,1]){
   if(s<0)part(0,2.15,s*7.8,21.7,4.31,.021,skyGlass)
   else for(const side of [-1,1])part(5.958*side,2.15,s*7.8,9.765,4.31,.021,skyGlass)
   part(s*10.81,2.15,0,.02,4.31,15.6,skyGlass)
   for(let k=-4;k<=4;k++){
    if(s<0||k)part(k*2.697,2.149,s*7.782,.072,4.3,.125,graphite)
    if(Math.abs(k)<=3)part(s*10.787,2.149,k*2.587,.125,4.3,.072,graphite)
   }
   for(const y of [.079,4.19]){
    part(0,y,s*7.716,21.7,.169,.156,trim)
    part(s*10.73,y,0,.156,.169,15.52,trim)
   }
   part(0,4.105,s*7.41,21.39,.366,.542,cream)
   part(s*10.419,4.105,0,.54,.366,14.31,cream)
   part(0,4.137,s*7.12,20.28,.036,.049,warm)
   part(s*10.126,4.137,0,.049,.036,14.28,warm)
   part(s*9.92,.004,0,.022,.007,13.85,brass)
   part(0,.004,s*6.925,19.86,.007,.022,brass)
   wall(0,s*7.75,21.58,.226);wall(s*10.745,0,.207,15.43)
  }
  for(const s of [-1,1]){
   for(let i=0;i<22;i++)part(s*(4.16+i*.114),4.222,.03,.094,.162,14.28,walnut)
   for(const x of [4.023,6.72]){
    part(x*s,4.256,0,.081,.109,14.31,graphite)
    part(x*s,4.196,0,.036,.018,14.31,warm)
   }
   // The private lift is set into the rear core, leaving open vistas on both sides.
   part(2.346*s,2.152,6.601,2.61,4.299,.27,walnut)
   for(let i=0;i<26;i++)part(s*(1.127+i*.097),2.111,6.439,.063,4.224,.084,walnut)
   for(const y of [.184,3.944])part(2.345*s,y,6.388,2.586,.035,.044,warm)
  }
  part(0,3.906,6.557,2.084,.755,.197,ink)
  part(0,3.939,7.5,2.121,.735,2.122,walnut)
  for(const s of [-1,1])part(s*2.365,2.159,7.786,2.6,4.296,.24,walnut)
  for(const s of [-1,1])part(s*3.615,2.15,7.135,.14,4.3,1.42,walnut)
  wall(0,7.159,7.26,1.65)
  car(group,0,carDepth,true)
  tag('privateLift','私人电梯 · 返回办公区',0,carDepth-.073,1.96)
  const ring=new T.TorusGeometry(1,.014,8,96)
  for(const [x,y,z,r] of [[-.23,3.416,-1.315,1.37],[.49,3.139,-1.244,.926],[6.391,2.937,-2.179,1.16]]){
   const o=mesh(ring,brass,x,y,z,group)
   const v=mesh(ring,warm,x,y-.033,z,group)
   o.scale.set(r,r,2.85);v.scale.set(r,r,1.38)
   o.rotation.x=v.rotation.x=pi/2
   for(let i=0;i<3;i++){
    const a=i*pi*2/3
    round(x+Math.cos(a)*r,(y+4.31)/2,z+Math.sin(a)*r,.007,4.31-y,trim)
   }
  }
 }
 function carpetArea(x,z,w,d,color){
  const mat=finish(carpet,3,2,color);mat.bumpMap=mat.map;mat.bumpScale=.007
  part(x,.007,z,w,.014,d,mat,.005)
  for(const s of [-1,1])for(const offset of [.103,.15]){
   part(x+s*(w/2-offset),.015,z,.012,.001,d-.2,cream)
   part(x,.015,z+s*(d/2-offset),w-.2,.001,.012,cream)
  }
 }
 function planter(x,z,size=1){
  const bowl=new T.LatheGeometry([[0,0],[.24,0],[.286,.132],[.31,.491],[.298,.558],[.276,.569],[.255,.536],[.25,.312]].map(a=>new T.Vector2(...a)),26)
  const pot=mesh(bowl,sand,x,0,z,group);pot.scale.setScalar(size)
  round(x,.514*size,z,.266*size,.023,0x3b2b1d)
  const leaf=new T.SphereGeometry(1,8,5)
  for(let k=0;k<11;k++){
   const a=k*2.4,h=(1.24+.935*(k/10))*size
   const u=x+.34*size*Math.cos(a),v=z+.34*size*Math.sin(a)
   line([x,.36*size,z],[u,h,v],.014*size,0x3d4925)
   for(let i=0;i<20;i++){
    const angle=a+i*2.399963
    const t=i/20
    const b=mesh(leaf,[0x3c542e,0x53703a,0x5b6e38,0x2e4e2a][(i+k)%4],u+.22*size*Math.cos(angle),h-.394*t*size,v+.22*size*Math.sin(angle),group)
    b.scale.set(.072*size,.019*size,.154*size)
    b.rotation.set(.36*Math.cos(angle*2)-.31,pi/2-angle,angle*.12,'YXZ')
   }
  }
  wall(x,z,.87*size,.87*size,2.28*size);shadow(x,z,size*1.64,size*1.54,.016)
 }

 function screen(x,y,z,w,h,desk=false){
  const mat=panel(desk?1024:1664,desk?468:744,()=>{})
  mat.transparent=false
  plane(x,y,z,w,h,mat)
  screens.push({mat,desk})
 }
 function displays(info){
  const tasks=board.all(),projects=board.projects(),working=tasks.filter(t=>t.busy).length
  const waiting=tasks.filter(t=>t.status==='等待确认'||t.approvals?.length).length
  const key=JSON.stringify([typographyKey(),info,working,waiting,board.connected(),projects.map(p=>p.name),tasks.map(t=>[t.project.key,t.status,t.busy,t.provider])])
  if(last===key)return
  last=key
  const names=new Map([...projects,...tasks.map(t=>t.project)].map(p=>[p.key,p.name]))
  const rows=[...names].map(([id,name])=>{
   const list=tasks.filter(t=>t.project.key===id)
   return {name,total:list.length,work:list.filter(t=>t.busy).length}
  }).sort((a,b)=>b.work-a.work||b.total-a.total)
  for(const {mat,desk,caption} of screens){
   const canvas=mat.map.image,g=canvas.getContext('2d')
   if(caption){
    g.fillStyle='#242428';g.fillRect(0,0,464,188)
    g.fillStyle='#f5f5f7';g.font='500 72px '+canvasSans();g.textAlign='center'
    g.fillText(tr(caption),232,120,426)
    mat.map.needsUpdate=true
    continue
   }
   const colors=['#ebe8d9','#dcb37f','#87beff','#bfbfc5']
   const label=(s,x,y,size,color=0,w=1580,raw=false)=>{
    g.font='500 '+size+'px '+canvasSans();g.fillStyle=colors[color];g.fillText(raw?s:tr(s),x,y,Math.min(w,1630-x))
   }
   g.setTransform(canvas.width/1664,0,0,canvas.height/744,0,0)
   g.fillStyle='#191a1f';g.fillRect(0,0,1664,744)
   label(desk?'Office':'Command',69,117,83,0,432)
   label(desk?'公司总览':'公司指挥中心',desk?388:531,108,44,0,734)
   label('PH     /     '+info+' F',1294,106,43,1)
   if(desk){
    for(const [k,[name,value]] of [['全部会话',tasks.length],['执行中',working],['待确认',waiting]].entries()){
     label(name,77+k*503,300,53,3,465)
     label(String(value),70+k*503,534,202,k===2&&waiting?1:0)
    }
   }else{
    for(const [i,[title,value]] of [['Agent',tasks.length],['执行中',working],['待确认',waiting]].entries()){
     label(title,79,242+i*132,43,3,225)
     label(String(value),324,254+i*132,79,i===2&&waiting?1:0)
    }
    label('项目',590,239,35,3)
    label('工作中  /  全部',1346,239,31,3)
    if(!rows.length)label('暂无接入项目',590,359,42)
    rows.slice(0,4).forEach(({name,total,work},i)=>{
     const y=320+i*75
     label(name,590,y,42,0,465,true)
     g.fillStyle='#3b3b40';g.fillRect(1101,y-24,256,12)
     g.fillStyle='#63abff';g.fillRect(1101,y-24,256*work/Math.max(1,total),12)
     label(work+'   /   '+total,1414,y,42)
    })
   }
   g.fillStyle='#48484a';g.fillRect(74,599,1516,2)
   label(board.connected()?'本机已连接':'等待本机连接',78,686,40,board.connected()?2:1)
   label(desk?'O    公司总览        Tab    工作台':'E    查看全部项目',desk?962:1194,686,40)
   mat.map.needsUpdate=true
  }
 }
 function commandWall(){
  const x=-5.86,z=-4.62
  part(x,1.743,z,6.19,3.486,.25,walnut,.081)
  part(x,3.477,z,6.042,.037,.281,brass)
  for(let i=-31;i<=31;i++)part(x+i*.094,1.748,z+.129,.059,3.366,.089,walnut)
  part(x,2.026,z+.188,5.386,2.456,.086,brass,.038)
  part(x,2.026,z+.231,5.377,2.444,.047,graphite,.018)
  screen(x,2.026,z+.259,5.278,2.36)
  part(x,.379,z+.305,6.006,.502,.662,trim,.054)
  part(x,.648,z+.311,6.05,.052,.684,stone,.021)
  part(x,.116,z+.282,5.614,.142,.471,ink)
  for(let i=-3;i<=3;i++)part(x+.844*i,.388,z+.641,.833,.44,.032,walnut,.013)
  part(x,.844,z+.615,3.085,.062,.103,ink,.025)
  for(const s of [-1,1])part(x+1.471*s,.845,z+.665,.062,.022,.015,brass)
  wall(x,z+.246,6.19,.862,3.51)
  shadow(x,z+.32,7.728,1.812)
  tag('annex','公司指挥中心 · 查看所有项目',x,z+.73,3.97,{mode:'overview'})
  for(const [k,mode] of ['finance','cctv'].entries()){
   const a=x+(k?2.38:-2.38)
   part(a,.781,z+.497,.451,.231,.058,graphite,.023).rotation.x=-.42
   const mat=panel(464,188,()=>{})
   screens.push({mat,caption:k?'监控室':'预算'})
   plane(a,.798,z+.535,.417,.173,mat).rotation.x=-.42
   tag('annex',k?'查看实时监控':'查看公司预算',a,z+.775,1.48,{mode})
  }
 }
 function desk(){
  const z=-1.75
  carpetArea(0,z+.44,5.441,4.242,0xa69982)
  shadow(0,z,5.34,2.56,.018)
  part(0,.786,z,3.612,.111,1.316,walnut,.053)
  part(0,.739,z,3.557,.028,1.239,brass,.011)
  for(const s of [-1,1]){
   const x=1.271*s
   part(x,.404,z,.644,.656,1.093,walnut,.063)
   part(x,.076,z,.521,.123,.934,ink,.027)
   for(let j=0;j<3;j++){
    part(x,.198+j*.204,z+.544,.594,.189,.027,walnut,.013)
    part(x,.244+j*.204,z+.559,.136,.012,.017,brass,.004)
   }
  }
  part(0,.845,z+.219,1.892,.009,.716,ink,.004)
  part(0,.865,z-.257,.456,.039,.269,graphite,.015)
  part(0,1.067,z-.309,.081,.433,.061,graphite)
  part(0,1.382,z-.117,1.679,.789,.059,graphite,.026)
  screen(0,1.382,z-.085,1.635,.747,true)
  part(-.078,.859,z+.389,.446,.017,.153,graphite,.005)
  for(let r=0;r<5;r++)for(let i=0;i<16;i++){
   if(!r&&i>4&&i<10)continue
   part(-.279+i*.027,.876,z+.442-r*.027,r===0&&i===4?.156:.024,.017,.024,i===15&&r===2?saddle:cream,.002)
  }
  ball(.282,.865,z+.415,.036,.022,.061,cream)
  // A desk microphone and its live broadcast action are on the same side.
  round(1.27,.868,z+.226,.115,.051,ink)
  round(1.27,.98,z+.226,.017,.203,brass)
  part(1.27,1.132,z+.229,.105,.226,.103,ink,.046).rotation.x=-.237
  for(const s of [-1,1])part(1.27+.069*s,1.099,z+.225,.013,.146,.019,brass)
  part(1.27,1.029,z+.225,.144,.018,.022,brass)
  part(1.27,1.09,z+.292,.052,.01,.012,'#e3b972')
  tag('radio','桌面麦克风 · 全员广播',1.284,z+.514,1.564)
  // Articulated brass task lamp.
  round(-1.313,.866,z,.128,.043,brass)
  line([-1.313,.863,z],[-1.601,1.282,z],.016,brass)
  line([-1.601,1.282,z],[-1.13,1.727,z],.016,brass)
  ball(-1.601,1.282,z,.038,.038,.038,ink)
  ball(-1.083,1.659,z,.172,.118,.151,ink).rotation.z=.55
  ball(-1.054,1.612,z,.163,.088,.144,warm).rotation.z=.55
  for(let i=0;i<4;i++)part(-1.255,.854+i*.029,z+.388,.301,.029,.211,[sand,saddle,cream,ink][i],.006).rotation.y=i*.136
  wall(0,z,3.619,1.294,1.773,.32)
  const a=z+1.311
  round(0,.225,a,.041,.358,inox)
  for(let k=0;k<5;k++){
   const theta=k*pi*.4
   const x=.35*Math.sin(theta),v=a+.35*Math.cos(theta)
   line([0,.126,a],[x,.089,v],.025,inox)
   ball(x,.069,v,.047,.053,.045,graphite)
  }
  part(0,.432,a,.708,.133,.622,saddle,.062)
  part(0,.886,a+.339,.704,.945,.136,saddle,.067).rotation.x=.094
  for(let i=0;i<7;i++)part(0,.554+i*.114,a+.282+i*.01,.662,.13,.099,saddle,.048)
  for(const s of [-1,1]){
   part(.343*s,.553,a,.034,.298,.231,brass)
   part(.343*s,.696,a,.057,.063,.443,saddle,.024)
  }
  shadow(0,a,1.746,1.543,.019)
  wall(0,a+.07,.697,.769,1.366)
  station('rest','老板座椅 · 坐下管理所有 Agent',X,a+.197,1.52,[X,1.314,a+.046,0,-.092],{seatHeight:.475,commandSeat:true})
 }
 function lounge(){
  const x=6.409,z=-3.88
  carpetArea(x,z+1.678,5.26,5.211,0xd1bfa4)
  shadow(x,z,5.523,1.86,.017)
  part(x,.169,z,3.847,.19,.961,trim,.07)
  part(x,.277,z,4.052,.248,1.097,cream,.114)
  for(let i=-1;i<=1;i++){
   const u=x+1.211*i
   part(u,.462,z+.145,1.209,.188,.798,cream,.093)
   part(u,.776,z-.312,1.207,.777,.334,cream,.164).rotation.x=-.146
   station('rest','全景会客区 · 坐下',X+u,z+.49,1.46,[X+u,1.381,z+.184,pi,-.092],{seatHeight:.552,atrium:-1})
  }
  for(const s of [-1,1]){
   part(x+s*1.939,.545,z,.247,.56,1.084,cream,.118)
   const q=part(x+s*1.554,.802,z+.045,.475,.48,.246,s===1?ink:saddle,.119)
   q.rotation.set(-.26,s*.47,.12*s)
  }
  wall(x,z,4.07,1.11,1.21)
  for(const [a,b,r,h,m] of [[x-.328,z+2.408,.635,.409,stone],[x+.79,z+2.225,.406,.322,walnut]]){
   round(a,h/2,b,r*.656,h-.02,walnut)
   round(a,h,b,r,.072,m);wall(a,b,r*1.94,r*1.94,h+.04)
   shadow(a,b,2.953*r,2.835*r,.017)
  }
  for(let i=0;i<3;i++)part(x-.473,.465+i*.041,z+2.443,.38,.04,.284,[saddle,sand,ink][i],.006).rotation.y=i*.23
  ball(x-.076,.537,z+2.197,.096,.126,.096,sand)
  for(const s of [-1,1]){
   const u=x+1.235*s,v=z+3.981
   part(u,.278,v,1.143,.374,.971,saddle,.183)
   part(u,.663,v+.366,1.134,.624,.28,saddle,.135).rotation.x=.13
   part(u,.447,v-.093,.895,.157,.642,saddle,.074)
   for(const k of [-1,1])part(u+.483*k,.566,v,.181,.332,.867,saddle,.087)
   wall(u,v,1.146,1.01,1.065);shadow(u,v,1.92,1.812,.019)
   station('rest','会客椅 · 坐下',X+u,v-.49,1.24,[X+u,1.351,v-.126,0,-.04],{seatHeight:.528,atrium:1})
  }
 }

 function furnish(){
  if(built)return
  built=true
  shell();desk();commandWall();lounge()
  for(const [x,z,s] of [[-9.55,-5.21,1.06],[9.131,-4.565,1.256],[4.938,5.631,.921],[-4.577,5.829,.824]])planter(x,z,s)
  // A stone plinth and brass sculpture balance the library opposite the sofa.
  part(-6.282,.582,2.541,1.419,1.164,.945,stone,.071)
  part(-6.282,1.18,2.541,1.262,.035,.843,trim,.009)
  wall(-6.282,2.541,1.712,1.112,2.84)
  shadow(-6.282,2.541,2.55,1.75)
  const sculpture=new T.TorusKnotGeometry(.52,.119,116,14,2,3)
  mesh(sculpture,brass,-6.282,2.082,2.541,group).rotation.set(.51,.48,.33)
  batch(group)
 }
 function tick(t,view,num){
  group.visible=insidePH(view.position.x)
  if(!group.visible||t<next)return
  furnish()
  next=t+.75
  displays(num)
 }
 function free(x,z){
  return Math.abs(x-X)<10.48&&Math.abs(z)<7.43&&!walls.some(([a,b,w,d])=>Math.abs(x-a)<w&&Math.abs(z-b)<d)
 }
 function ride(high,seconds,view,num){
  const upstairs=high?seconds>1.92:seconds<=1.92
  const x=upstairs?X:privateLanding.x,z=upstairs?carDepth:2.54
  const enter=ease(seconds,.36,1.29),leave=ease(seconds,3.061,4.123)
  const open=ease(seconds,0,.41)-ease(seconds,1.245,1.742)+ease(seconds,2.677,3.081)-ease(seconds,4.094,4.538)
  if(upstairs&&!built){furnish();displays(num)}
  group.visible=upstairs
  for(const doors of cars)doors(open)
  const gap=upstairs?1.356:2.54-privateLanding.z
  view.position.set(x,1.574+.029*Math.sin(enter*pi)-.024*Math.sin(leave*pi),z-gap+(enter-leave)*(gap+1.265))
  view.rotation.set(-.026-.073*leave,pi*(1-ease(seconds,1.323,2.902)),0,'YXZ')
  return seconds>4.55
 }
 function close(high){
  group.visible=high
  if(high)furnish()
  for(const doors of cars)doors(0)
  return high?[X,carDepth-1.36]:[privateLanding.x,privateLanding.z]
 }
 return {free,ride,close,tick,walls,root:group}
}
