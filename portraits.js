import * as T from './three.module.js'
import {skinShader} from './hands.js'

const V=T.Vector3
const {smoothstep:smooth,clamp,lerp:mix}=T.MathUtils
// Both source busts are in arbitrary units. Register at the centre of the
// eyes in mm, leaving the arm, drink and eyeglass solvers in head space.
const calibration=[
 {file:'man',scale:[158,154,156],eye:.165,z:6,mouth:-64.3,lip:101},
 {file:'woman',scale:[164,166,165],eye:.254,z:12,mouth:-63.2,lip:105}
]
export async function loadPortraits(loader){
 const [cuts,depth,heads]=await Promise.all([
  loader.loadAsync('/assets/office-hair.glb'),
  fetch('/assets/office-profiles.bin').then(async r=>{
   if(!r.ok)throw Error('Could not load office portrait profiles')
   return new Int8Array(await r.arrayBuffer())
  }),
  Promise.all(calibration.map(async (spec,f)=>{
  const {scene}=await loader.loadAsync('/assets/portrait-'+spec.file+'.glb')
  const levels=['Far','Medium','Near'].map(n=>scene.getObjectByName(n).geometry)
  const material=scene.getObjectByName('Near').material
  const p=levels[2].attributes.position.clone(),[sx,sy,sz]=spec.scale
  for(let i=0;i<p.count;i++){
   let x=p.getX(i)*sx,y=(p.getY(i)-spec.eye)*sy,z=p.getZ(i)*sz+spec.z
   // Tuck the shoulders and the original white shirt inside the office
   // uniform. Don't pull the tips of the bob in with the neck.
   const nape=1-smooth(z,-39,18)
   const neck=smooth(-y,f?133:102-37*nape,f?162:137-39*nape)
   const bottom=smooth(-y,f?144:116-25*nape,f?182:158-24*nape)
   const radius=Math.hypot(x,z+4)
   const tuck=mix(1,Math.min(1,(f?40:44)/Math.max(1,radius)),neck)
   x*=tuck;z=(z+4)*tuck-4
   y-=bottom*(f?23:57)
   p.setXYZ(i,x,y,z)
  }
  for(const g of levels){
   g.setAttribute('position',p)
   g.computeBoundingBox();g.computeBoundingSphere()
  }
  material.map.anisotropy=4
  material.normalScale.multiplyScalar(.64)
  material.metalness=0
  return {levels,material,spec}
 }))])
 // Signed millimetre offsets at 1/15 mm precision, indexed by the original
 // vertex order. Compute normals once per shape and reuse them at every LOD.
 let offset=0
 for(const [f,base] of heads.entries()){
  base.profiles=[base.levels]
  for(let k=0;k<(f?3:4);k++){
   const p=base.levels[2].attributes.position.clone()
   for(let i=0;i<p.count;i++)p.setZ(i,p.getZ(i)+depth[offset++]/15)
   const near=new T.BufferGeometry().setIndex(base.levels[2].index).setAttribute('position',p)
   near.computeVertexNormals()
   // UV seams are split in the GLB. Transfer only the change in normal,
   // keeping the original smooth normals on the hairline and texture seams.
   const original=base.levels[2].attributes.normal
   const normal=near.attributes.normal
   const n=new V(),a=new V()
   for(let i=0;i<p.count;i++){
    a.fromBufferAttribute(original,i)
    n.fromBufferAttribute(normal,i).lerp(a,.58).normalize()
    if(n.dot(a)<.8)n.copy(a)
    normal.setXYZ(i,n.x,n.y,n.z)
   }
   base.profiles.push(base.levels.map(src=>{
    const g=new T.BufferGeometry().setIndex(src.index)
    for(const [key,value] of Object.entries(src.attributes))g.setAttribute(key,value)
    g.setAttribute('position',p);g.setAttribute('normal',normal)
    g.computeBoundingBox();g.computeBoundingSphere()
    return g
   }))
  }
  const end=offset+base.levels[2].attributes.position.count
  const scalp=new T.BufferAttribute(depth.subarray(offset,end),1,true)
  for(const levels of base.profiles)for(const g of levels)g.setAttribute('scalp',scalp)
  offset=end
  base.cuts=cuts.scene
 }
 if(offset!==depth.length)throw Error('Portrait vertex order or asset version mismatch')
 return heads
}

// Rotate hair independently across each block of faces, including the
// second set of desks. A returning employee keeps the same combination.
const styles=[['Part','Tousled','Swept','Crop'],['Bob','Fringe','Ponytail','Braid','Curled']]
function fittedHair(head,cuts,style,tint,width){
 if(style==='Bob'||style==='Part')return
 const locks=cuts.getObjectByName(style).clone()
 locks.material=locks.material.clone()
 locks.material.color.copy(tint).multiplyScalar(1.38)
 // Fit the fringe to the forehead, clearing the side of the eye and ear.
 if(style==='Crop'||style==='Swept'){
  locks.rotation.x=.092
  locks.position.z=style==='Crop'?-9:-12
  locks.position.y=style==='Crop'?3:1
 }
 if(style==='Tousled')locks.position.z=-6
 if(style==='Ponytail'){
  locks.rotation.x=.063
  locks.position.z=-7
 }
 if(style==='Braid'){
  locks.scale.set(.986,.975,.973)
  locks.position.set(0,6,-3)
  locks.material.roughness=.86
 }
 if(style==='Curled'){
  locks.scale.set(1.06,1.03,1.08)
  locks.rotation.x=.12
 }
 locks.material.alphaToCoverage=true
 locks.scale.x*=1+width*.48
 head.add(locks)
 return locks
}

// Shared textures and geometry, independently animated expressions.
export function portrait(bank,id,f,number,tone,hair,player=false){
 const {profiles,material,spec,cuts}=bank[Number(f)]
 const shape=player?0:number%profiles.length
 const levels=profiles[shape],choices=styles[Number(f)]
 const style=choices[player?0:(shape+Math.floor(number/profiles.length))%choices.length]
 const up=({Braid:.93,Ponytail:1,Curled:.55,Fringe:.44})[style]||0
 const trim=({Crop:.8,Swept:.58,Tousled:.54})[style]||(up?.64:0)
 const mat=material.clone()
 const gaze=createGaze(id)
 const look=new T.Vector4(),mood=new T.Vector4()
 const build=player?1:(shape+Math.floor(number/5))%3
 const variant=new T.Vector4(
  [-.063,.003,.074][build]+.026*Math.sin(id*4.17),
  [.075,-.085,.045][build]+.036*Math.cos(id*6.45),
  .75*Math.sin(id*1.73),Math.sin(id*2.37))
 const frame=new T.Vector4(f?1:0,spec.mouth,player?-.86:Math.sin(id*7.93),.5+.5*Math.sin(id*2.4))
 const detail=new T.Vector4(player?0:.5+.5*Math.sin(6.81*id+.4),player?0:.5+.5*Math.cos(2.2*id+.2),!player&&!f&&(number+2)%5===0?.87:0,Math.sin(id*4.1))
 const sculpt=new T.Vector4(trim,Number(up),player?0:Math.sin(id*3.8),player?0:Math.cos(id*2.19))
 const pigment=tone.clone().lerp(new T.Color(0xeebd9d),.48)
 mat.onBeforeCompile=shader=>{
  skinShader(shader)
  Object.assign(shader.uniforms,{traits:{value:detail},sculpt:{value:sculpt},look:{value:look},mood:{value:mood},variant:{value:variant},portraitFit:{value:frame},hairTint:{value:hair},complexion:{value:pigment}})
  const common='uniform vec4 look,mood,variant,portraitFit,sculpt,traits; varying vec3 facePoint;\n'
  shader.vertexShader=common+'attribute float scalp;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   facePoint=position;
   float r=abs(position.x),h=position.y;
   float fw=smoothstep(42.,78.,position.z);
   float jaw=smoothstep(19.,79.,-h)*(1.-smoothstep(91.,126.,-h));
   float cheek=exp(-pow(abs(h+35.)/31.,2.));
   float mouthY=h-portraitFit.y;
   float mouth=fw*exp(-pow(r/28.,4.)-pow(abs(mouthY)/14.,2.));
   float lower=fw*(1.-smoothstep(-11.,3.,mouthY));
   float bridge=fw*exp(-pow(r/18.,2.)-pow(abs(h+26.)/25.,2.));
   transformed.x*=1.+variant.x*(1.-smoothstep(103.,147.,-h))+variant.y*jaw;
   transformed.z+=variant.z*(bridge*3.1+cheek*fw*1.35);
   transformed.y+=jaw*(variant.w*3.7+2.*variant.y);
   float hairline=smoothstep(33.,96.,h);
   transformed.x+=hairline*variant.w*10.;
   transformed.y+=hairline*(10.*portraitFit.z+3.2*variant.w);
   transformed.z+=hairline*variant.z*9.;
   float ears=smoothstep(52.,76.,r)*(1.-smoothstep(-15.,26.,h));
   transformed.x+=sign(position.x)*ears*variant.z*2.4;
   float lipsWide=smoothstep(0.,21.,r)*mouth;
   transformed.x+=sign(position.x)*lipsWide*variant.w*2.9;
   transformed.y+=mouth*variant.z*2.1;
   float locks=portraitFit.x*smoothstep(48.,68.,r)*smoothstep(29.,98.,-h);
   transformed.y+=locks*(portraitFit.z*21.+5.);
   transformed.x+=sign(position.x)*locks*variant.w*8.;
   transformed.z+=locks*variant.z*10.;
   float orbit=fw*exp(-pow(abs(r-31.)/16.,4.)-pow(abs(h)/9.,2.));
   float forehead=smoothstep(29.,104.,h);
   transformed.y-=forehead*sculpt.x*25.;
   transformed.x*=1.-forehead*sculpt.x*.102;
   transformed.z-=forehead*sculpt.x*6.;
   float gather=sculpt.y*scalp;
   transformed.x*=1.-gather*(.22+.16*smoothstep(15.,120.,-h));
   transformed.y+=gather*max(0.,-h+25.)*.62;
   float tucked=smoothstep(.63,.94,sculpt.y)*smoothstep(82.,114.,-h)*smoothstep(39.,55.,r);
   transformed.x*=1.-.22*tucked;
   transformed.z-=tucked*17.;
   // The inner tips of the bob meet the nape in the source mesh.
   // Fold the low fringe inside the neck on tied styles.
   float ends=smoothstep(.7,.9,sculpt.y)*smoothstep(95.,128.,-h)*smoothstep(.04,.4,scalp)*smoothstep(-27.,12.,position.z);
   transformed.xz=mix(transformed.xz,vec2(.3*position.x,-6.),ends);
   transformed.z-=gather*smoothstep(0.,54.,position.z)*mix(12.,34.,smoothstep(0.,105.,-h));
   transformed.x*=1.-(1.-portraitFit.x)*scalp*sculpt.x*.125;
   transformed.z-=scalp*sculpt.x*7.*smoothstep(0.,68.,position.z);
   float hairlineLift=smoothstep(11.,40.,h)*(1.-smoothstep(52.,97.,h))*smoothstep(33.,78.,position.z);
   transformed.y+=hairlineLift*sculpt.x*25.;
   transformed.z-=hairlineLift*sculpt.x*7.;
   transformed.x+=orbit*sign(position.x)*sculpt.z*1.65;
   transformed.y+=orbit*(h+.5)*traits.w*.18;
   transformed.y+=orbit*(r-30.)*sculpt.w*.115;
   transformed.x+=sign(position.x)*bridge*sculpt.z*2.1*smoothstep(0.,8.,r);
   transformed.y-=orbit*(look.x*.31+mood.w*.16)*(h+1.3);
   transformed.z+=orbit*look.x*.94;
   float brow=fw*exp(-pow(abs(r-31.)/21.,4.)-pow(abs(h-18.)/8.,2.));
   transformed.y+=brow*(mood.z*1.8+variant.w*.9);
   transformed.y+=mouth*smoothstep(5.,24.,r)*mood.x*3.3-lower*mood.y*3.7;
   transformed.z-=lower*mood.y*1.6;
   transformed.x+=sign(position.x)*mouth*mood.x*1.4;
  `)
  shader.fragmentShader=common+'uniform vec3 hairTint,complexion;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
   #include <map_fragment>
   vec3 p=facePoint;
   float f=portraitFit.x;
   float r=abs(p.x),h=p.y;
   float front=smoothstep(59.,75.,p.z);
   float locks=max(smoothstep(38.,77.,h),max(smoothstep(48.,66.,r),1.-smoothstep(23.,62.,p.z)));
   float dark=1.-smoothstep(.024,.093,diffuseColor.g);
   float hair=locks*dark;
   vec2 tissue=vec2(atan(p.x,p.z+6.)*79.,h+.16*p.z);
   vec4 pore=skinTexture(tissue);
   float skin=(1.-hair)*smoothstep(.018,.141,diffuseColor.g);
   vec3 bias=clamp(complexion/vec3(.85,.5,.34),vec3(.76),vec3(1.13));
   diffuseColor.rgb*=mix(vec3(1.),bias*skinTint(pore),skin*.9);
   float strand=mix(.89*p.y+.44*p.z-.0018*p.x*p.x,tissue.x+.11*p.y+1.3*sin(.036*h),f);
   float fiber=sin(3.9*strand+6.2*pore.w)*sin(1.4*strand+4.*pore.z);
   diffuseColor.rgb+=hair*hairTint*(.68+.15*fiber);
   diffuseColor.rgb=mix(diffuseColor.rgb,hairTint*(.54+.16*fiber),hair*max(sculpt.y,sculpt.x)*.9);
   float collar=smoothstep(mix(98.,130.,f),mix(128.,161.,f),-h);
   collar=max(collar,(1.-smoothstep(-37.,15.,p.z))*smoothstep(75.,98.,-h)*(1.-hair));
   diffuseColor.rgb=mix(diffuseColor.rgb,complexion*.72*skinTint(pore),collar);
   float lips=h-portraitFit.y-.002*r*r;
   float opening=front*(1.-smoothstep(13.,23.,r))*(1.-smoothstep(.09,.62,abs(lips)/(.61+2.4*mood.y)));
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.095,.023,.018),opening*(.18+.62*mood.y));
   float beard=(1.-f)*front*smoothstep(62.-.54*r,98.-.44*r,-h)*(1.-smoothstep(96.,114.,-h));
   float aboveMouth=front*exp(-pow(abs(h+56.)/4.5,2.)-pow(r/20.,4.));
   float stubble=traits.z*max(beard,aboveMouth*.68)*(1.-smoothstep(52.,62.,r));
   diffuseColor.rgb*=1.-stubble*(.5+.21*pore.w);
   float flush=front*exp(-pow(abs(r-40.)/17.,2.)-pow(abs(h+30.)/15.,2.));
   diffuseColor.gb*=1.-flush*traits.x*.135;
   float lipstick=front*exp(-pow(r/19.,4.)-pow(abs(lips)/6.,2.));
   diffuseColor.gb*=1.-lipstick*traits.y*(.16+.23*f);
   float brows=front*exp(-pow(abs(r-32.)/22.,4.)-pow(abs(h-18.)/6.,2.));
   diffuseColor.rgb*=1.+brows*(.45-traits.x)*.88;
   float wet=0.;
   vec2 dx=dFdx(p.xy),dy=dFdy(p.xy),du=dFdx(vMapUv),dv=dFdy(vMapUv);
   if(front>.01&&r>11.&&r<50.&&abs(h)<10.){
    // Track the iris with the authored albedo, even across tilted faces.
    // Convert a small tangent-plane offset to UV using the local Jacobian.
    float a=r-mix(30.7,30.1,f);
    float b=h-.043*a;
    float radius=max(0.,1.-a*a/212.);
    float blink=look.x;
    float bed=1.-smoothstep(.72,1.1,length(vec2(a/16.,(b+.3)/7.6)));
    float det=dx.x*dy.y-dx.y*dy.x;
    vec2 shift=vec2(look.y-sign(p.x)*(look.w-.03),look.z)*11.2;
    float track=(1.-smoothstep(6.4,14.7,abs(a)))*(1.-smoothstep(2.7,6.6,abs(b)));
    if(abs(det)>.00001&&track>.01){
     vec2 offset=(du*dot(shift,vec2(dy.y,-dy.x))+dv*dot(shift,vec2(-dx.y,dx.x)))/det;
     if(length(offset)<.044){
      vec3 moved=textureGrad(map,vMapUv-offset,du,dv).rgb;
      diffuseColor.rgb=mix(diffuseColor.rgb,moved,track);
     }
    }
    vec2 q=vec2(a*sign(p.x),b)-shift;
    float d=length(q);
    float cap=mix(4.15,4.93,f)*radius;
    float iris=(1.-smoothstep(4.,5.7,d))*smoothstep(-cap-1.,-cap+1.,b)*(1.-smoothstep(cap-.9,cap+.9,b));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.025,.014,.012)*smoothstep(1.6,2.8,d),.49*iris);
    float glint=1.-smoothstep(.18,.97,length(q-vec2(-1.5,1.18)));
    diffuseColor.rgb+=iris*(vec3(.71,.75,.81)*glint+vec3(.069,.086,.114)*exp(-dot(q-vec2(-2.,2.),q-vec2(-2.,2.))*.17));
    float seam=-1.73+.007*a*a;
    float shut=smoothstep(.05,.92,blink);
    vec3 eyelid=complexion*vec3(.81,.702,.67)*skinTint(pore);
    float cover=shut*bed;
    float lashes=1.-smoothstep(.12,.68,abs(b-seam));
    diffuseColor.rgb=mix(diffuseColor.rgb,eyelid*(1.-.85*lashes),cover);
    wet=iris*(1.-shut);
   }
  `).replace('#include <normal_fragment_maps>',`
   #include <normal_fragment_maps>
   normal=skinNormal(normal,-vViewPosition,tissue,pore.xy*skin*.72*(1.-wet));
  `).replace('#include <roughnessmap_fragment>',`
   #include <roughnessmap_fragment>
   roughnessFactor=mix(clamp(roughnessFactor,.5,.79)+pore.z*.13,.26,wet);
  `)
 }
 const head=new T.Mesh(levels[2],mat)
 head.name='Office / portrait '+(f?'F':'M')+shape+' '+style
 const locks=fittedHair(head,cuts,style,hair,variant.x)
 head.scale.set(!player&&number%2?-.001:.001,.001,.001)
 head.position.set(0,player?.09:.11,player?.009:.004)
 head.userData.gaze=gaze.state
 let level=2
 head.userData.animate=(t,talking,distance,pose,cam)=>{
  if(!player){
   const next=distance<2.45+(level===2?.27:0)?2:distance<8+(level===1?.65:0)?1:0
   if(level!==next)head.geometry=levels[level=next]
   if(locks){
    locks.visible=level!==0
    if(locks.visible)locks.material.color.copy(hair).multiplyScalar(1.38)
   }
  }
  const eye=gaze.update(t,pose,talking,head,level?cam:null)
  look.set(eye.blink,eye.yaw,eye.pitch,eye.vergence)
  mood.set(eye.smile-.46,eye.jaw,eye.lift-(pose?.tension||0),eye.squint)
 }
 return {mesh:head,point:new V(0,spec.mouth+variant.w*3+variant.z*2.1,spec.lip),look}
}

// Coordinates are in head space, in millimetres. Positive yaw looks
// towards +X. Keep each actor's fixations independent and time based.
function createGaze(id){
 let seed=(id+17)*2741
 const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
 const target=new V(),local=new V()
 const state={yaw:0,pitch:0,vergence:.035,blink:0,lift:0,focus:'',pupil:2.03,glintX:0,glintY:0,smile:.49,jaw:0,squint:0}
 let last=-Infinity,next=-Infinity,blinkAt=Infinity,start=-Infinity,follow=false,step=0
 let fromX=0,fromY=0,moveAt=0,duration=.06
 function update(t,pose,talking,head,camera){
  const reset=t<last||t-last>1
  const dt=reset?.1:Math.min(.1,t-last)
  last=t
  const focus=talking||pose?.glance>.32||pose?.wait>.52||pose?.report>.52?'visitor':pose?.stage||'idle'
  const changed=focus!==state.focus
  if(reset){
   next=t;start=-Infinity;blinkAt=t+.57+random()*2.65
  }
  if(changed||t>=next){
   if(changed)step=0
   fromX=state.yaw;fromY=state.pitch;moveAt=t
   let yaw=(random()-.5)*.18,pitch=-.052,hold=.29+random()*.38,depth=.041
   if(focus==='visitor'){
    // Alternate between eye contact and a short glance at the mouth.
    yaw=(random()-.5)*.056;pitch=step%4===2?-.071:.006
    hold=.46+random()*.57
   }else if(focus==='think'||focus==='idle'){
    yaw=(random()-.5)*.46;pitch=focus==='think'?.075+.11*random():-.064+.16*random()
    hold=.67+random()*.92;depth=.014
   }else if(focus==='image'||focus==='review'){
    yaw=(step%2?1:-1)*(.12+random()*.16);pitch=(random()-.5)*.21
   }else{
    // Read in short forward steps, return to the next line, then check fingers.
    const keys=(focus==='code'||focus==='reply'||focus==='work')&&step%7===4
    yaw+=keys?.02:-.15+.085*(step%5)
    pitch=keys?-.243:-.058+.035*random()-.033*(Math.floor(step/5)%3)
    depth=keys?.064:.038
    hold=keys?.22+random()*.19:.17+random()*.19
   }
   target.set(yaw,pitch,depth)
   duration=clamp(.041+Math.hypot(yaw-fromX,pitch-fromY)*.145,.048,.11)
   if(!reset&&t-start>1.5&&(changed||Math.abs(yaw-fromX)>.29))blinkAt=Math.min(blinkAt,t+.018)
   next=t+duration+hold;step++;state.focus=focus
  }
  let x=target.x,y=target.y,depth=target.z
  if(camera){
   local.copy(camera.position);head.worldToLocal(local)
   local.y+=3;local.z-=75
   const range=Math.max(230,local.length())
   // Keep the corneal reflection coupled to the observer, even while reading.
   state.glintX=clamp(local.x/range,-.82,.82)*3.3
   state.glintY=clamp(local.y/range,-.68,.68)*2.9
   if(focus==='visitor'&&local.z>0){
    x+=Math.atan2(local.x,Math.max(90,local.z))
    y+=Math.asin(clamp(local.y/range,-1,1))
    depth=clamp(25/range,.005,.052)
   }
  }
  if(t>=blinkAt){
   start=t
   follow=!follow&&random()<.105
   blinkAt=t+(follow?.29+random()*.09:2.25+random()*4.25)
  }
  const age=t-start,phase=id*8.39+t
  const tired=pose?.fatigue||0,shock=pose?.shock||0
  const rub=pose?.rub||0
  state.blink=Math.max(smooth(age,0,.06)*(1-smooth(age,.079,.201+.084*tired)),smooth(rub,.56,.89),shock)
  const syllable=.5+.5*Math.sin(23*phase+1.35*Math.sin(phase*8))
  state.jaw=T.MathUtils.damp(state.jaw,talking?syllable*(.56+.44*Math.cos(phase*5)):shock*.66,24,dt)
  state.smile=T.MathUtils.damp(state.smile,.57+.086*Math.sin(phase*.69)+(talking?.25:0)-.22*(pose?.tension||0)-.29*(pose?.error||0)-.12*tired-.39*shock,6,dt)
  state.squint=T.MathUtils.damp(state.squint,.36*tired+.37*(pose?.think||0)+.19*(pose?.read||0)+.28*rub,9,dt)
  const u=smooth(t,moveAt,moveAt+duration)
  // A small fixation drift, with a limit on tracking fast camera motion.
  const rate=dt*7
  const approach=(a,b)=>a+clamp(b-a,-rate,rate)
  state.yaw=approach(state.yaw,mix(fromX,clamp(x,-.36,.36),u)+.003*sinDrift(phase))
  state.pitch=approach(state.pitch,mix(fromY,clamp(y,-.29,.22),u)+.002*sinDrift(phase*.68))
  state.vergence=T.MathUtils.damp(state.vergence,depth,15,dt)
  state.lift=T.MathUtils.damp(state.lift,1.45*(pose?.think||0)+.81*(pose?.report||0)+(talking?.68+.54*Math.sin(phase*4.1):0),8,dt)
  state.pupil=T.MathUtils.damp(state.pupil,2.32-depth*5+.072*Math.sin(phase*1.6),5,dt)
  return state
 }
 function sinDrift(t){return Math.sin(t*8.3)+.4*Math.sin(19.1*t)}
 return {state,update}
}
