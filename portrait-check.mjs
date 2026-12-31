import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdtemp,rm,mkdir,writeFile} from 'node:fs/promises'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {spawn} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const free=createServer().listen(0,'127.0.0.1')
await once(free,'listening')
const port=free.address().port
free.close()
const tmp=await mkdtemp(join(tmpdir(),'office-portrait-'))
const dirs=['Maple','Harbor'].map(name=>join(tmp,name))
for(const dir of dirs)await mkdir(dir)
const server=spawn(process.execPath,['fixture.mjs',...dirs.map(path=>'--project='+path)],{env:{...process.env,SYA_PORT:port,SYA_ACTIVITY:'off'},windowsHide:true})
let browser
try{
 await once(server.stdout,'data')
 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 const p=await browser.newPage({viewport:{width:1440,height:940}})
 p.setDefaultTimeout(18000)
 const errors=[]
 p.on('console',msg=>{
  if(msg.type()==='error'&&/Shader Error|VALIDATE_STATUS|GL_INVALID_OPERATION/.test(msg.text()))errors.push(msg.text().slice(0,2300))
 })
 p.on('pageerror',e=>{console.log(e.stack?.slice(0,300));errors.push(e)})
 p.on('response',r=>{if(r.status()>=400)console.log(r.status(),r.url())})
 await p.route('**/room.js',async r=>{
  const res=await r.fetch()
  await r.fulfill({response:res,body:(await res.text()).replace('taskBoard=taskPanel(data=>{','window.qa={T,pool,renderer,drink,cam,drawRig,scene,pause(){cancelAnimationFrame(frameHandle)}};taskBoard=taskPanel(data=>{')})
 })
 await p.route('**/rig.js',async r=>{
  const res=await r.fetch()
  await r.fulfill({response:res,body:(await res.text()).replace('const head=boss.mesh','window.qaLids=boss.blink;const head=boss.mesh').replace('alex.visible=!!drink.hasLead','alex.visible=true').replace('staff.update(t,dt,cam)','if(window.qa){Object.assign(window.qa,{pose,b,legs,takes,gait,locomotion,balance,rest,desk:desks[14],serveArm,cup,poseForearms});return}')})
 })
 await p.goto('http://127.0.0.1:'+port+'/')
 const ready=()=>p.waitForFunction(()=>window.qa&&document.querySelector('#workspace').options.length===2,null,{timeout:60000})
 await ready()

 // Run only the display rig. No connected session is needed or controlled.
 const {frames,results}=await p.evaluate(gallery=>{
  const {T,renderer,scene,cam,drawRig}=qa,actor=drawRig.actor,head=actor.userData.lip.mesh
  qa.pause()
  const v=(...xyz)=>new T.Vector3(...xyz)
  const view=new T.PerspectiveCamera(31,1,.004,65),frames={}
  renderer.setPixelRatio(1)
  renderer.setSize(640,640)
  if(gallery){
   const cast=new Map()
   const ids=new Set(),preserved=[],metrics=[],mensFeatures=[]
   const men=new Set(qa.pool.filter(m=>!m.female).map(m=>m.actor))
   men.add(actor)
   for(const a of [actor,...qa.pool.map(m=>m.actor)]){
    const face=a.userData.lip.mesh
    const p=face.geometry.attributes.position
    const values=[]
    // Ignore glasses, colour, hairstyle and temples. Compare only facial geometry.
    for(let i=0;i<p.count;i++){
     const ref=face.geometry.attributes.restFace
     if(Math.abs(ref.getX(i))>44||ref.getZ(i)<70||ref.getY(i)>25||ref.getY(i)<-90)continue
     values.push(Math.round(p.getX(i)*2),Math.round(p.getY(i)*2),Math.round(p.getZ(i)*2))
    }
    if(values.length<250)throw Error('Missing facial landmarks')
    ids.add(values.join(','))
    const key=face.name.slice(-2)
    if(face.userData.preserved)preserved.push(key)
    // Measure in the same eye-centred space as the scan registration.
    // Use the original landmarks to avoid sampling a different feature
    // when, for example, the jaw was shortened or a nose was lifted.
    if(!face.userData.preserved){
     const ref=face.geometry.attributes.restFace
     const patch=(r,h,axis,side=0,tip=false)=>{
      const values=[]
      for(let k=0;k<p.count;k++){
       const x=ref.getX(k),y=ref.getY(k)
       if(ref.getZ(k)<61||side*x<0||Math.abs(Math.abs(x)-r)>4||Math.abs(y-h)>4)continue
       values.push(Math.abs(p.getComponent(k,axis)))
      }
      if(!values.length)throw Error('Missing surface on '+key)
      // The nose patch includes interior nostril vertices. Only measure the outer tip.
      return tip?Math.max(...values):values.sort((a,b)=>a-b)[Math.floor(values.length/2)]
     }
     const eye=patch(31,0,2)
     const depth=[patch(31,0,0,-1)+patch(31,0,0,1),patch(0,-34,2,0,true)-eye,patch(0,-63,2)-eye,patch(0,-86,2)-eye]
     // Regression bounds in model millimetres for this rig, not estimates of
     // human anatomy. Catch protruding lips, splayed eyes and sunken jaws.
     const [spacing,nose,lips,chin]=depth
     if(!(spacing>55&&spacing<65&&nose>16&&nose<27&&lips>5&&lips<13&&chin>3&&chin<14&&nose-lips>7))
      throw Error('Check face profile '+key+' '+JSON.stringify(depth))
     metrics.push({key,depth})
     if(men.has(a)){
      // Measure where the same nasal and lip landmarks moved, without
      // including hair, skin tone, glasses or different viewing angles.
      const widthAt=(x,y)=>patch(x,y,0,-1)+patch(x,y,0,1)
      mensFeatures.push({
       key,alar:widthAt(16,-38),mouth:widthAt(21,-64),bridge:patch(0,-12,2)-eye,
       lipHeight:patch(4,-70,1)-patch(4,-59,1)
      })
     }
    }
    cast.set(key,a)
   }
   if(cast.size!==60||ids.size!==60||preserved.sort().join()!=='01,32')
    throw Error('Unexpected roster '+JSON.stringify([cast.size,ids.size,preserved]))
   const sample=['01','21','34','42','11','32','05','38']
   const close=document.createElement('canvas'),detail=close.getContext('2d')
   close.width=1800;close.height=1200
   const motion=document.createElement('canvas'),eyes=motion.getContext('2d')
   motion.width=1600;motion.height=360
   const angles=document.createElement('canvas'),review=angles.getContext('2d')
   angles.width=1440;angles.height=480
   const examples=['04','14','34','42','05','16','35','38']
   const extremes=['06','07','17','22','45','46','56','58']
   const panel=document.createElement('canvas')
   panel.width=1728;panel.height=864
   const edges=panel.cloneNode(),extra=edges.getContext('2d')
   const complexion=document.createElement('canvas'),closeups=complexion.getContext('2d',{willReadFrequently:true})
   const detailChecks=[],cornerChecks=[],contour={}
   const probe=document.createElement('canvas'),pixels=probe.getContext('2d',{willReadFrequently:true})
   probe.width=probe.height=320
   complexion.width=3*540;complexion.height=2*540
   const lids=document.createElement('canvas'),lidViews=lids.getContext('2d',{willReadFrequently:true})
   lids.width=2*800;lids.height=8*210
   const paired=document.createElement('canvas'),frontView=paired.getContext('2d')
   paired.width=2*540;paired.height=540
   const skinExamples=['14','06','01','05','11','32']
   const hairline=panel.cloneNode(),edgesView=hairline.getContext('2d')
   const hairSheet=panel.cloneNode(),hairReview=hairSheet.getContext('2d')
   const overview=document.createElement('canvas'),summary=overview.getContext('2d')
   overview.width=1440;overview.height=720
   const profiles=overview.cloneNode(),side=profiles.getContext('2d')
   const stage=new T.Scene()
   stage.background=new T.Color(0x787e83)
   scene.traverse(o=>{if(o.isDirectionalLight||o.isHemisphereLight||o.isAmbientLight)stage.add(o.clone())})
   const sheet=document.createElement('canvas'),ctx=sheet.getContext('2d')
   const team=document.createElement('canvas'),portraits=team.getContext('2d')
   team.width=1800;team.height=300*Math.ceil(cast.size/6)
   const eyeBuffer=document.createElement('canvas'),failures=[]
   eyeBuffer.width=320*4;eyeBuffer.height=28
   const eyeContext=eyeBuffer.getContext('2d',{willReadFrequently:true})
   // Compare actual projected canthi after mesh, vertex and eyelid deformations.
   // A separate aperture pass excludes eyeliner, lashes, brows and hair.
   const inclinations=[],openings=[],silhouettes=[]
   const roster=document.createElement('canvas'),cards=roster.getContext('2d')
   const directory=document.createElement('canvas'),grid=directory.getContext('2d')
   directory.width=6*300;directory.height=10*360
   roster.width=450*4;roster.height=540*3
   const still=document.createElement('canvas'),sampleView=still.getContext('2d',{willReadFrequently:true})
   still.width=still.height=540
   const lineup=document.createElement('canvas'),rowView=lineup.getContext('2d')
   lineup.width=360*5;lineup.height=100*12
   const featureIDs=['14','21','38','57']
   const feature=document.createElement('canvas'),fronts=feature.getContext('2d')
   feature.width=4*450;feature.height=540
   const oblique=roster.cloneNode(),turns=oblique.getContext('2d')
   // Match a neutral front view to an oblique and a near-profile view.
   // Leave room for the crown even on the taller, brushed-up cuts.
   const menSheet=document.createElement('canvas'),menView=menSheet.getContext('2d')
   menSheet.width=4*360;menSheet.height=8*410
   const eyeSheet=document.createElement('canvas'),eyeView=eyeSheet.getContext('2d')
   eyeSheet.width=4*600;eyeSheet.height=8*214
   const staffViews=document.createElement('canvas'),staffView=staffViews.getContext('2d')
   staffViews.width=4*432;staffViews.height=8*432
   const conversation=staffViews.cloneNode(),talk=conversation.getContext('2d')
   conversation.height=864
   const eyeChecks=[]
   const sides=document.createElement('canvas'),sidesView=sides.getContext('2d')
   sides.width=6*360;sides.height=4*410
   const examplesMen=document.createElement('canvas'),selected=examplesMen.getContext('2d')
   examplesMen.width=4*360;examplesMen.height=2*410
   const sampleMen=['02','03','08','16','20','28','41','54']
   let manIndex=0
   const turnIDs=['06','07','12','14','17','21','23','40','47','51','53','57']
   const maskStage=new T.Scene(),aperture=new Uint8Array(360*100*4)
   function measureCorners(face,view,name){
    const material=face.material.clone()
    material.onBeforeCompile=shader=>{
     face.material.onBeforeCompile(shader)
     shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
      'gl_FragColor=vec4(vec3(wet),1.);return;')
    }
    const eyes=new T.Mesh(face.geometry,material)
    eyes.matrixAutoUpdate=false;eyes.matrix.copy(face.matrixWorld)
    maskStage.add(eyes)
    renderer.render(maskStage,view)
    maskStage.remove(eyes)
    material.dispose()
    // WebGL rows start at the bottom, so a higher outer corner gives a positive rise.
    const gl=renderer.getContext()
    gl.readPixels(0,0,360,100,gl.RGBA,gl.UNSIGNED_BYTE,aperture)
    for(const sign of [-1,1]){
     const columns=[]
     let height=0,area=0
     for(let i=0;i<180;i++){
      const x=sign<0?179-i:180+i
      let weight=0,ySum=0
      for(let y=0;y<100;y++){
       const w=aperture[4*(y*360+x)]
       ySum+=w*y;weight+=w
      }
      height=Math.max(height,weight/255);area+=weight/255
      if(weight>120)columns.push(ySum/weight)
     }
     // Guard both squinting and excessive opening. Units are projected pixels
     // in the fixed 360 x 100 mask above, measured separately for each eye.
     if(columns.length<82||columns.length>118||height<29||height>41||area<1910||area>3090)
      throw Error('Eye opening outside range '+JSON.stringify({name,sign,width:columns.length,height,area}))
     const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length
     openings.push([name,columns.length,+height.toFixed(2),Math.round(area)])
     const rise=mean(columns.slice(-5))-mean(columns.slice(0,5))
     inclinations.push([name,sign,+(Math.atan2(rise,columns.length-5)*180/Math.PI).toFixed(2)])
    }
   }
   const size=320
   sheet.width=6*size;sheet.height=3*size*Math.ceil(cast.size/6)
   renderer.setSize(size,size)
   for(const [i,[name,a]] of Array.from(cast).sort().entries()){
    a.userData.style({frames:'off'})
    a.userData.detail(.55,2)
    const root=a.userData.portrait,face=a.userData.lip.mesh
    // Inspect the registered heads with their own collar and glasses.
    stage.add(a)
    a.visible=true;a.rotation.set(0,0,0);a.position.set(0,0,0)
    a.updateMatrixWorld(true)
    // Lower both upper arms from the bind pose for the contact sheet.
    for(const side of ['Left','Right']){
     const find=part=>a.getObjectByName('mixamorig'+side+part)||a.getObjectByName(side+part)
     const arm=find('Arm'),elbow=find('ForeArm')
     if(!arm||!elbow)throw Error('Missing arm on '+name)
     const axis=elbow.getWorldPosition(v()).sub(arm.getWorldPosition(v())).normalize()
     const turn=new T.Quaternion().setFromUnitVectors(axis,v(side==='Left'?.18:-.18,-1,.1).normalize())
     const parent=arm.parent.getWorldQuaternion(new T.Quaternion())
     arm.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent))
    }
    a.updateMatrixWorld(true)
    const center=face.getWorldPosition(v())
    const cell=sample.indexOf(name)
    const angle=cell>=0?[.39,.06,-.39,.06,-.39,.06,.39,-.39][cell]:.04
    view.position.copy(center).add(v(Math.sin(angle)*.791,.024,Math.cos(angle)*.791))
    view.lookAt(center.clone().add(v(0,-.046,0)))
    a.userData.style({frames:'off'})
    for(let n=0;n<27;n++)face.userData.animate(n/60,true,.7,{},view)
    renderer.setSize(360,360)
    renderer.render(stage,view)
    if(cell>=0)summary.drawImage(renderer.domElement,360*(cell%4),360*Math.floor(cell/4))
    portraits.drawImage(renderer.domElement,(i%6)*300,Math.floor(i/6)*300,300,300)
    if(men.has(a)){
     // Show the live eye-contact pose together with the neck and collar.
     const turn=[-.34,.18,-.07,.39][manIndex%4]
     view.position.copy(center).add(v(.643*Math.sin(turn),.014,.643*Math.cos(turn)))
     view.lookAt(center.clone().add(v(0,-.027,.015)))
     for(let n=27;n<41||n<64&&face.userData.gaze.blink>.01;n++)
      face.userData.animate(n/60,true,.64,{},view)
     renderer.setSize(432,432)
     renderer.render(stage,view)
     const x=manIndex%4*432,y=Math.floor(manIndex/4)*432
     staffView.drawImage(renderer.domElement,x,y)
     staffView.fillStyle='#fff';staffView.font='600 19px sans-serif'
     staffView.fillText(name,x+14,y+28)
     const sample=sampleMen.indexOf(name)
     if(sample!==-1)talk.drawImage(staffViews,x,y,432,432,(sample%4)*432,Math.floor(sample/4)*432,432,432)
     renderer.setSize(360,360)
    }
    portraits.font='600 15px sans-serif'
    portraits.fillStyle='#fff'
    portraits.fillText(name,(i%6)*300+11,Math.floor(i/6)*300+23)
    const focus=['11','32','05','38','21','34'].indexOf(name)
    if(focus>=0){
     // Repeat the reported three-quarter angle at close range.
     const yaw=focus===1||focus===3?0:-.39
     view.position.copy(center).add(v(.54*Math.sin(yaw),.012,.54*Math.cos(yaw)))
     view.lookAt(center.clone().add(v(0,-.023,0)))
     for(let n=27;n<45;n++)face.userData.animate(n/60,true,.54,{},view)
     renderer.setSize(600,600)
     renderer.render(stage,view)
     detail.drawImage(renderer.domElement,600*(focus%3),600*Math.floor(focus/3))
     if(name==='11')frames.employee11=renderer.domElement.toDataURL('image/jpeg',.98).split(',')[1]
     if(focus===0||focus===4){
      view.position.copy(center).add(v(0,.008,.48))
      view.lookAt(center)
      renderer.setSize(800,800)
      const uniform=a.userData.lip.look,prev=uniform.clone()
      // Exercise the same input limits as the live gaze controller.
      for(const [j,[yaw,blink]] of [[0,0],[-.36,0],[.36,0],[0,1]].entries()){
       uniform.set(blink,yaw,0,.03)
       renderer.render(stage,view)
       eyes.drawImage(renderer.domElement,192,308,416,184,j*400,focus*45,400,177)
      }
      uniform.copy(prev)
      // Compare both eyes in screen space, including the mirrored head.
      // Dark iris centres have to travel together and vanish under closed lids.
      for(const left of [43,264]){
       const dark=[]
       for(let j=0;j<4;j++){
        const {data}=eyes.getImageData(400*j+left,focus*45+76,94,40)
        let mass=0,sum=0
        for(let k=0;k<data.length;k+=4){
         const weight=Math.max(0,93-data[k])
         sum+=weight*((k/4)%94)
         mass+=weight
        }
        dark.push({x:sum/Math.max(1,mass),mass})
       }
       if(!(dark[1].x>dark[0].x+3&&dark[2].x<dark[0].x-3&&dark[3].mass<dark[0].mass*.55))
        throw Error('Gaze or blink regression for '+name+': '+JSON.stringify(dark))
      }
     }
     renderer.setSize(360,360)
    }
    if(cell>=0){
     view.position.copy(center).add(v(.78,.018,.12))
     view.lookAt(center.clone().add(v(0,-.046,0)))
     renderer.render(stage,view)
     side.drawImage(renderer.domElement,360*(cell%4),360*Math.floor(cell/4))
    }
    const group=extremes.includes(name)?extremes:examples
    const slot=group.indexOf(name)
    if(slot>=0){
     const preview=group===examples?panel.getContext('2d'):extra
     const yaw=slot%2?.41:-.41
     view.position.copy(center).add(v(.61*Math.sin(yaw),.008,.61*Math.cos(yaw)))
     view.lookAt(center.clone().add(v(0,-.026,0)))
     for(let n=0;n<25;n++)face.userData.animate(1+n/60,false,.61,{glance:1},view)
     // Advance past a blink so that the comparison includes both eyes.
     for(let n=25;n<52&&face.userData.gaze.blink>.01;n++)
      face.userData.animate(1+n/60,false,.61,{glance:1},view)
     renderer.setSize(432,432)
     renderer.render(stage,view)
     preview.drawImage(renderer.domElement,432*(slot%4),432*Math.floor(slot/4))
     preview.fillStyle='#fff'
     preview.font='600 18px sans-serif'
     preview.fillText(name,432*(slot%4)+16,432*Math.floor(slot/4)+30)
    }
    if(name==='11'){
     renderer.setSize(480,480)
     for(const [column,yaw] of [0,-.39,1.42].entries()){
      view.position.copy(center).add(v(.62*Math.sin(yaw),.006,.62*Math.cos(yaw)))
      view.lookAt(center.clone().add(v(0,-.035,0)))
      for(let n=0;n<24;n++)face.userData.animate(1+column*.4+n/60,false,.62,{glance:1},view)
      renderer.render(stage,view)
      review.drawImage(renderer.domElement,column*480,0)
      if(column===1){
       a.userData.style({frames:'on'})
       renderer.render(stage,view)
       frames.employee11Frames=renderer.domElement.toDataURL('image/jpeg',.98).split(',')[1]
       a.userData.style({frames:'off'})
      }
     }
     frames.angles=angles.toDataURL('image/jpeg',.98).split(',')[1]
    }
    renderer.setSize(size,size)
    stage.remove(a)
    stage.add(root)
    root.position.set(0,0,0);root.quaternion.identity();root.scale.setScalar(1)
    for(const range of [16,6,2.9,.6]){
     face.userData.animate(-range,false,range)
     const {position,normal,scalp,hairEdge}=face.geometry.attributes
     if(hairEdge?.count!==position.count||hairEdge.itemSize!==2||!hairEdge.array.every(Number.isFinite))
      throw Error('Invalid registered hairline for '+name)
     if(!scalp||scalp.count!==position.count)throw Error('Missing scalp mask for '+name)
     for(const mesh of face.children){
      if(mesh.name==='Temple strands'){
       const {index,drawRange}=mesh.geometry
       const fringe=mesh.userData.fringeCount
       if(range===.6){
        const {uv,position}=mesh.geometry.attributes
        let left=0,right=0
        for(let i=0;i<uv.count;i++)if(uv.getY(i)>=4&&position.getY(i)<23){
         if(position.getX(i)<0)left++
         else right++
        }
        if(!left||!right)throw Error('Missing temple locks for '+name)
       }
       if(!(fringe>0&&fringe<index.count&&fringe%3===0))throw Error('Missing hair guides for '+name)
       if(drawRange.count!==(range<2.45?Infinity:fringe))throw Error('Incorrect strand budget for '+name)
      }
      if(mesh.visible!==(range<8||mesh.name==='Swept knot')||!mesh.geometry.attributes.uv||!mesh.geometry.attributes.position.array.every(Number.isFinite))throw Error('Invalid hair LOD for '+name)
     }
     if(!position.array.every(Number.isFinite)||normal.count!==position.count)throw Error(name+' invalid at '+range)
     const lip=a.userData.lip.point
     // The coarse mesh can span the entire mouth with one triangle.
     // Measure distance to the surface rather than the closest vertex.
     const tri=new T.Triangle(),point=v(),indices=face.geometry.index.array
     let gap=Infinity
     for(let k=0;k<indices.length;k+=3){
      const a=indices[k],b=indices[k+1],c=indices[k+2]
      if(position.getY(a)>-25||position.getZ(a)<40)continue
      tri.a.fromBufferAttribute(position,a);tri.b.fromBufferAttribute(position,b);tri.c.fromBufferAttribute(position,c)
      if(tri.getArea()<1e-7)continue
      gap=Math.min(gap,tri.closestPointToPoint(lip,point).distanceTo(lip))
     }
     if(!Number.isFinite(gap)||gap>9)throw Error(name+' lip detached at '+range+' by '+gap+' mm')
    }
    for(let n=0;n<32;n++)face.userData.animate(n/60,true,.6,{}, {position:v(0,.112,.7)})
    // Inspect a still, unmirrored camera in head space. Mirrored portraits
    // reverse the yaw direction, so compare against their actual local X axis.
    const gaze=a.userData.lip.look
    const sign=Math.sign(face.scale.x)
    const centerY=face.position.y
    view.position.set(0,centerY,.48)
    view.lookAt(0,centerY,0)
    for(const [step,[yaw,blink]] of [[0,0],[-.36,0],[.36,0],[0,1]].entries()){
     gaze.set(blink,sign*yaw,0,.03)
     renderer.render(stage,view)
     eyeContext.drawImage(renderer.domElement,0,146,320,28,step*320,0,320,28)
    }
    for(const start of [89,179]){
     const samples=[]
     for(let step=0;step<4;step++){
      const {data}=eyeContext.getImageData(step*320+start,4,52,20)
      let mass=0,x=0
      for(let pixel=0;pixel<data.length;pixel+=4){
       const dark=Math.max(0,93-data[pixel])
       mass+=dark
       x+=dark*((pixel/4)%52)
      }
      samples.push({center:x/Math.max(1,mass),mass})
     }
     const [middle,left,right,closed]=samples
     if(!(middle.center>left.center+1.25&&right.center>middle.center+1.25&&closed.mass<middle.mass*.57))
      failures.push({name,start,samples})
    }
    gaze.set(0,0,0,.03)
    for(const [j,yaw] of [0,.79,1.54].entries()){
     view.position.set(.601*Math.sin(yaw),.106,.601*Math.cos(yaw))
     view.lookAt(0,.102,0)
     renderer.render(stage,view)
     ctx.drawImage(renderer.domElement,(i%6)*size,(Math.floor(i/6)*3+j)*size)
    }
    view.position.set(0,centerY,.336)
    view.lookAt(0,centerY,.084)
    view.setViewOffset(500,500,70,190,360,100)
    renderer.setSize(360,100)
    renderer.render(stage,view)
    const sx=(i%5)*360,sy=Math.floor(i/5)*100
    rowView.drawImage(renderer.domElement,sx,sy)
    rowView.font='600 13px sans-serif'
    rowView.fillStyle='#fff'
    rowView.fillText(name,sx+6,sy+17)
    measureCorners(face,view,name)
    if(men.has(a)){
     const [,lw,lh]=openings.at(-2),[,rw,rh]=openings.at(-1)
     if(Math.abs(lw-rw)>3||Math.abs(lh-rh)>1.6)
      throw Error('Asymmetric eyes '+name+' '+JSON.stringify([lw,rw,lh,rh]))
     eyeChecks.push({width:(lw+rw)/2,height:(lh+rh)/2,ratio:(lh+rh)/(lw+rw)})
     view.setViewOffset(750,750,75,229,600,214)
     renderer.setSize(600,214)
     renderer.render(stage,view)
     const x=manIndex%4*600,y=Math.floor(manIndex/4)*214
     eyeView.drawImage(renderer.domElement,x,y)
     eyeView.fillStyle='white';eyeView.font='600 21px sans-serif'
     eyeView.fillText(name,x+14,y+30)
    }
    view.clearViewOffset()
    // Use a neutral, unoccluded view at identical scale across the roster.
    view.position.set(0,centerY+.002,.482)
    view.lookAt(0,centerY-.014,.085)
    renderer.setSize(540,540)
    renderer.render(stage,view)
    sampleView.drawImage(renderer.domElement,0,0)
    const tx=i%4*450,ty=Math.floor(i%12/4)*540
    cards.drawImage(still,45,0,450,540,tx,ty,450,540)
    cards.fillStyle='#fff';cards.font='600 21px sans-serif'
    cards.fillText(name,tx+14,ty+32)
    const featureIndex=featureIDs.indexOf(name)
    if(featureIndex!==-1)fronts.drawImage(roster,tx,ty,450,540,featureIndex*450,0,450,540)
    grid.drawImage(roster,tx,ty,450,540,i%6*300,Math.floor(i/6)*360,300,360)
    if(i%12===11)frames['roster-'+(i-10)+'-'+(i+1)]=roster.toDataURL('image/jpeg',.98).split(',')[1]
    if(men.has(a)){
     const card=(ctx,x,y)=>{
      ctx.drawImage(renderer.domElement,33,2,474,536,x,y,360,410)
      ctx.fillStyle='#fff';ctx.font='600 19px sans-serif'
      ctx.fillText(name,x+13,y+27)
     }
     const j=manIndex++,featured=sampleMen.indexOf(name)
     for(const [k,yaw] of [0,.69,1.43].entries()){
      view.position.set(.531*Math.sin(yaw),centerY+.003,.531*Math.cos(yaw))
      view.lookAt(0,centerY-.008,.018)
      renderer.render(stage,view)
      card(sidesView,(j%2*3+k)*360,Math.floor(j%8/2)*410)
      if(k===0){
       card(menView,j%4*360,Math.floor(j/4)*410)
       if(featured>=0)card(selected,featured%4*360,Math.floor(featured/4)*410)
      }
     }
     if(j%8===7)frames['men-'+(j-6)+'-'+(j+1)]=sides.toDataURL('image/jpeg',.98).split(',')[1]
     view.position.set(0,centerY+.002,.482)
     view.lookAt(0,centerY-.014,.085)
    }
    // Compare the visible skin and hair silhouettes in the same lighting.
    // Five-row averages avoid aliasing at the hairline and lip corners.
    const rgba=sampleView.getImageData(0,0,540,540).data
    function widths(y){
     let skin=0,hair=0
     for(let j=y-2;j<=y+2;j++){
      for(let x=0;x<540;x++){
       const k=(j*540+x)*4
       if(rgba[k]>140&&rgba[k]-rgba[k+2]>20)skin++
       if(rgba[k]<92)hair++
      }
     }
     return {skin:Math.round(skin/5),total:Math.round((skin+hair)/5)}
    }
    const cheek=widths(290),nose=widths(350),mouth=widths(375),jaw=widths(415)
    silhouettes.push({name,temple:widths(210),cheek,nose,mouth,jaw})
    // Broad and narrow jaws both taper. Hair is measured separately so a
    // flared lock cannot hide an unchanged or widening lower cheek.
    if(!(cheek.skin>nose.skin&&nose.skin>mouth.skin&&mouth.skin>jaw.skin&&
     mouth.skin>cheek.skin*.70&&mouth.skin<cheek.skin*.905&&jaw.skin>cheek.skin*.60&&
     mouth.total<cheek.total*1.03&&jaw.total<cheek.total*1.04))
     throw Error('Check face and hair contour '+JSON.stringify(silhouettes.at(-1)))
    if(face.userData.preserved){
     // Isolate the two original scans for detailed motion checks.
     const col=name==='01'?0:800
     frontView.drawImage(still,col?540:0,0)
     if(name==='01'){
      const sheet=document.createElement('canvas'),context=sheet.getContext('2d')
      sheet.width=540*3;sheet.height=540
      context.drawImage(still,0,0)
      Object.assign(contour,{cheek,nose,mouth,jaw})
      if(!(cheek.skin>nose.skin&&nose.skin>mouth.skin&&mouth.skin>jaw.skin&&
       mouth.skin>cheek.skin*.78&&mouth.skin<cheek.skin*.92&&jaw.skin>cheek.skin*.62&&
       mouth.total<cheek.total*1.03&&jaw.total<mouth.total))
       throw Error('Check 01 jaw and hair contour '+JSON.stringify(contour))
      for(const [i,angle] of [.71,1.54].entries()){
       view.position.set(.482*Math.sin(angle),centerY+.002,.482*Math.cos(angle))
       view.lookAt(0,centerY-.014,.02)
       renderer.render(stage,view)
       context.drawImage(renderer.domElement,540*(1+i),0)
      }
      frames.contour=sheet.toDataURL('image/jpeg',.99).split(',')[1]
     }
     renderer.setSize(800,800)
     for(const [index,[yaw,pitch,blink,angle]] of [[0,0,0,0],[-.36,0,0,0],[.36,0,0,0],[0,-.25,0,0],[0,.22,0,0],[0,0,.51,0],[0,0,1,0],[.23,0,0,.47]].entries()){
      view.position.set(.24*Math.sin(angle),centerY+.005,.084+.24*Math.cos(angle))
      view.lookAt(0,centerY,.084)
      gaze.set(blink,sign*yaw,pitch,.03)
      renderer.render(stage,view)
      lidViews.drawImage(renderer.domElement,0,280,800,210,col,index*210,800,210)
     }
     // At equal pitch the two canthi of each eye must remain stationary.
     // Compare the corner skin and margin outside the moving iris footprint.
     const ends=name==='01'?[149,296,504,651]:[141,303,497,659]
     for(const end of ends){
      const sample=row=>lidViews.getImageData(col+end-6,row*210+93,12,58).data
      const neutral=sample(0)
      let peak=0
      for(const row of [1,2]){
       const glance=sample(row)
       let delta=0
       for(let j=1;j<neutral.length;j+=4)delta+=Math.abs(neutral[j]-glance[j])
       peak=Math.max(peak,4*delta/neutral.length)
      }
      cornerChecks.push([name,end,+peak.toFixed(2)])
      if(peak>3)throw Error('Eye corner drift '+JSON.stringify(cornerChecks.at(-1)))
     }
     gaze.set(0,0,0,.03)
    }
    const turnIndex=turnIDs.indexOf(name)
    if(turnIndex!==-1){
     const angle=.57*(turnIndex%2?-1:1)
     view.position.set(.482*Math.sin(angle),centerY+.002,.482*Math.cos(angle))
     view.lookAt(0,centerY-.014,.055)
     renderer.setSize(540,540)
     renderer.render(stage,view)
     const x=turnIndex%4*450,y=Math.floor(turnIndex/4)*540
     turns.drawImage(renderer.domElement,45,0,450,540,x,y,450,540)
     turns.fillStyle='#fff';turns.font='600 21px sans-serif';turns.fillText(name,x+14,y+32)
    }
    renderer.setSize(size,size)
    // Matched close-ups include the two preserved faces and each brow line,
    // the outer eye, cheek and nose at the same distance across revisions.
    const skinSlot=skinExamples.indexOf(name)
    if(skinSlot!==-1){
     const yaw=[.12,-.48,.31,-.16,.51,-.27][skinSlot]
     const focus=v(Math.sign(yaw)*.029,.106,.084)
     view.position.copy(focus).add(v(.154*Math.sin(yaw),.006,.154*Math.cos(yaw)))
     view.lookAt(focus)
     renderer.setSize(540,540)
     renderer.render(stage,view)
     const col=540*(skinSlot%3),row=540*Math.floor(skinSlot/3)
     closeups.drawImage(renderer.domElement,col,row)
     // Contrast on fixed brow and cheek patches. Exclude lashes and hair.
     function variation(x,y,w,h){
      const a=closeups.getImageData(col+x,row+y,w,h).data
      let sum=0
      for(let k=w*4+1;k<a.length;k+=4)sum+=Math.abs(a[k]-a[k-w*4])
      return sum/(w*(h-1))
     }
     const brow=variation(175,70,145,80),cheek=variation(202,330,128,108)
     // Sub-pixel camera shift at conversation distance, with gaze frozen.
     renderer.setSize(size,size)
     view.position.set(0,.115,.69)
     view.lookAt(0,.11,0)
     const sample=()=>{
      renderer.render(stage,view)
      pixels.drawImage(renderer.domElement,0,0)
      return pixels.getImageData(118,133,84,62).data
     }
     const first=sample()
     view.setViewOffset(size,size,.25,.125,size,size)
     const second=sample()
     view.clearViewOffset()
     let delta=0
     for(let i=1;i<first.length;i+=4)delta+=Math.abs(first[i]-second[i])
     const change=4*delta/first.length
     detailChecks.push([name,...[brow,cheek,change].map(n=>+n.toFixed(2))])
     if(brow<3||cheek<.85||cheek>4.5||change>6)throw Error('Portrait detail '+JSON.stringify(detailChecks.at(-1)))
    }
    // Oblique views expose seams at the part, ears, crown and nape.
    if(examples.includes(name)){
     const j=examples.indexOf(name),yaw=[.67,1.31,2.84,2.26,-.65,1.25,2.7,-2.15][j]
     renderer.setSize(432,432)
     view.position.set(.358*Math.sin(yaw),.314,.358*Math.cos(yaw))
     view.lookAt(0,.167,0)
     renderer.render(stage,view)
     hairReview.drawImage(renderer.domElement,(j%4)*432,Math.floor(j/4)*432)
     // Keep the temples and the hair/skin boundary large enough to inspect.
     const side=[-.38,.26,.92,-.8,-1.21,.96,.36,-.77][j]
     const focus=v(.062*Math.sin(side),[.155,.172,.151,.15,.125,.14,.16,.144][j],.082*Math.cos(side))
     view.position.copy(focus).add(v(.228*Math.sin(side),.025,.228*Math.cos(side)))
     view.lookAt(focus)
     renderer.render(stage,view)
     edgesView.drawImage(renderer.domElement,(j%4)*432,Math.floor(j/4)*432)
     renderer.setSize(size,size)
    }
    stage.remove(root)
   }
   inclinations.sort((a,b)=>a[2]-b[2])
   const anglesDeg={min:inclinations[0],max:inclinations.at(-1),
    mean:+(inclinations.reduce((sum,x)=>sum+x[2],0)/inclinations.length).toFixed(2),
    original01:inclinations.filter(x=>x[0]==='01').map(x=>x[2]),original32:inclinations.filter(x=>x[0]==='32').map(x=>x[2])}
   // Bounds for this frontal camera and our neutral lid profiles, in degrees.
   // Check both tails as well as a systematic bias across the whole roster.
   if(Math.abs(anglesDeg.mean)>.85||inclinations.some(([name,,deg])=>Math.abs(deg)>(preserved.includes(name)?1.4:2.65)))
    throw Error('Eye inclination outside neutral range '+JSON.stringify(anglesDeg))
   frames.directory=directory.toDataURL('image/jpeg',.97).split(',')[1]
   if(manIndex!==32)throw Error('Missing staff views '+manIndex)
   const spread={}
   for(const key of ['alar','mouth','bridge','lipHeight']){
    const numbers=mensFeatures.map(m=>m[key])
    spread[key]=+(Math.max(...numbers)-Math.min(...numbers)).toFixed(2)
   }
   if(!(spread.alar>4&&spread.mouth>6&&spread.bridge>2&&spread.lipHeight>2))
    throw Error('Male feature variety lost '+JSON.stringify(spread))
   for(const key of ['width','height','ratio']){
    const values=eyeChecks.map(eyes=>eyes[key])
    spread[key]=+(Math.max(...values)-Math.min(...values)).toFixed(3)
   }
   if(spread.height<5||spread.width<12||spread.ratio<.078)
    throw Error('Eye shapes converged '+JSON.stringify(spread))
   frames.conversation=conversation.toDataURL('image/jpeg',.98).split(',')[1]
   frames.staff=staffViews.toDataURL('image/jpeg',.98).split(',')[1]
   frames.men=menSheet.toDataURL('image/jpeg',.98).split(',')[1]
   frames['male-eyes']=eyeSheet.toDataURL('image/jpeg',.98).split(',')[1]
   frames.selected=examplesMen.toDataURL('image/jpeg',.98).split(',')[1]
   frames.feature=feature.toDataURL('image/jpeg',.99).split(',')[1]
   frames.turns=oblique.toDataURL('image/jpeg',.98).split(',')[1]
   frames.lineup=lineup.toDataURL('image/jpeg',.98).split(',')[1]
   frames.paired=paired.toDataURL('image/jpeg',.98).split(',')[1]
   frames.lids=lids.toDataURL('image/jpeg',.99).split(',')[1]
   frames.complexion=complexion.toDataURL('image/jpeg',.99).split(',')[1]
   frames.hairline=hairline.toDataURL('image/jpeg',.98).split(',')[1]
   frames.hair=hairSheet.toDataURL('image/jpeg',.98).split(',')[1]
   frames.details=edges.toDataURL('image/jpeg',.98).split(',')[1]
   frames.portraits=panel.toDataURL('image/jpeg',.98).split(',')[1]
   frames.profiles=profiles.toDataURL('image/jpeg',.97).split(',')[1]
   frames.eyes=motion.toDataURL('image/jpeg',.98).split(',')[1]
   frames.close=close.toDataURL('image/jpeg',.98).split(',')[1]
   frames.overview=overview.toDataURL('image/jpeg',.97).split(',')[1]
   frames.team=team.toDataURL('image/jpeg',.97).split(',')[1]
   frames[gallery]=sheet.toDataURL('image/jpeg',.97).split(',')[1]
   if(failures.length)throw Error('Eye motion check: '+failures.length+' failures '+JSON.stringify(failures.slice(0,4)))
   const ranges=['eyeSpacing','nose','lips','chin'].map((label,axis)=>{
    const ordered=metrics.slice().sort((a,b)=>a.depth[axis]-b.depth[axis])
    return [label,[ordered[0],ordered.at(-1)].map(entry=>entry.key+' / '+entry.depth[axis].toFixed(1))]
   })
   return {frames,results:{silhouettes,openings,contour,anglesDeg,detailChecks,cornerChecks,heads:cast.size,distinct:ids.size,preserved,eyes:cast.size*2,mm:Object.fromEntries(ranges),spread,mensFeatures}}
  }
  const frame=t=>{
   drawRig.render(renderer,cam,t,1/30,false,false,true)
   actor.visible=true
   actor.userData.detail(.5,2)
   actor.updateMatrixWorld(true)
   head.userData.animate(t,false,.5,qa.pose,cam)
  }
  qa.drink.workPhase='code'
  frame(0)
  cam.position.copy(head.localToWorld(v(174,40,605)))
  let strokes=0
  qa.pose.elapsed=2
  for(let i=1;i<=45;i++){
   frame(i/30)
   if(qa.desk.keyboard.active){
    const {active,caps,depth,travel}=qa.desk.keyboard
    if(!Number.isFinite(caps.instanceMatrix.array[16*active.i+13])||depth<=0||depth>travel)throw Error('Invalid key travel')
    strokes++
   }
  }
  const snap=(name,from,to)=>{
   view.position.copy(from)
   view.lookAt(to)
   renderer.render(scene,view)
   frames[name]=renderer.domElement.toDataURL('image/jpeg',.95).split(',')[1]
  }
  const front=()=>head.localToWorld(v(174,40,605))
  for(let i=0;i<16;i++)head.userData.animate(1.51+i*.02,true,.5,qa.pose,cam)
  snap('face',front(),head.localToWorld(v(0,-5,0)))
  const hand=actor.getObjectByName('RightHand')||actor.getObjectsByProperty('isBone',true).find(o=>o.name.endsWith('RightHand'))
  const tip=actor.getObjectByName('RightHandMiddle4').getWorldPosition(v())
  const point=hand.getWorldPosition(v()).lerp(tip,.63)
  const elbow=qa.b.RightForeArm.getWorldPosition(v())
  snap('arm',elbow.clone().add(v(.435,.424,.119)),elbow)
  snap('hands',point.clone().add(v(-.192,.37,.053)),point)
  qa.pose.elapsed=39.85
  for(let i=46;i<=85;i++)frame(i/30)
  const index=actor.getObjectByName('RightHandIndex4')
  const delta=actor.userData.portrait.worldToLocal(index.getWorldPosition(v()))
  if(!Number.isFinite(delta.length())||delta.distanceTo(v(-.051,.109,.098))>.016||head.userData.gaze.blink<.94||qa.pose.drive>.01)throw Error('Eye touch or blink out of sync')
  if(qa.pose.rub<.97)throw Error('Rest gesture missing')
  snap('side',head.localToWorld(v(-627,0,45)),head.localToWorld(v(0,-45,0)))
  snap('rub',head.localToWorld(v(-350,0,662)),head.localToWorld(v(0,-45,0)))
  actor.userData.style({frames:'on'})
  frame(86/30)
  const glasses=actor.userData.portrait.worldToLocal(index.getWorldPosition(v()))
  if(glasses.y<.125)throw Error('Temple gesture overlaps the glasses')
  for(const finger of ['Index','Middle','Ring','Pinky']){
   for(const n of [2,3,4]){
    const p=actor.userData.portrait.worldToLocal(qa.b['RightHand'+finger+n].getWorldPosition(v()))
    if(p.x>-.07&&p.y>.077&&p.y<.13&&p.z<.11)throw Error('Lens overlap: '+finger+n+' '+p.toArray())
   }
  }
  snap('frames',head.localToWorld(v(-368,0,721)),head.localToWorld(v(0,-45,0)))
  actor.userData.style({})
  for(let i=87;i<=158;i++)frame(i/30)
  if(qa.pose.rub>.01)throw Error('Did not resume work after blink')
  if(qa.pose.fatigue<=0||!actor.userData.folds.toArray().every(Number.isFinite))throw Error('Missing posture response')
  actor.userData.physics={dir:v(.4,0,-.6),age:0,force:.9}
  let startled=false
  for(let i=159;i<207;i++){
   frame(i/30)
   if(qa.pose.shock>.9&&head.userData.gaze.blink>.9)startled=true
  }
  if(!startled||actor.userData.physics||qa.pose.shock)throw Error('Flinch did not recover')
  const {b,legs,takes,gait,locomotion,balance,rest,serveArm,cup,poseForearms}=qa
  const pos=o=>o.getWorldPosition(v())
  const axis=v(0,1,0)
  let planted=0,slip=0,previous=[]
  for(let i=0;i<220;i++){
   const dt=1/60,ds=(i<90?1.3:3.4)*dt
   const yaw=Math.min(1.36,Math.max(0,i-130)*.027)
   const local=x=>x.applyAxisAngle(axis,yaw)
   actor.rotation.y=yaw
   const g=gait(actor,legs,takes,ds,dt)
   actor.position.add(local(v(0,0,ds)))
   actor.position.y=legs.ground+g.bob
   for(const key of ['Spine1','Neck'])b[key].quaternion.copy(rest[key])
   balance(b,rest,g,local,0)
   locomotion(actor,b,legs,g,0)
   for(const [k,f] of g.feet.entries()){
    const ankle=pos(k?b.RightFoot:b.LeftFoot)
    if(!Number.isFinite(ankle.length())||Math.abs(f.pivot)>.431)throw Error('Invalid foot solve')
    const flat=g.weight===1&&f.planted&&Math.abs(f.roll)<.001
    if(flat&&previous[k]){
     slip=Math.max(slip,Math.hypot(ankle.x-previous[k].x,ankle.z-previous[k].z))
     planted++
    }
    previous[k]=flat?ankle:null
   }
  }
  actor.position.set(0,.004,1.5)
  actor.rotation.y=0
  cup.visible=true
  cup.position.copy(pos(b.RightArm)).add(v(.02,-.15,.32))
  cup.pour('water',.8,6)
  for(const scale of [.64,.78]){
   cup.scale.set(scale,1,scale)
   serveArm(actor,n=>b['Right'+n],cup,{approach:0,reach:1})
   poseForearms(b)
   actor.updateMatrixWorld(true)
   if(!Number.isFinite(pos(index).length())||pos(index).distanceTo(cup.position)>.13)throw Error('Grip missed cup')
   if(scale===.64)snap('cup',cup.position.clone().add(v(-.29,.21,.37)),cup.position)
  }
  const boss=qa.drink.avatar,skin=boss.getObjectByName('Executive portrait')
  for(let o=skin;o;o=o.parent)o.visible=true
  actor.visible=false;cup.visible=false
  boss.position.set(0,0,3)
  boss.rotation.y=0
  boss.updateMatrixWorld(true)
  const target=skin.getWorldPosition(v())
  window.qaLids.value=0
  snap('boss',target.clone().add(v(.16,.02,.65)),target)
  window.qaLids.value=1
  snap('blink',target.clone().add(v(.16,.02,.65)),target)
  return {frames,results:{strokes,planted,slip}}
 },process.argv.includes('--gallery')?'gallery':null)
 if(process.env.SYA_TEST_SHOTS)for(const [name,data] of Object.entries(frames)){
  await writeFile(join(process.env.SYA_TEST_SHOTS,'ui-'+name+'.jpg'),Buffer.from(data,'base64'))
 }
 if(results.silhouettes&&process.env.SYA_TEST_SHOTS)await writeFile(join(process.env.SYA_TEST_SHOTS,'roster.json'),JSON.stringify(results))
 const {silhouettes,openings,mensFeatures,...summary}=results
 if(openings)summary.eyeArea=openings.reduce((sum,row)=>sum+row[3],0)/openings.length
 if(silhouettes)summary.contoursChecked=silhouettes.length
 console.log(summary)
 if(!results.heads){
  assert(results.planted>20&&results.slip<.005)
  assert(results.strokes>0)
 }
 assert.equal(errors.length,0,errors.join('\n'))
 console.log('PASS: '+Object.keys(frames).join(', '))
}finally{
 server.kill()
 await browser?.close()
 await rm(tmp,{recursive:true,force:true,maxRetries:8})
}
