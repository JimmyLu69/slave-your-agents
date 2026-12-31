import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {chromium} from 'playwright-core'
import {files,modules,types} from './public-assets.mjs'

// Exercise the shipped suit by default. --local tests the optional suit on
// this machine in an isolated page, without an office server or live sessions.
const local=process.argv.includes('--local')
const browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge',headless:true})
try{
 const page=await browser.newPage()
 await page.route('**/*',route=>{
  const path=new URL(route.request().url()).pathname
  if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html data-office-demo="1"></html>'})
  if(modules[path])return route.fulfill({contentType:'text/javascript',
   body:readFileSync('node_modules/three/examples/jsm/'+modules[path],'utf8').replaceAll("from 'three'","from '/three.module.js'")})
  if(local&&path==='/assets/operator.glb')return route.fulfill({contentType:'model/gltf-binary',body:readFileSync('assets/operator.glb')})
  if(!files[path])return route.fulfill({status:404})
  const raw=readFileSync(files[path])
  return route.fulfill({contentType:types[path.split('.').at(-1)]||'text/javascript',body:path==='/rig.js'?raw+'\nexport {reflectedPlayer}':raw})
 })
 await page.goto('http://127.0.0.1/')
 const results=await page.evaluate(async ({fast,local})=>{
  if(local)delete document.documentElement.dataset.officeDemo
  const T=await import('/three.module.js')
  const {loadCast,reflectedPlayer}=await import('/rig.js')
  const {figure}=await import('/wardrobe.js')
  const [,,takes,,optional,boss]=await loadCast()
  if(local&&!optional)throw Error('Local suit unavailable')
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(),drink={third:true}
  const tick=reflectedPlayer(optional||figure(1,true),new T.Mesh(),scene,drink,takes,boss)
  for(const part of ['MI_Face','MI_EyeL','MI_EyeR','M_Brow','M_Hair','M_Shell']){
   if(!boss.mesh.getObjectByName(part)?.isMesh)throw Error('Missing executive mesh '+part)
  }
  const face=boss.mesh.getObjectByName('MI_Face').geometry
  const {position,neckFit}=face.attributes
  let fixed=0,blended=0
  if(!neckFit||neckFit.count!==position.count)throw Error('Incomplete neck binding')
  for(let i=0;i<neckFit.count;i++){
   const t=neckFit.getX(i),shade=neckFit.getY(i)
   if(!(t>=0&&t<=1&&shade>=0&&shade<=1))throw Error('Invalid collar weight')
   if(t>0&&(position.getY(i)>-5||position.getZ(i)>9.4))throw Error('Collar moves facial landmarks')
   if(t>.999)fixed++
   if(t>.05&&t<.95)blended++
  }
  if(fixed<50||blended<50)throw Error('Neck needs both a tucked base and a flexible transition')
  const player=drink.avatar,coat=player.getObjectByName(local?'Wolf3D_Outfit_Top':'Office_Outfit')
  const hands=player.getObjectByName(local?'Wolf3D_Body':'Office_Body')
  const torso=[],tests=[],points=[]
  function collect(mesh,part){
   const p=mesh.geometry.attributes.position,ids=mesh.geometry.index.array,pts=new Map()
   // The deltoid and upper sleeve are sewn into the shoulder. Check the
   // moving elbow, cuff and fingers against the waist and lower panels.
   for(let i=0;i<ids.length;i+=3){
    const a=ids[i],b=ids[i+1],c=ids[i+2]
    const kind=part||(!local&&a>=player.userData.coatVertices?'pants':Math.abs(p.getX(a))>.402?'sleeve':'coat')
    const maxY=Math.max(p.getY(a),p.getY(b),p.getY(c))
    if(kind==='pants'&&maxY<.44)continue
    if(local&&kind==='hand'&&Math.abs(p.getX(a))<.48)continue // exclude torso skin
    if(kind==='coat'&&(Math.min(p.getY(a),p.getY(b),p.getY(c))>1.337||Math.abs(p.getX(a))>.215))continue
    const tri=[a,b,c].map(n=>{
     if(!pts.has(n)){
      const v=new T.Vector3().fromBufferAttribute(p,n)
      pts.set(n,v);points.push({v,mesh,n})
     }
     return pts.get(n)
    })
    ;(kind==='coat'?torso:tests).push({tri,box:new T.Box3(),kind,id:a})
   }
  }
  collect(coat);collect(hands,'hand')
  if(local)collect(player.getObjectByName('Wolf3D_Outfit_Bottom'),'pants')
  const ray=new T.Ray(),hit=new T.Vector3(),delta=new T.Vector3()
  function pierces(a,b){
   for(let i=0;i<3;i++){
    delta.subVectors(a[(i+1)%3],a[i])
    const length=delta.lengthSq()
    if(ray.set(a[i],delta.normalize()).intersectTriangle(...b,false,hit)&&hit.distanceToSquared(a[i])<length)return true
   }
   return false
  }
  // Refit a small tree for the lower jacket on each posed frame.
  function tree(parts){
   const box=new T.Box3()
   if(parts.length<=8)return {box,parts}
   for(const t of parts)box.expandByPoint(t.tri[0])
   const size=box.getSize(new T.Vector3())
   const axis=size.y>Math.max(size.x,size.z)?'y':size.x>size.z?'x':'z'
   parts.sort((a,b)=>a.tri[0][axis]-b.tri[0][axis])
   const mid=parts.length>>1
   return {box,l:tree(parts.slice(0,mid)),r:tree(parts.slice(mid))}
  }
  const root=tree(torso)
  function refit(node){
   if(!node.parts)return node.box.copy(refit(node.l)).union(refit(node.r))
   node.box.makeEmpty()
   for(const t of node.parts)node.box.union(t.box.setFromPoints(t.tri))
   return node.box
  }
  function touch(node,t){
   if(!node.box.intersectsBox(t.box))return false
   if(!node.parts)return touch(node.l,t)||touch(node.r,t)
   for(const other of node.parts)if(other.box.intersectsBox(t.box)&&
    (pierces(t.tri,other.tri)||pierces(other.tri,t.tri)))return true
   return false
  }
  if(!torso.length||['pants','sleeve','hand'].some(kind=>!tests.some(t=>t.kind===kind)))throw Error('Incomplete suit geometry')
  let clock=0
  const report={}
  // Track world-space joint angles as well as mesh contacts. A clean
  // jacket alone will not catch a pelvis drop or a one-frame arm snap.
  const bones=new Map()
  const point=name=>{
   if(!bones.has(name))bones.set(name,player.getObjectByName(name))
   return new T.Vector3().setFromMatrixPosition(bones.get(name).matrixWorld)
  }
  const angle=(side,a,b,c)=>{
   const pivot=point(side+b)
   return T.MathUtils.radToDeg(pivot.clone().sub(point(side+a)).angleTo(point(side+c).sub(pivot)))
  }
  function pose(){
   return {hip:point('Hips').y*1000,limbs:['Left','Right'].map(side=>({
    knee:angle(side,'UpLeg','Leg','Foot'),elbow:angle(side,'Arm','ForeArm','Hand')
   }))}
  }
  for(const [name,speed,side,fps=60] of [['walk',1.62,0],['run',6.8,0],['turn',7.6,.69],['strafe',4.7,1],
   ['reverse',-4,.72],['stop',5,.6],['crouch',1.58,.65],['jump',3.8,.32],['sit',0,0],
   ['sprint',7.6,0],['brake',7.6,.35,30],['switch',7.6,-.92,120],['shift',7.6,0],['idle',0,0]]){
   const n=name==='sit'?2:fast?52:120
   const stat=report[name]={frames:n,pants:0,hand:0,sleeve:0,first:{}}
   const tracking=['walk','run','strafe','sprint','shift'].includes(name)
   const peak=tracking?stat.peak={hip:0,knee:0,elbow:0}:null
   let last=null,planted=null
   for(let i=0;i<n;i++){
    const u=i/n,dt=1/fps,yaw=side?1.36*Math.sin(6.3*i*dt):0
    const transition=name==='switch'||name==='brake'
    const pace=name==='shift'?(u<.32?1.62:u<.71?speed:u<.81?1.62:0):name==='stop'&&u>.41?0:transition?speed*Math.min(1,u*4,(1-u)*5):speed
    const travel=Math.abs(pace)*dt
    Object.assign(drink,{travel,running:pace>3,forward:pace*dt*Math.sqrt(1-side**2),lateral:travel*side,
     crouch:name==='crouch'?Math.min(1,3*u,(1-u)*3):0,jumpFrame:name==='jump'?u*37:null,
     action:name==='sit'?{type:'rest',view:[0,1,0,0],age:1,seatHeight:.45}:null})
    cam.rotation.set(-.075,yaw,0,'YXZ')
    cam.position.add(new T.Vector3(drink.lateral,0,-drink.forward).applyAxisAngle(T.Object3D.DEFAULT_UP,yaw))
    cam.position.y=1.58
    tick(cam,clock+=dt,dt)
    scene.updateMatrixWorld(true)
    if(name==='idle'&&i>=35){
     const feet=[point('LeftFoot'),point('RightFoot')]
     const span=feet[1].z-feet[0].z
     if(span<.11||span>.32||Math.abs(point('Hips').x-cam.position.x)<.025)throw Error('Lost relaxed stance')
     if(Math.abs(point('LeftArm').y-point('RightArm').y)<.008)throw Error('Shoulders locked level '+(point('LeftArm').y-point('RightArm').y))
     planted??=feet
     if(feet.some((p,j)=>p.distanceTo(planted[j])>.002))throw Error('Idle foot drift')
    }
    if(tracking&&(name==='shift'||i>=25)){
     const now=pose()
     if(last){
      peak.hip=Math.max(peak.hip,Math.abs(now.hip-last.hip))
      for(const part of ['knee','elbow'])for(let j=0;j<2;j++)
       peak[part]=Math.max(peak[part],Math.abs(now.limbs[j][part]-last.limbs[j][part]))
     }
     last=now
    }
    for(const {mesh,n,v} of points)mesh.getVertexPosition(n,v)
    refit(root)
    const seen=new Set()
    for(const t of tests){
     if(seen.has(t.kind))continue
     t.box.setFromPoints(t.tri)
     if(!touch(root,t))continue
     seen.add(t.kind);stat[t.kind]++
     stat.first[t.kind]??={frame:i,vertex:t.id,mm:hit.toArray().map(x=>Math.round(x*1000))}
    }
   }
  }
  return report
 },{fast:process.argv.includes('--quick'),local})
 let frames=0
 for(const [name,r] of Object.entries(results)){
  frames+=r.frames
  console.log(name,r.frames,r.pants,r.hand,r.sleeve,JSON.stringify(r.first),r.peak?JSON.stringify(r.peak,(_,v)=>typeof v==='number'?+v.toFixed(2):v):'')
  if(r.peak){
   const {hip,knee,elbow}=r.peak
   assert(hip<21&&knee<24&&elbow<21,name+' joint discontinuity '+JSON.stringify(r.peak))
  }
 }
 assert(Object.values(results).every(r=>!r.pants&&!r.hand&&!r.sleeve),'Player jacket intersection')
 console.log('PASS',frames,'frames, trousers, hands and sleeves clear the jacket')
}finally{await browser.close()}
