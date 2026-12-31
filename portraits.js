import * as T from './three.module.js'
import {skinShader,prepareSkin} from './hands.js'
import {fitMaleHair,maleFringe,maleFade,maleFadeShader,maleHairNormals} from './male-hair.js'
import {fitMaleEars,maleEarShader} from './male-ears.js'

const V=T.Vector3
const {smoothstep:smooth,clamp,lerp:mix}=T.MathUtils
// Both source busts are in arbitrary units. Register at the centre of the
// eyes in mm, leaving the arm, drink and eyeglass solvers in head space.
const calibration=[
 {file:'man',scale:[158,154,156],eye:.165,z:6,mouth:-64.3,lip:101},
 {file:'woman',scale:[164,166,165],eye:.254,z:12,mouth:-63.2,lip:105}
]
// Samples along the colour boundary of each scan, from part to temple.
// Register them against nearby vertices once and carry their displacement
// through each person's forehead, jaw and ear fit. Units are millimetres.
function registerHairline(g,f){
 const {position}=g.attributes
 const edge=new Float32Array(position.count*2)
 const from=new V(),ab=new V(),delta=new V(),across=new V(),temple=new V()
 const paths=[-1,1].map(s=>{
  const knots=f?
   [[0,69,89],[10,67,90],[21,62,92],[32,53,91],[39,42,92],[45,30,89],
    [49,18,84],[52,6,78],[55,-5,74],[58,-14,70],[60,-24,66],[60,-35,61],[59,-45,56],[57,-54,53]]:
   [[0,56,90],...(s>0?[[12,58,86],[23,61,79],[32,59,76],[41,49,74],[46,40,72],[52,33,68]]:
    [[13,52,89],[23,47,89],[32,43,85],[43,38,77],[51,29,72]]),
    [56,26,64],[60,22,59],[63,15,51],[66,6,43],[67,-2,39],
    [68,-12,35],[69,-21,31],[69,-26,24],[69,-27,15],[69,-26,8]]
  const samples=knots.map(([x,y,z])=>({p:new V(x*s,y,z),weights:[]}))
  for(let i=0;i<position.count;i++){
   from.fromBufferAttribute(position,i)
   if(from.z< -14||from.x*s< -9||from.y< -71||from.y>94)continue
   let best=400
   for(let j=0;j<samples.length;j++){
    const {p,weights}=samples[j]
    const d=from.distanceToSquared(p)
    if(d<100&&(!weights[2]||weights[2].d>d)){
     weights.push({i,d})
     weights.sort((a,b)=>a.d-b.d)
     weights.length=Math.min(3,weights.length)
    }
    if(!j||from.x*s<0)continue
    const a=samples[j-1].p
    ab.subVectors(p,a)
    delta.subVectors(from,a)
    const t=clamp(delta.dot(ab)/ab.lengthSq(),0,1)
    delta.addScaledVector(ab,-t)
    const dist=delta.lengthSq()
    if(dist>=best)continue
    best=dist
    // Positive on the hair side. Keep the metric continuous round the
    // curved corner where the sideburn tapers towards the earlobe.
    across.set(s*abs(ab.y),ab.x*s,0)
    if(!f)across.lerp(temple.set(0,-ab.z,ab.y),smooth(abs(p.x),42,65))
    const strength=1-smooth(best,64,400)
    edge[i*2]=strength
    edge[i*2+1]=delta.dot(across.normalize())*strength
   }
  }
  return samples
 })
 return {paths,edge:new T.BufferAttribute(edge,2)}
}

export async function loadPortraits(loader,startup){
 const [depth,heads]=await Promise.all([
  (startup?.response||fetch)('/assets/office-profiles.bin').then(async r=>{
   if(!r.ok)throw Error('Could not load office portrait profiles')
   return new Int8Array(await r.arrayBuffer())
  }),
  Promise.all(calibration.map(async (spec,f)=>{
  const file='/assets/portrait-'+spec.file+'.glb'
  const {scene}=await (startup?startup.model(loader,file):loader.loadAsync(file))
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
  for(let k=0;k<4;k++){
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
  const {paths,edge}=registerHairline(base.levels[2],f)
  base.hairline=paths
  for(const levels of base.profiles)for(const g of levels)g.setAttribute('hairEdge',edge)
  offset=end
  for(const levels of base.profiles)for(const g of levels)g.setAttribute('restFace',g.attributes.position)
 }
 // Additional scan displacements share the original male vertex order.
 // Only the final blended geometry needs normals and LOD buffers.
 const stride=heads[0].levels[2].attributes.position.count
 heads[0].relief=['fisher','archer','iwayama'].map(()=>{
  offset+=stride
  return depth.subarray(offset-stride,offset)
 })
 heads[0].tokyo={}
 for(const id of [6183,5005,6035,5160,5098,6104]){
  heads[0].tokyo[id]=depth.subarray(offset,offset+stride)
  offset+=stride
 }
 if(offset!==depth.length)throw Error('Portrait vertex order or asset version mismatch')
 return heads
}

// Fit the scan surfaces to the animated template once, in millimetres.
// The original vertex coordinates remain the reference frame for gaze,
// blinks, lip colour and expression masks even after changing proportions.
const silhouettes=[
 // breadth, cheek, jaw, chin length, chin width
 [ .03, 2.8,-.095, 2,-.16],[-.05,-1.3,-.038, 6, .08],
 [-.018, .6,-.048, 2,-.03],[ .00, 3.4,-.072,-4,-.15],
 [ .02,-1.8, .074, 3, .04],[-.06, 1.7, .026, 1,-.14],
 [-.02,-1.2,-.080,-2, .05],[ .04, 2.4, .008, 5,-.10]
]
const {abs,exp,sin,cos,sign}=Math
const bell=x=>exp(-x*x)
// Nose profiles: relief index, bridge height, bridge breadth, alar span
// per side, tip lift, tip projection, tip breadth. Distances in mm.
const noses={
 straight:[2, .55,-.11,-1.6, 1.3, .5,-.14],
 compact: [1,-.65,-.04,-1.1, 3.2,-1.6, .04],
 convex:  [0,1.60, .05,  .3,  .2,1.75,-.10],
 round:   [2,-.35, .08,  .7, 3.5,-.85, .08],
 defined: [1, .75,-.14,-2.2,  .6,1.25,-.21],
 broad:   [2, .25, .09,  .9, 1.5, .12,-.03],
 soft:    [1,-.85, .07,  .8, 1.4,-1.5,-.05],
 fine:    [0,-.42,-.16,-1.8, 2.6,-.38,-.16]
}
// Lip corner spread, upper and lower vermilion thickness, bow, corners,
// mouth height. The centre stays attached to the drinking contact point.
const mouths={
 bow:    [ .02, .16, .09,  .91, .62,1.65],
 line:   [ .12,-.23,-.13, -.28,-.7, .35],
 full:   [ .07, .24, .24,  .38,-.4,2.25],
 narrow: [-.09, .02,-.07, .58, .25, .92],
 smile:  [ .16, .01, .08, .27,1.25, .58],
 relaxed:[ .09,-.08, .22,-.27,-.2,1.65],
 fine:   [-.04,-.15, .06, .85, .58,1.01],
 curved: [-.06, .17, .16, .22, .92,2.18]
}
// Art direction per visible number. Keep 11 and 32 on their original
// sculpts. The last columns control the brow, jaw and beard shadow.
const features={
  2:['straight','line',   .4,  .5,.32], 3:['compact','bow',   -.5,  .6,.03],
  5:['fine','smile',      .2, -.5,.04], 8:['convex','full',    .1, 1.2,.35],
  9:['round','relaxed',  -.6,-1.6,.07],13:['soft','curved',    .3, -.7,.16],
 15:['defined','narrow', -.5,  .6,.04],16:['broad','smile',   -.3, 2.1,.34],
 18:['compact','relaxed', .6,  .8,.04],20:['defined','bow',   -.2, -.8,.11],
 22:['straight','full',  .18,-1.4,.04],24:['round','fine',    -.2, 1.1,.23],
 26:['convex','line',     .2, 1.3,.29],28:['soft','smile',   -.55,-.4,.02],
 30:['straight','relaxed',.1, -.8,.47],33:['broad','fine',    -.7, 1.6,.09],
 35:['compact','line',    .2,  .7,.13],38:['fine','full',    -.45,1.9,.12],
 39:['defined','smile',   .3,  .5,.52],41:['round','bow',     .05,  .9,.08],
 43:['straight','bow',   -.2, 1.1,.17],45:['soft','full',     .5,  .8,.31],
 46:['broad','relaxed',   .2, -.7,.48],48:['fine','line',    -.35, .7,.08],
 50:['convex','relaxed',  .4, -.9,.29],52:['compact','fine', -.55,-.8,.03],
 54:['straight','smile', -.4, 1.6,.24],56:['soft','line',     .6,-1.1,.14],
 58:['defined','relaxed', .1, 1.3,.04],60:['broad','bow',    -.04,-1.3,.08]
}
// Rest-space profiles shared by all three detail levels. Lid heights are
// independent of lid curvature so a wider eye need not also look startled.
// Upper and lower curvature, offset of the upper peak, lower lid sweep.
const lidArcs=[
 [.65,1.35, .28, .06], // long upper margin, soft lower lid
 [1.22,.73, .02, .26], // central arch
 [.89, .75,-.21, .33], // outer fan
 [1.06,1.29,.34, .03], // taper
 [.57, .94,-.04, .05], // low, straight lid
 [1.17,.88, .33, .19], // inner peak
 [.80,1.44, .04, .33], // broad with a curved lower margin
 [.93, .73, .41,-.11], // drawn-out outer corner
 [.87, .87, .137,.331] // bilateral fit to the Iwayama photogrammetry landmarks
]
// Brow elevation, rise, peak along its length, fall at tail (mm).
const browLines=[
 [12.1,1.9,.66,2.4],[10.8,4.6,.76,2.9],[14.1,2.8,.53,3.1],
 [11.7,4.3,.63,3.7],[13.7,1.2,.59,2.1],[11.4,2.6,.56,2.7],
 [12.9,3.8,.78,2.2],[11.2,1.9,.73, .9],[13.2,3.6,.59,4.2]
]
// Pore spacing, surface relief, warm/cool undertone, scattered pigmentation.
const finishes=[
 [1.08,1.27, .54,.27],[.87,.74,-.44,.11],[1.,1.05,.92,.47],
 [1.18,1.39,-.18,.51],[.95,.86,.19,.06],[1.03,.98,-.68,.82],
 [.91,1.12,.38,.94],[1.14,1.25,-.58,.18]
]
// Number -> arc, half span, clear height, visible fold, upper share,
// brow line, start, length, thickness, density, skin finish.
const portraitsByNumber={
  2:[0,16.3,8.48,1.4,.51, 1,10,42,1.11,.93,3],
  3:[7,15.2,8.82,2.1,.53, 5,13,36, .86,.84,1],
  5:[8,15.5,9.34,2.3,.53, 0,12,39,1.02,.96,4],
  8:[4,16.6,8.37, .4,.51, 0,10,41,1.08,.99,0],
  9:[6,14.8,9.82,2.1,.54, 6,12,39, .94,.87,6],
 13:[5,15.2,9.61,2.8,.54, 3,11,40,1.07,.96,2],
 15:[2,15.2,8.92,1.6,.52, 7,13,37, .86,.89,5],
 16:[1,15.4,9.58,2.7,.52, 5,11,42,1.03,.92,7],
 18:[6,15.8,8.52,1.2,.52, 8,14,35,1.09,.96,4],
 20:[3,15.2,8.87,2.4,.54, 7,10,40,1.02,.92,1],
 22:[4,14.9,9.69, .3,.53, 5,12,38,1.12,.85,2],
 24:[2,14.3,9.12,1.3,.54, 4,10,41,1.03,.89,3],
 26:[7,16.0,8.63,1.6,.51, 0,14,37,1.09,.96,7],
 28:[0,14.7,9.24, .6,.58, 1,12,38, .86,.83,1],
 30:[5,15.4,9.26,3.1,.53, 6,10,42,1.14,.98,0],
 33:[4,14.2,8.88,1.3,.53, 7,12,37,1.09,.94,6],
 35:[2,15.1,9.03,2.6,.51, 3,14,37,1.02,.91,2],
 38:[0,16.4,8.92, .3,.52, 4,11,39, .98,.92,4],
 39:[8,16.2,9.25,1.7,.54, 0, 9,43,1.20,.98,3],
 41:[7,14.5,8.74,1.1,.55, 5,12,38,1.07,.93,4],
 43:[3,14.7,9.86,2.6,.53, 2,14,36, .98,.89,6],
 45:[4,16.8,8.21, .3,.51, 1,10,41,1.13,.96,0],
 46:[1,15.8,9.09,1.9,.51, 6,12,38,1.03,.97,7],
 48:[2,15.3,9.85, .7,.54, 8,10,42, .89,.86,5],
 50:[5,15.7,9.12,3.1,.53, 7,10,40,1.12,.98,3],
 52:[3,14.1,8.51,1.3,.58, 6,13,37, .91,.79,1],
 54:[8,15.8,9.46, .5,.56, 0,13,38,1.13,.94,2],
 56:[0,14.6,8.53,2.5,.53, 3,10,41,1.18,.97,7],
 58:[1,15.3,9.92,2.2,.52, 1,13,37, .93,.87,5],
 60:[5,14.8,8.61, .5,.51, 0,11,41,1.02,.91,4]
}
// Low-frequency surface samples from six Unite Tokyo captures. Assign these
// independently of the nose and mouth sculpts, so even two similar noses
// do not imply the same orbital ridge, cheek depth or jaw projection.
const midface={
  2:6183, 3:5098, 5:5005, 8:6104, 9:5160,13:6035,15:6183,16:5005,
 18:5160,20:6104,22:6035,24:5098,26:5160,28:6183,30:6104,33:6035,
 35:5005,38:5098,39:6183,41:5160,43:5098,45:6104,46:6035,48:5005,
 50:6183,52:6035,54:5160,56:6104,58:5098,60:5005
}
// Soften the transition between zygoma and mandible. Distinct offsets
// for the cheek, masseter and chin keep both lean and square profiles.
const planes={
  2:[ .9,.1, .8], 3:[-1.6,-.6,-.2], 5:[-4.8,1,.4], 8:[-1.8,1.8,1.7],
  9:[-2.3,1.3, .4],13:[-5,2.4,2.3],15:[-.9,.8,-.9],16:[-3.7,1.1,1.3],
 18:[ .8,-.8,.2],20:[-4.5,1.7,1.2],22:[-.6,1.7,1.4],24:[-1.6,2.9,1.6],
 26:[1.4,.6,.7],28:[-1.2,-1,-1.1],30:[-.5,2.2,2.6],33:[-3.3,1.9,1.9],
 35:[-.8,1.3,-1.4],38:[-.3,2.2,.6],39:[-1.3,3.4,2.9],41:[-5.5,2.2,1.7],
 43:[-.1,.4,1.6],45:[-1.5,-1.1,.6],46:[1.5,1.4,.8],48:[-1.7,2.3,-.8],
 50:[-2.1,2.9,1.5],52:[-5.4,.4,.8],54:[1.1,-.5,.5],56:[-3.1,3.3,1.9],
 58:[ .2,-1.2,-1],60:[-5.5,3.1,2.5]
}
// Indexed by the visible portrait number. Offsets in millimetres for the
// jaw, outer hair at jaw height, and temple, in that order.
const contours={
 4:[2.3,3.6,1.3],6:[3.4,1.6,1.8],7:[.5,3.7,.5],12:[.9,6.7,1.3],
 14:[4.8,3.9,2.5],17:[0,4.7,0],19:[1.2,0,.4],21:[4.3,7.6,2.4],23:[1.7,6.4,.8],
 27:[1.8,0,1.3],31:[1.4,1.4,1.2],36:[.7,4.8,1.2],37:[2.4,4,1.7],40:[1.3,2.6,1],
 42:[0,3.6,0],44:[0,3.1,0],47:[2.2,2.9,1.2],51:[2.8,1.6,1.7],
 53:[1.5,4.5,.9],55:[1.1,0,.7],57:[1.9,7.5,2],59:[0,2.2,0]
}
function fitIdentity(base,id,f){
 const {profiles,spec}=base
 const ref=base.levels[2].attributes.position,mask=base.levels[2].attributes.scalp
 const p=ref.clone()
 // Different coprime cycles across the entire roster. Swapping desks, changing
 // hair colour and entering another project never redraws these proportions.
 const sample=k=>((id*k+7*k*k+11)%61)/30-1
 const [width,cheeks,jaw,length,chin]=silhouettes[(id*5+(f?3:0))%8]
 // Primary scans: Japanese male (1) and HSRD female (4). Combine with
 // an independent secondary contour, without the previous constant 3n mod 3.
 const source=f?1+(id*5+1)%3:[1,4][(id+Math.floor(id/4))%2]
 const near=profiles[source][2].attributes.position
 const scan=profiles[f?4:source===1?4:1][2].attributes.position
 const a=f?.28+.14*sample(17):.54+.2*sample(17)
 const b=f?.42+.19*sample(23):.20+.05*sample(23)
 const eyes=sample(29),spacing=sample(13),slope=sample(19),lid=sample(7)
 const browHeight=sample(3),arch=sample(27),browSlope=sample(26)
 const nose=sample(11),tip=sample(21),nostril=sample(5),root=sample(16)
 const lipWidth=sample(25),lipHeight=sample(9),lipLine=sample(12)
 const forehead=sample(4),projection=sample(15),part=sample(18)
 const cut=(id*5+Math.floor(id/7)*3)%6
 // Cut and length are independent so the same part can be worn up or down.
 const tied=f&&[6,17,30,41,52].includes(id)
 const short=f&&[9,18,28,33,43,54].includes(id)
 const loose=f&&[5,13,20,22,26,39,46,50,56].includes(id)
 const [jawInset,hairInset,templeOut]=contours[id+1]??[0,0,0]
 const male=!f&&features[id+1]
 const design=male&&portraitsByNumber[id+1]
 const [arc,radius,aperture,fold,fraction,line,start,run,browWidth]=design||[]
 const [baseY,ridgeRise,peak,drop]=browLines[line]||[]
 const [arcPower,,bias]=lidArcs[arc]||[]
 const trimChin=[20,43,46,52,58].includes(id+1)?2.35:.54
 const [noseKey,mouthKey,browWeight,jawWeight]=male||[]
 const [field,rise,breadth,wing,up,depth,roundness]=noses[noseKey]||[]
 const [span,upper,lowerLip,bow,corners,level]=mouths[mouthKey]||[]
 const relief=male&&base.relief[field]
 const capture=male&&base.tokyo[midface[id+1]]
 const blend=.57+.19*sample(14)
 const [zygoma,masseter,chinline]=planes[id+1]||[]
 const fall=tied?56:short?46:loose?-40:[2,-15,23,8,17,-31][cut]
 const crown=[-4,-10,5,0,7,-8][cut]
 const swing=sample(22),wave=sample(24)
 // Jaw corner and chin proportions use separate cycles, so portraits
 // sharing a base silhouette need not have the same lower face.
 const jawCorner=sample(20),chinRound=sample(2)
 const asymmetry=sample(10),malar=sample(8),socket=sample(6),ridge=sample(14),pout=sample(28)
 const lift=(f?1.55:1.72)-.10*length
 const cornea=f?89.36:87.2
 const setback=(f?-5.54:-6.12)+1.29*nose+.33*root
 const lipDepth=(f?-5.26:-3.76)+.85*pout+.31*nose
 const heightOffset=male?level+.6*sample(9):0
 const collarOffset=(f?(short||tied?-.009:-.005):-.009)+length*.00028
 for(let i=0;i<p.count;i++){
  const x=ref.getX(i),y=ref.getY(i),z=ref.getZ(i),r=abs(x),s=sign(x)
  const hair=mask.getX(i)
  const front=smooth(z,36,76)*(1-hair)
  const temple=smooth(y,-125,-52)
  const cheek=bell((y+30)/32)*smooth(r,22,51)*smooth(z,-2,45)
  const lower=smooth(-y,23,79)*(1-smooth(-y,91,123))*smooth(z,-35,36)
  const chinArea=smooth(-y,61,102)*smooth(z,31,72)
  const face=front*(1-smooth(r,50,69))
  const eye=face*bell((r-31)/19)*bell(y/15)
  const brow=face*bell((r-31)/19)*bell((y-18)/8.4)
  const bridge=face*bell(x/12)*bell((y+19)/23)
  const bulb=face*bell(x/15)*bell((y+35)/11)
  const mouthY=y-spec.mouth
  const lips=face*bell(r/22)*bell(mouthY/11)
  // Work in the scan's eye-centred frame. Keep the profile coherent from
  // cheek to chin, with the same depth reference for both eye sockets.
  const neck=smooth(-y,66,122)*(1-hair)
  const jawArea=lower*(1-hair)
  const contour=chinArea*(1-hair)
  const nasal=face*bell(x/17)*bell((y+32)/22)
  const muzzle=face*bell(x/27)*bell((y+63)/16)
  const malarPad=face*bell((r-36)/18)*bell((y+24)/17)
  let X=x*(1+width*.72*temple+(.43*jaw-(f?.023:.053))*jawArea+
    chin*.44*contour*bell(r/34)+(f?-.026:.118)*neck)
  let Y=y-length*.55*contour+lift*jawArea
  // The registered depths describe the outer surface, not the nostril
  // cavity beneath it. Do not push its inner wall through the tip.
  const exterior=1-face*bell(x/8)*bell((y+34)/6)*(1-smooth(z,104,111))
  let surface=a*(near.getZ(i)-z)+b*(scan.getZ(i)-z)
  if(male){
   // The smiling scan does not contribute a mouth or teeth. Let it
   // fade back to the neutral surface below the nasal wings.
   const influence=(field===1?smooth(y,-53,-36):1)*blend
   surface=mix(surface,relief[i]/15,influence)
   // Keep detailed nostril and lip surfaces from the higher resolution
   // fits. The full-body scans supply broad facial planes only.
   const protect=Math.max(nasal*.73,lips*.84,eye*.8)
   const amount=(.73+.12*sample(19))*(1-protect)*front*smooth(y,-96,-74)*(1-smooth(y,8,24))
   surface=mix(surface,capture[i]/15,amount)
  }
  let Z=z+exterior*surface
  const angleBand=jawArea*smooth(r,20,47)*(1-smooth(r,55,73))*bell((y+69)/25)
  X+=s*angleBand*jawCorner*(f?1.45:3.4)
  X+=x*contour*chinRound*(f?.053:.081)*bell(r/35)
  Y+=contour*chinRound*(f?1.32:2.18)*bell(r/42)
  X+=s*cheek*cheeks*.59
  Z+=cheek*(1.19*malar-.18*cheeks)+contour*(projection*1.88+(f?-1.17:.59))
  Z+=malarPad*((f?.4:1.45)+.52*malar)
  // Move lids and eyeball together. Compensate for width at the pupils
  // instead of letting wider cheeks drag the eyes towards the temples.
  const dx=r-31
  X+=s*eye*(spacing*1.04-(f?1.12:1.43)-width*18+dx*eyes*.065)
  // Keep canthal height in the lid profile only. Shearing the socket here
  // would also tilt the iris and double the slope at the outer corner.
  Y+=eye*(y*(male?.018*lid+.027:lid*.064+(f?-.035:.028))+asymmetry*s*.19)
  Z=mix(Z,cornea-.012*dx*dx-.116*dx-.038*y*y,
    face*(1-smooth(abs(dx),7,16))*(1-smooth(abs(y),3,9)))
  Z+=eye*(socket*.49-(f?1.36:1.44))
  Y+=brow*(male?.55*browHeight-1.39:1.74*browHeight-(f?.72:1.61)+arch*(1.92*bell((r-39)/9)-.84)+browSlope*(r-31)*.064)
  Z+=brow*(ridge*1.10+(f?.75:1.36))
  if(male){
   X+=s*jawArea*jawWeight*smooth(r,23,47)
   X-=s*cheek*(.72+.62*malar)*smooth(r,37,57)
   X+=s*smooth(r,23,48)*(1-smooth(r,61,79))*smooth(z,-12,23)*(
     zygoma*bell((y+25)/24)+masseter*bell((y+64)/26))
   X+=x*contour*.031*chinline
   // Ease the corner into the chin instead of leaving a notch below
   // the strongest masseters on the narrowest jaw templates.
   X+=s*jawArea*bell((y+78)/18)*smooth(r,26,45)*Math.max(0,(-jaw-.03)*47)
   Z+=contour*(1.2+.35*chinRound+.34*chinline)
   Y-=contour*(.66*chinline+1.12*sample(16))
   Z+=malarPad*(masseter*.27-.32)
   if(front>.001){
    const sidewall=face*bell((r-15)/8)*bell((y+38)/9)
    const dorsum=bridge*bell((y+12)/18)
    const apex=nasal*bell(r/11)*bell((y+34)/11)
    X+=x*(dorsum*breadth+apex*(roundness-.042))+s*sidewall*(wing+.66*nostril-.52)
    X+=nasal*(asymmetry*.58)
    Y+=nasal*(up+.9*tip)+sidewall*(.72*root-.24*up)
    const projection=depth+.58*nose
    Z+=dorsum*(rise+.76*root)+nasal*(-6.2+projection)-.43*sidewall
    Z-=.94*face*bell((r-19)/3.6)*bell((y+37)/6.3)
    // Round off the upper tip without flattening the ridge profile.
    Z-=.68*apex*Math.max(0,Z-cornea-22.8)
    const lipMask=face*(1-smooth(r,21,43))*bell(mouthY/12)
    const peaks=bell((r-5)/3.9)-.56*bell(r/3.1)
    const thickness=mix(lowerLip,upper,smooth(mouthY,-1.4,1.4))
    const curve=smooth(r,6,21)*(corners+.42*lipLine+.36*s*asymmetry)
    X+=x*lipMask*(span+.032*lipWidth)
    Y+=lipMask*(heightOffset+curve+mouthY*(thickness+.04*lipHeight)
     +bow*peaks*bell((mouthY-3.8)/4.6))
    Z+=muzzle*lipDepth+lipMask*((lowerLip*2.8+.54)*bell((mouthY+5)/4.5)
     +(upper*2.2-.6)*bell((mouthY-4)/4.5)-.53*smooth(r,14,22))
    // Translate both orbits consistently. Radial width is already
    // applied above with its sign mirrored across the bridge.
    X+=s*eye*(.77+.72*spacing)
    Y+=eye*.72*socket+brow*.58*browWeight
    const t=(r-31.65)/radius,lidArc=Math.max(0,1-t*t)
    const lidY=-.44-.19*t*t+.20*slope*t+aperture*fraction*lidArc**arcPower*(1-bias*t)
    const u=(r-start)/run
    const browY=baseY+ridgeRise*smooth(u,-.08,peak)-drop*smooth(u,peak-.075,1.06)
    const hood=bell((y-lidY-1.4)/2.55)
    const crease=bell((y-lidY-fold-.75)/1.6)
    Z+=eye*lidArc*((.95-.11*fold)*hood-.23*fold*crease)
    Z+=brow*(1.65*browWidth*bell((y-browY)/5.3)-.42)
    Z+=eye*lidArc*bell((y+6.5)/2.8)*(.66+.51*ridge)
    Y+=contour*trimChin
   }
  }else{
   X+=x*bulb*nostril*.21
   Y+=nasal*(tip*1.45+(f?.85:1.59))
   const tipDepth=Z+setback-cornea
   Z+=bridge*root*1.34+nasal*(setback-.68*Math.max(0,tipDepth-22.6))
   X+=x*lips*(lipWidth*.104+.065)
   Y+=lips*(mouthY*(lipHeight*.153-(f?.157:.099))+lipLine*1.54*smooth(r,5,20))
   Z+=muzzle*lipDepth
  }
  Z-=neck*(1-smooth(z,-40,23))*(f?2:11)
  // Move the part, fringe and tips *with* the scanned scalp. No second
  // rigid hair shell, and no open perimeter at the nape or ears.
  const top=smooth(y,18,106),sides=smooth(r,39,74)
  const edge=hair*smooth(z,42,81)*(1-top)
  const tipWeight=loose?smooth(hair,.32,.92):Math.min(1,hair*1.9)
  const ends=tipWeight*smooth(-y,8,122)
  const curl=sin(.039*y+.012*z+wave*2.2)
  X+=top*(part*7+wave*3*curl)
  X+=s*hair*sides*(3.5*wave*curl+swing*3)
  Y+=top*(crown*.54+(f?-2:-6)+3.5*swing*x/81)+edge*(forehead*7+x*part*.12)
  Z+=top*swing*9+edge*3
  if(f){
   X+=ends*(s*(swing*6+wave*4*curl)+part*6)
   // The scan joins skin and hair along the jaw. Keep the forward and
   // downward pull of long tresses off the shared cheek triangles.
   const lengthMask=(loose?tipWeight:Math.min(1,hair*1.7))*smooth(-y,-20,140)
   const lock=loose?smooth(r,45,61)*(1-smooth(z,38,54))*smooth(-y,53,119):1
   Y+=lengthMask*(fall*lock+part*x*.09+wave*3*curl)
   Z+=ends*(s*part*5+wave*5)
   const textureWave=sin(.068*y+.017*z+.58*s)*smooth(-y,-34,94)
   X+=s*hair*sides*(cut===5?(tied||short?3.2:5.8)*textureWave:cut===3?-5*ends:cut===4?3.6*curl:0)
   X+=hair*sides*part*3
   Y+=hair*top*wave*x*.07
   if(cut===2||cut===4){
    X+=s*ends*(loose?1.8:short?4:2.3)
    Z+=ends*5
   }
   if(tied||short){
    const back=smooth(-y,-31,78)*smooth(r,40,74)*hair
    Z-=back*(tied?19:7)*smooth(z,-55,9)
    Z+=hair*smooth(-z,51,91)*smooth(-y,-24,90)*(tied?17:7)
    X-=s*(tied?17:8)*sides*hair*smooth(-y,-80,62)
    Y+=back*(tied?5:-2)
    // Cropping the bob reveals triangles from the original shoulder scan.
    // Tuck these into the shirt instead of lifting them with the ends.
    const hem=smooth(-y,109,143)*(1-smooth(hair,.23,.78))*(1-smooth(z,0,37))
    Y-=hem*26
    const radius=Math.hypot(X,Z+7)
    const taper=mix(1,Math.min(1,46/Math.max(radius,1)),smooth(-Y,87,119)*(1-smooth(z,5,39)))
    X*=taper
    Z=(Z+7)*taper-7
   }
   if(loose){
    // Let the long front sections fall over the collar, clear of the shoulders.
    const drape=lock*ends*smooth(z,-26,37)
    Z+=drape*(57+part*s*7)
    X+=s*ends*(-7.3+3.3*textureWave)-part*ends*.8-s*12*drape
   }
   if(!short&&!tied&&!loose){
    // Bring the outside of the bob in along the jaw, without dragging
    // the edge of the chin or the collar with the tips.
    const tips=smooth(-Y,48,120)*smooth(r,53,85)*hair
    X-=s*tips*(6.4+1.6*wave)
    Y-=tips*(4+swing)
   }
   if(jawInset||hairInset||templeOut){
    const side=smooth(r,24,52)*(1-smooth(r,57,82))
    const lowerCheek=smooth(-y,19,72)*(1-smooth(-y,82,103))*smooth(z,29,58)
    X-=s*jawInset*side*lowerCheek
    X+=s*templeOut*smooth(r,45,55)*(1-smooth(r,62,80))*bell((y-11)/33)
    const falloff=loose?bell((Y+91)/55):bell((Y+67)/47)
    X-=s*hairInset*smooth(r,59,86)*hair*falloff
   }
  }
  else{
   // Keep the temple fade close for the shorter cuts, lift one side on the others.
   const crop=cut===1||cut===5
   const tuft=hair*smooth(y,8,63)
   X+=s*tuft*sides*(crop?-6:-.5)*(.72+.28*curl)
   Y+=tuft*(crop?2.-top*8.:sin(x*.04+cut)*4.)+edge*(crop?4:-3)
   Z+=tuft*(crop?-4:4)*smooth(z,-20,69)
   const comb=smooth(y,19,55)*smooth(z,-42,68)
   if(cut===4||cut===2){
    Y+=comb*(1+sin(x*.05)*3)-top*7
    X+=top*4
   }
   if(cut===0||cut===3){
    Y-=comb*(7+sin(x*.15+wave)*2.6)
    X-=top*4
   }
   if(crop){
    Y+=comb*3
    X-=s*hair*sides*2.5
   }
  }
  p.setXYZ(i,X,Y,Z)
 }
 if(!f)fitMaleHair(base,p,id)
 if(male)fitMaleEars(base,p,id)
 const levels=fittedLevels(base,p)
 if(!f)maleHairNormals(levels,id)
 return {levels,tied,loose,part,swing,wave,forehead,cut,collarOffset,
  eyeFit:new T.Vector3(eyes,lid,slope),lipY:spec.mouth+lift*.8+heightOffset,lipZ:spec.lip+lipDepth}
}

// Fit for the short, side-swept portrait. Work from one registered
// scan so jaw, cheek and nose depth stay in the same coordinate frame.
function sidePart(base){
 const ref=base.levels[2].attributes.position
 const scan=base.profiles[1][2].attributes.position
 const p=ref.clone()
 for(let i=0;i<p.count;i++){
  const x=ref.getX(i),y=ref.getY(i),z=ref.getZ(i),r=abs(x)
  const face=smooth(z,45,80)
  const crown=smooth(y,16,102)
  const jaw=smooth(-y,21,85)*(1-smooth(-y,95,125))
  const neck=smooth(-y,62,123)
  const brow=face*bell((r-32)/23)*bell((y-18)/10)
  const nose=face*bell(x/17)*bell((y+32)/22)
  const lip=face*bell(x/26)*bell((y+64)/10)
  const socket=face*bell((r-31)/19)*bell(y/13)
  const temple=smooth(r,41,72)
  // Taper the lower cheek, give the nape a gradual slope into the collar.
  let X=x*(1-.057*jaw+.124*neck+.011*temple-.024*crown)
  let Y=y-2.35*brow+2.1*nose-.108*lip*(y+64)+1.2*jaw
  let Z=mix(z,scan.getZ(i),.86)-nose*5.4-lip*2.85
  X+=.069*x*lip-1.62*sign(x)*socket
  Y+=socket*.018*y
  Z+=face*jaw*bell(x/26)*smooth(-y,74,95)*1.25
  // The baked scan has steps at the eye rims. Round the exposed cornea
  // and blend it into the lids without moving the tear ducts.
  const dx=r-31
  const dome=87.2-.012*dx*dx-.116*dx-.038*y*y
  Z=mix(Z,dome,face*(1-smooth(abs(dx),7,16))*(1-smooth(abs(y),3,9)))
  Z+=1.74*brow+1.7*face*bell((r-39)/15)*bell((y+24)/17)-socket*1.4
  Z-=neck*(1-smooth(z,-40,23))*12
  X-=crown*5.2
  Y-=crown*(11-.027*x)
  Z+=crown*4
  const sweep=smooth(y,19,67)*smooth(z,26,82)
  Y-=sweep*(9-5*sin(x*.05))
  Z+=sweep*3.5
  p.setXYZ(i,X,Y,Z)
 }
 return {levels:fittedLevels(base,p),swept:true,eyeFit:new V(.58,-.57,-.61),part:.58,wave:-.57,swing:-.14,cut:2,lipZ:98.1,lipY:-63.1}
}

// The bob and the face share one surface. Fit them together in millimetres
// so the strands follow the cheek without widening along the jaw. Preserve
// the eye sockets, centre of the mouth, chin tip and collar.
function fitBobContour(base){
 const p=base.levels[2].attributes.position.clone()
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),r=abs(x),y=p.getY(i)
  const brow=smooth(y,12,46)
  const temple=smooth(r,44-18*brow,55-14*brow)*(1-smooth(r,59,83))*bell((y-13)/34)
  const side=smooth(r,24,51)
  const taper=smooth(-y,9,78)*(1-smooth(-y,89,126))
  const cheek=bell((y+24)/15)*(1-smooth(r,59,73))
  const hair=smooth(r,58,84)*bell((y+60)/34)
  p.setX(i,x*(1+.069*temple-side*(.052*taper+.024*cheek)+.025*hair))
 }
 return fittedLevels(base,p)
}

function fittedLevels(base,p){
 const ref=base.levels[2].attributes.position
 const surface=new T.BufferGeometry().setIndex(base.levels[2].index).setAttribute('position',p)
 surface.computeVertexNormals()
 const normal=surface.attributes.normal,original=base.levels[2].attributes.normal
 const n=new V(),v=new V()
 for(let i=0;i<p.count;i++){
  v.fromBufferAttribute(original,i)
  n.fromBufferAttribute(normal,i)
  // Split UV islands share a tangent seam. Keep the authored normals there.
  if(n.dot(v)<.8)n.copy(v)
  else n.lerp(v,.45).normalize()
  normal.setXYZ(i,n.x,n.y,n.z)
 }
 const levels=base.levels.map(src=>{
  const g=new T.BufferGeometry().setIndex(src.index)
  for(const [key,value] of Object.entries(src.attributes))g.setAttribute(key,value)
  g.setAttribute('position',p).setAttribute('normal',normal).setAttribute('restFace',ref)
  g.computeBoundingBox();g.computeBoundingSphere()
  return g
 })
 return levels
}

// Rasterize just the front of the fitted head into a small depth grid.
// Hair guides follow the individual hairline instead of floating over it.
function frontSurface(g){
 const p=g.attributes.position.array,ix=g.index.array
 const field=new Float32Array(97*81)
 for(let i=0;i<ix.length;i+=3){
  const a=ix[i]*3,b=ix[i+1]*3,c=ix[i+2]*3
  if(p[a+2]<22||p[a+1]<-29)continue
  const x=p[a],y=p[a+1],dx=p[b]-x,dy=p[b+1]-y,u=p[c]-x,v=p[c+1]-y
  const det=dx*v-dy*u
  if(abs(det)<.001)continue
  const left=Math.max(-48,Math.ceil((x+Math.min(0,dx,u))/2)),right=Math.min(48,Math.floor((x+Math.max(0,dx,u))/2))
  const top=Math.min(68,Math.floor((y+Math.max(0,dy,v))/2)),bottom=Math.max(-12,Math.ceil((y+Math.min(0,dy,v))/2))
  for(let h=bottom;h<=top;h++)for(let w=left;w<=right;w++){
   const s=((2*w-x)*v-(2*h-y)*u)/det,t=((2*h-y)*dx-(2*w-x)*dy)/det
   if(s<-.0001||t<-.0001||s+t>1.0001)continue
   const j=(h+12)*97+w+48
   field[j]=Math.max(field[j],p[a+2]*(1-s-t)+p[b+2]*s+p[c+2]*t)
  }
 }
 return (x,y)=>{
  const a=clamp(x*.5+48,0,95),b=clamp(y*.5+12,0,79)
  const k=Math.floor(a),l=Math.floor(b),j=l*97+k
  return mix(mix(field[j],field[j+1],a-k),mix(field[j+97],field[j+98],a-k),b-l)
 }
}

// One tile for all heads. Each channel has its own scale across the fibre:
// broad locks, fine fibres, local tilt and a broken secondary reflection.
// Periodic displacement keeps both seams continuous even on the bun.
let fibreTile
function hairTexture(){
 if(fibreTile)return fibreTile
 const w=1024,h=256,pixels=new Uint8Array(w*h*4)
 let seed=3097
 const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const band=n=>{
  const values=Float32Array.from({length:n},()=>rnd()-.5)
  return x=>{
   const t=x*n/w,i=Math.floor(t),f=t-i
   return mix(values[i&(n-1)],values[(i+1)&(n-1)],f*f*(3-2*f))
  }
 }
 const group=band(32),lock=band(128),tuft=band(256),thread=band(1024),shift=band(512),phase=band(16)
 const byte=x=>clamp(128+x*218,0,255)
 for(let y=0;y<h;y++){
  const a=y*2*Math.PI/h
  for(let x=0;x<w;x++){
   const b=a+phase(x)*2.1
   const u=x+6.4*sin(b)+2.7*cos(2*a+x*Math.PI/128)+1.1*sin(3*a-x*Math.PI/64)
   const v=u+1.3*cos(2*b+group(u))
   const i=(y*w+x)*4
   pixels[i]=byte(.75*group(u)+.62*lock(u)+.36*tuft(v))
   pixels[i+1]=byte(.84*thread(v)+.47*shift(v)+.53*tuft(v))
   pixels[i+2]=byte(.62*lock(u+9)+.53*shift(v+2)+.49*group(u-10))
   pixels[i+3]=byte(.7*thread(v+407)+.49*tuft(v-41)+.32*sin(b*2+tuft(v)*6))
  }
 }
 const map=new T.DataTexture(pixels,w,h)
 map.wrapS=map.wrapT=T.RepeatWrapping
 map.magFilter=T.LinearFilter
 map.minFilter=T.LinearMipmapLinearFilter
 map.anisotropy=4
 map.generateMipmaps=true
 map.needsUpdate=true
 return fibreTile=map
}

// The derivative of the cross-lock coordinate gives the strand direction
// on the actual deformed mesh, including mirrored heads.
const hairShader=`
 uniform sampler2D fibreMap;
 vec3 strandAxis(float u,vec3 pos){
  vec3 axis=dFdx(pos)*dFdy(u)-dFdy(pos)*dFdx(u);
  return axis*inversesqrt(max(1.e-22,dot(axis,axis)));
 }
 vec3 silk(vec4 texel,vec3 axis,vec3 n,vec3 eye,vec3 tint){
  vec3 light=normalize(vec3(-.43,.84,.34));
  vec3 halfWay=normalize(light+eye);
  float tilt=(texel.b-.5)*.49;
  float s=dot(axis,halfWay);
  float offset=tilt*dot(n,halfWay);
  float peak=abs(s)+offset;
  float lobe=exp(-22.*peak*peak);
  float glint=exp(-76.*peak*peak);
  float rim=pow(1.-clamp(dot(n,eye),0.,1.),3.);
  float exposure=smoothstep(-.46,.83,dot(n,light));
  float bristle=texel.r*texel.g;
  vec3 reflection=mix(vec3(.86,.89,1.),tint/(.003+max(tint.r,max(tint.g,tint.b))),.26);
  return reflection*(.002+.016*lobe+.028*glint*texel.a+.014*rim)
    *(.12+bristle*3.6)*(.19+.81*exposure);
 }
`

// Lift fine locks off the surface in the local comb direction. The first
// segment is buried in the scan. Emit into the fringe batch, not new meshes.
function wisps(g,f,style,rnd,points,uv,colors,indices){
 const {position,scalp,normal}=g.attributes
 const n=new V(),t=new V(),w=new V(),p=new V(),q=new V()
 let count=0
 for(let i=0;i<3600&&count<208;i++){
  const at=Math.floor(rnd()*position.count)
  if(scalp.getX(at)<.94)continue
  p.fromBufferAttribute(position,at)
  n.fromBufferAttribute(normal,at).normalize()
  if(p.y<16&&(!f||abs(p.x)<68||p.y< -80))continue
  if(p.z>53&&p.y<49&&abs(p.x)<62)continue
  if(n.dot(p)<59)continue
  const side=sign(p.x-(f?0:21)-style.part*12)
  const top=smooth(p.y,39,95)*smooth(p.z,-77,-12)
  if(f&&!style.tied)t.set(side*(.08+top),top-1,style.swing*.16-.18)
  else if(style.tied)t.set(side*top,.62,-1)
  else t.set(side*top,-.64*(1-top),-.82+top)
  t.x+=.52*(rnd()-.5)
  t.z+=.42*(rnd()-.5)
  t.projectOnPlane(n)
  if(t.lengthSq()<.11)continue
  t.normalize()
  w.crossVectors(n,t).normalize()
  const num=points.length/3,steps=7,len=15+rnd()*19
  const rise=1.1+3.2*rnd()**2,curl=5*rnd()-2.5,tone=.65+rnd()*1.15
  const radius=.29+rnd()**3*(p.z>58?.11:.76)
  const bend=f&&!style.tied&&p.y<40?.0018:.0058
  const roll=rnd()*2.4-1.2
  for(let j=0;j<=steps;j++){
   const u=j/steps,d=len*u,arc=sin(Math.PI*u)
   const width=radius*(1-u*.86)
   for(const s of [-1,1]){
    q.copy(p).addScaledVector(t,d)
     .addScaledVector(w,s*width+curl*arc)
     .addScaledVector(n,rise*arc-.92*(1-u)-bend*d*d+s*width*roll)
    points.push(q.x,q.y,q.z)
    uv.push(s,2+u)
    colors.push(tone,tone,tone)
   }
   const k=num+j*2
   if(j)indices.push(k-2,k-1,k,k,k-1,k+1)
  }
  count++
 }
}

// Irregular groups of fine hairs follow the fitted contour. Within a group
// roots share a direction; the shorter regrowth falls out before the tips.
function templeLocks(g,paths,f,style,rnd,points,uv,colors,indices,closeCut=false){
 const {position,restFace}=g.attributes
 const v=new V(),a=new V()
 for(const samples of paths){
  const fitted=samples.map(({p,weights})=>{
   const q=p.clone()
   const sum=weights.reduce((total,w)=>total+1/(w.d+1),0)
   for(const {i,d} of weights){
    v.fromBufferAttribute(position,i).sub(a.fromBufferAttribute(restFace,i))
    q.addScaledVector(v,1/((d+1)*sum))
   }
   return q
  })
  const guide=new T.CatmullRomCurve3(fitted)
  // Reuse the same arc-length table for every strand on this temple.
  const length=guide.getLength(),steps=Math.ceil(length)
  const contour=guide.getSpacedPoints(steps)
  const tangents=contour.map((_,i)=>new V().subVectors(contour[Math.min(i+1,steps)],contour[Math.max(i-1,0)]).normalize())
  const s=sign(fitted.at(-1).x)
  const at=new V(),n=new V(),t=new V(),across=new V(),q=new V()
  const segments=9
  for(let start=1;start<length-8;start+=1.5+5*rnd()){
   const center=contour[Math.round(start/length*steps)]
   if(closeCut&&abs(center.x)<55)continue
   const low=!f&&center.y< -5
   const side=smooth(abs(center.x),18,f?48:64)
   const fall=f&&center.y<44
   const curl=fall&&center.y> -15&&sin(start*.26+style.wave*2)>.55
   const reach=low?7+rnd()*5:fall?24+28*rnd():13+14*rnd()
   const bend=(rnd()-.45)*3.5+style.wave*1.2
   const drop=.7+rnd()**2*(low?2.9:fall?6:3.9)
   const loose=rnd()<.32
   const size=low?6:3+Math.floor(4*rnd())
   for(let i=0;i<size;i++){
    const root=start+(rnd()-.5)*3
    const len=reach*(.54+.64*rnd())+(curl?14:0)
    const spread=drop*(i?rnd()*.91:1)+(loose&&!i&&!low?1.6:0)+(!f&&center.y>34?1.8:0)
    const warp=bend+(rnd()-.5)*2.6
    const height=.48+rnd()*1.6+(loose?1.1:0)+(!f&&center.y>34?1.75:0)
    const width=i?.32+rnd()*.15:.55+.36*rnd()
    const tone=.69+.97*rnd()
    const num=points.length/3
    for(let j=0;j<=segments;j++){
     const u=j/segments,hump=sin(u*Math.PI)
     const sample=root+u*len*(low?.45:1)
     const h=clamp(sample/length,0,1)*steps,knot=Math.min(steps-1,Math.floor(h))
     at.lerpVectors(contour[knot],contour[knot+1],h-knot)
     t.lerpVectors(tangents[knot],tangents[knot+1],h-knot).normalize()
     if(sample>length)at.addScaledVector(t,sample-length)
     n.set(at.x*.012,Math.max(at.y,0)*.004,at.z*.009).normalize()
     across.crossVectors(n,t).multiplyScalar(s).normalize()
     const eyeClearance=f?1-.48*smooth(at.y,-14,-2)*(1-smooth(at.y,5,23)):1
     const inset=mix(3.6,-spread*eyeClearance,smooth(u,.02,.82))+warp*hump-(curl?3.5:0)*hump*hump*eyeClearance
     const lift=height*hump+mix(-.75,.52,u)+.65*side+(fall?1.4:0)*hump
     const radius=width*(1-.59*u*u)
     for(const edge of [-1,1]){
      q.copy(at).addScaledVector(n,lift).addScaledVector(across,inset+edge*radius)
      if(low)q.y-=u*len*.63
      if(fall)q.x-=s*u*u*spread*.23*eyeClearance
      points.push(q.x,q.y,q.z)
      uv.push(edge,4+u)
      colors.push(tone,tone,tone)
     }
     const k=num+2*j
     if(j)indices.push(k-2,k-1,k,k,k-1,k+1)
    }
   }
  }
 }
}

// Simulate a damped lock in skull space. The scalp and the separate
// silhouette strands share the same signal. Values are millimetres.
function hairMotion(head,gain){
 const offset=new V(),velocity=new V(),last=new V(),goal=new V()
 let yaw=0,pitch=0,stamp=-Infinity
 function step(t,active){
  const dt=t-stamp
  if(dt===0&&active)return
  if(!active){stamp=-Infinity;velocity.setScalar(0);offset.setScalar(0);return}
  head.updateWorldMatrix(true,false)
  const a=head.matrixWorld.elements
  const y=Math.atan2(a[8],a[10]),p=Math.atan2(a[9],Math.hypot(a[8],a[10]))
  if(dt>0&&dt<.16&&Math.hypot(a[12]-last.x,a[13]-last.y,a[14]-last.z)<.69){
   const turn=Math.atan2(Math.sin(y-yaw),Math.cos(y-yaw))
   const mirror=head.scale.x<0?-1:1
   const fore=(a[12]-last.x)*Math.sin(y)+(a[14]-last.z)*Math.cos(y)
   goal.set(-mirror*2.1*turn,-5.8*(a[13]-last.y),-1.65*(p-pitch)-1.08*fore)
   goal.multiplyScalar(gain/dt).clampLength(0,8*gain)
   const count=Math.ceil(100*dt),h=dt/count
   for(let i=0;i<count;i++){
    velocity.addScaledVector(goal,h*321).addScaledVector(offset,-h*321).multiplyScalar(Math.exp(-17*h))
    offset.addScaledVector(velocity,h)
   }
   offset.clampLength(0,8.2)
  }else{velocity.setScalar(0);offset.setScalar(0)}
  last.set(a[12],a[13],a[14]);stamp=t;yaw=y;pitch=p
 }
 return {offset,step}
}
const lockMotion=`
 uniform vec3 lockLag;
 vec3 swayLock(vec3 p,float tip){
  float endWeight=mix(.13,1.,smoothstep(18.,111.,-p.y));
  float edge=smoothstep(47.,83.,max(abs(p.x),-p.z));
  float flutter=.86+.14*sin(p.x*.118+p.z*.058);
  vec3 shift=lockLag*tip*endWeight*edge*flutter;
  // Never drag a lock across the cheeks or below the collar.
  shift.x*=mix(.26,1.,step(0.,p.x*shift.x));
  shift.y=max(-1.4,shift.y);
  shift.z*=mix(1.,.32,step(0.,shift.z)*step(p.z,0.));
  return shift;
 }
`
function fringe(g,id,f,style,hair,hairline,lag){
 const depth=frontSurface(g),points=[],uv=[],colors=[],indices=[]
 let seed=17381*(id+1)
 const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const {cut,part,wave}=style
 const split=f?part*14:18+part*12
 const count=f||style.swept?[28,18,24,31,22,27][cut]:0
 if(!f&&!style.swept)maleFringe(id,depth,rnd,points,uv,colors,indices)
 for(let i=0;i<count;i++){
  const t=(i+.38+.24*rnd())/count
  let endX=t*116-58,side=sign(endX-split)
  const root=split+side*(4+14*rnd())
  let endY,width,startX=root
  const arc=abs(endX-split)
  if(style.swept){
   startX=24+side*rnd()*10+endX*.21
   endY=clamp(35+.21*endX+2*sin(endX*.1),25,46)+rnd()*4
   width=4+4*rnd()
  }else if(cut===0||cut===3){
   // A light broken fringe or a diagonal sweep.
   endY=(cut===0?21:29)+rnd()*9+endX*(cut===0?.064:.21)
   startX=endX*.53+split*.34+(cut===0?8:24)
   width=6+5*rnd()
  }else if(cut===1||cut===5){
   endX=side*(34+abs(2*t-1)*27)
   endY=clamp((f?74:66)-abs(endX)*.8,17,58)+rnd()*8
   width=1.1+rnd()*2.3
   if(!f)endY+=cut===5?28:12
  }else{
   endX=side*(26+abs(2*t-1)*34)+split*.35
   endY=clamp((f?73:67)-arc*.65,19,63)+rnd()*4
   startX=mix(root,endX,.27)
   width=2.8+4.1*rnd()
  }
  const startY=(f?76:68)+rnd()*9
  const bend=style.swept?side*5-7:(cut===0||cut===3?-11:side*1)+wave*4
  const height=style.swept?1.25+rnd()*1.8:2.5+rnd()*3.2
  for(let w=0;w<3;w++){
   const num=points.length/3,steps=17
   const thin=w>0,drift=thin?(rnd()-.5)*8.2:0
   const tone=.68+rnd()*.63,tipY=endY-(thin?rnd()*(style.swept?2:6):0)
   for(let j=0;j<=steps;j++){
    const u=j/steps,curve=sin(u*Math.PI)
    // Loose hairs peel away from one side of a lock and taper at the tip.
    const peel=thin?curve*sin(u*5.7+tone*19+i)*(.46+.21*w):0
    const x=mix(startX,endX,u)+bend*curve+drift*u+peel
    const y=mix(startY,tipY,u)+arc*.16*curve
    const thick=thin?.075+.34*(1-u):width*(.72+.27*curve)*Math.pow(1-u,.34)
    for(const q of [-1,1]){
     const X=x+q*thick
     const z=depth(X,y)+curve*(height+(thin?.45:0))-.9*(1-u)+.24
     points.push(X,y,z)
     uv.push(q,u)
     const c=tone*(1+.09*q)
     colors.push(c,c,c)
    }
    if(!j)continue
    const k=num+j*2
    indices.push(k-2,k-1,k,k,k-1,k+1)
   }
  }
 }
 const fringeCount=indices.length
 const closeCut=!f&&!style.swept&&maleFade(id)>=1
 if(!closeCut)wisps(g,f,style,rnd,points,uv,colors,indices)
 templeLocks(g,hairline,f,style,rnd,points,uv,colors,indices,closeCut)
 const mesh=new T.BufferGeometry()
 mesh.setAttribute('position',new T.Float32BufferAttribute(points,3))
 mesh.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 mesh.setAttribute('color',new T.Float32BufferAttribute(colors,3))
 mesh.setIndex(indices)
 mesh.computeVertexNormals()
 const mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.74,transparent:true,depthWrite:false})
 mat.forceSinglePass=true
 mat.onBeforeCompile=shader=>{
  shader.uniforms.fibreMap={value:hairTexture()}
  shader.uniforms.lockLag={value:lag}
  shader.vertexShader=lockMotion+'varying vec2 strandUV;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nstrandUV=uv;transformed+=swayLock(position,.84+.36*mod(uv.y,2.));')
  shader.fragmentShader='uniform sampler2D fibreMap; varying vec2 strandUV;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   float tip=mod(strandUV.y,2.);
   float loose=step(1.,strandUV.y);
   vec4 fibre=texture2D(fibreMap,vec2(.056*strandUV.x+vColor.r,.24*tip));
   float edge=1.-smoothstep(.29,1.,abs(strandUV.x));
   float fade=1.-smoothstep(.52,.98,tip+.25*(fibre.g-.5));
   if(strandUV.y>=2.)edge*=.52;
   if(strandUV.y>=4.){
    fade=smoothstep(0.,.22,tip)*(1.-smoothstep(.5,1.,tip));
    edge=.58*(1.-smoothstep(.02,.98,abs(strandUV.x)));
   }
   diffuseColor.a*=edge*fade*mix(.97,.76,loose);
   diffuseColor.rgb*=.28+.61*fibre.r+.67*fibre.g;
  `)
 }
 mat.color.copy(hair)
 const meshHair=new T.Mesh(mesh,mat)
 meshHair.userData.fringeCount=fringeCount
 meshHair.name='Temple strands'
 return meshHair
}

// A swept knot with overlapping turns. The inside of the first turn
// sits under the crown, hiding the attachment as the head rotates.
function twist(style,hair){
 const path=[]
 const {part,wave}=style
 for(let i=0;i<=96;i++){
  const t=i/96,angle=t*Math.PI*4.8
  const r=26+5*sin(t*3.9)-18*t*t+wave*3*sin(angle)
  path.push(new V(r*cos(angle)+part*6,88+r*sin(angle)+wave*15,-49-39*t+13*sin(angle)))
 }
 const g=new T.TubeGeometry(new T.CatmullRomCurve3(path),64,19,16,false)
 const p=g.attributes.position,n=g.attributes.normal
 for(let i=0;i<p.count;i++){
  const t=g.attributes.uv.getX(i),a=g.attributes.uv.getY(i)*2*Math.PI
  const d=1.4*sin(a*7+t*21)+.8*sin(a*4-t*10)-15*smooth(t,.89,1)
  p.setXYZ(i,p.getX(i)+d*n.getX(i),p.getY(i)+d*n.getY(i),p.getZ(i)+d*n.getZ(i))
 }
 const bun=new T.Mesh(g,new T.MeshStandardMaterial({roughness:.72}))
 bun.material.onBeforeCompile=shader=>{
  shader.uniforms.fibreMap={value:hairTexture()}
  shader.vertexShader='varying vec2 knotUV;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nknotUV=uv;')
  shader.fragmentShader=hairShader+'varying vec2 knotUV;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   float lock=knotUV.y+.041*sin(12.*knotUV.x)+.32*knotUV.x;
   vec4 fibres=texture2D(fibreMap,vec2(lock,knotUV.x*2.));
   vec3 axis=strandAxis(lock,-vViewPosition);
   diffuseColor.rgb*=.29+.57*fibres.r+.62*fibres.g;
  `).replace('#include <opaque_fragment>',`
   outgoingLight+=silk(fibres,axis,normal,normalize(vViewPosition),diffuseColor.rgb);
   #include <opaque_fragment>
  `)
 }
 bun.name='Swept knot'
 bun.material.color.copy(hair)
 return bun
}

// Coverage masks in head millimetres. Drawing these once lets the mip chain
// resolve individual tips at reading distance without extra transparent meshes.
let browAtlas,skinRelief
function detailNoise(seed){
 return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}
function surfaceMap(bytes,w,h,format=T.RGBAFormat){
 const map=new T.DataTexture(bytes,w,h,format)
 map.magFilter=T.LinearFilter
 map.minFilter=T.LinearMipmapLinearFilter
 map.generateMipmaps=true
 map.anisotropy=4
 map.needsUpdate=true
 return map
}
// Two strips per style in lid coordinates, the tapers are drawn into
// coverage so that a receding lash can filter down to a subpixel.
let lashAtlas
function lashTexture(){
 if(lashAtlas)return lashAtlas
 const canvas=document.createElement('canvas')
 canvas.width=1024;canvas.height=1024
 const ctx=canvas.getContext('2d'),rnd=detailNoise(6617)
 ctx.fillStyle='#fff'
 for(let strip=0;strip<8;strip++){
  const lower=strip%2,count=lower?26:42
  ctx.setTransform(32,0,0,32,512,128*strip+14)
  for(let k=0;k<count;k++){
   const t=(k+rnd())/count
   const root=-10.7+t*23+(lower?.7:0)*(rnd()-.5)
   const lean=1.23*t-.32+.62*(rnd()-.5)
   const tuft=(lower?1.07:1.97)*(.5+.79*rnd())*(.46+.62*Math.sin(t*2.83))
   const hairs=lower?1+Math.floor(2*rnd()):2+Math.floor(3*rnd())
   for(let i=0;i<hairs;i++){
    const x=root+.46*(rnd()-.5),w=.039+.057*rnd()
    const y=tuft*(.67+.55*rnd()),tip=x+y*(lean+.47*(rnd()-.5))
    const mid=x+y*lean*.26
    ctx.globalAlpha=(lower?.72:.93)*(.5+.5*rnd())
    ctx.beginPath();ctx.moveTo(x-w,-.12)
    ctx.quadraticCurveTo(mid-w*.76,y*.62,tip,y)
    ctx.quadraticCurveTo(mid+w*.76,y*.62,x+w,-.12)
    ctx.fill()
   }
  }
 }
 const rgba=ctx.getImageData(0,0,1024,1024).data
 const coverage=new Uint8Array(1024*1024)
 for(let i=0;i<coverage.length;i++)coverage[i]=rgba[i*4+3]
 return lashAtlas=surfaceMap(coverage,1024,1024,T.RedFormat)
}
function browsTexture(){
 if(browAtlas)return browAtlas
 const canvas=document.createElement('canvas')
 canvas.width=2048;canvas.height=1024
 const ctx=canvas.getContext('2d')
 const rnd=detailNoise(73907)
 ctx.fillStyle='#fff'
 for(let tile=0;tile<8;tile++){
  ctx.setTransform(1024/52,0,0,256/20,(tile%2)*1024-6*1024/52,Math.floor(tile/2)*256+128)
  const head=12+1.45*rnd(),end=49+rnd()*2
  const tuft=.73+.22*rnd()
  for(let i=0;i<448;i++){
   const x=head+rnd()*(end-head-3)
   const t=(x-head)/(end-head)
   const upward=smooth(t,-.04,.26)
   const taper=(1-.72*smooth(t,.61,1))*(.73+.27*smooth(t,0,.19))
   const width=(2.48+.17*sin(.87*x+tile)+.12*cos(2.6*x))*taper
   const upper=rnd()<.46*upward
   const y=width*((upper?.52:-.52)+(rnd()+rnd()-1)*1.06)
   const length=(.42+.72*rnd())
   const dx=Math.min(end-x+(rnd()-.5)*2.4,(1.72+5.22*upward)*length)
   const dy=taper*(upper?-1.41:mix(4.13,1.96,upward))*length+(rnd()-.5)*1.05
   const bend=(.07+.62*rnd())*taper
   const radius=(.042+.052*rnd())*(1-.22*t)
   const nx=-dy/Math.hypot(dx,dy),ny=dx/Math.hypot(dx,dy)
   ctx.globalAlpha=(.56+.44*rnd())*tuft*(.28+.72*smooth(t,-.015,.13))
   ctx.beginPath()
   for(let k=0;k<=12;k++){
    const u=k<=6?k/6:(12-k)/6
    const offset=(k<=6?1:-1)*radius*(.43+.86*sin(u*Math.PI))*(1-u*u)
    ctx.lineTo(x+u*dx+nx*offset,y+u*dy+ny*offset+4*u*(1-u)*bend)
   }
   ctx.fill()
  }
 }
 const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data
 const coverage=new Uint8Array(canvas.width*canvas.height)
 for(let i=0;i<coverage.length;i++)coverage[i]=rgba[4*i+3]
 return browAtlas=surfaceMap(coverage,canvas.width,canvas.height,T.RedFormat)
}

// Supplemental microrelief for the existing scan. Each follicle has a shallow
// lip and an off-centre pit. Different scales separate pigment from relief.
function skinDetailTexture(){
 if(skinRelief)return skinRelief
 const size=512,mask=size-1
 const height=new Float32Array(size*size),pigment=height.slice(),heat=height.slice()
 const rnd=detailNoise(31871)
 const at=(x,y)=>(x&mask)+size*(y&mask)
 for(let i=0;i<height.length;i++)height[i]=(rnd()-.5)*.19
 for(let i=0;i<8400;i++){
  const x=rnd()*size,y=rnd()*size
  const a=.64+1.06*rnd()**2,b=a*(.97+.65*rnd())
  const slope=.43*sin(.081*x+.047*y)+(rnd()-.5)*.58
  const depth=.24+.67*rnd(),tint=.35+.65*rnd()
  const radius=Math.ceil(2*b)
  for(let j=-radius;j<=radius;j++)for(let k=-radius;k<=radius;k++){
   const id=at(Math.floor(x)+k,Math.floor(y)+j)
   const v=Math.floor(y)+j-y,u=Math.floor(x)+k-x+slope*v
   const d=u*u/(a*a)+v*v/(b*b)
   const pit=exp(-1.49*d)
   height[id]+=depth*(.32*exp(-.52*d)-pit)
   pigment[id]+=tint*(.94*pit-.12*exp(-.29*d))
  }
 }
 for(let i=0;i<1060;i++){
  const x=Math.floor(rnd()*size),y=Math.floor(rnd()*size)
  const spot=i<670,r=spot?1.1+rnd()**2*3.2:6+rnd()*17
  const amount=spot?rnd()**3*.53:rnd()-.5
  const field=spot?pigment:heat
  const radius=Math.ceil(2*r)
  for(let v=-radius;v<=radius;v++)for(let u=-radius;u<=radius;u++){
   field[at(x+u,y+v)]+=amount*exp(-(u*u+v*v)/(r*r))
  }
 }
 const pixels=new Uint8ClampedArray(size*size*4)
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=at(x,y)
  pixels[i*4]=128+196*(height[at(x-1,y)]-height[at(x+1,y)])
  pixels[i*4+1]=128+196*(height[at(x,y-1)]-height[at(x,y+1)])
  pixels[i*4+2]=128+155*pigment[i]
  pixels[i*4+3]=128+173*heat[i]
 }
 skinRelief=surfaceMap(new Uint8Array(pixels.buffer),size,size)
 skinRelief.wrapS=skinRelief.wrapT=T.RepeatWrapping
 return skinRelief
}

export function portrait(bank,id,f,number,tone,hair,player=false){
 const base=bank[Number(f)]
 const {profiles,material,spec}=base
 // Retain the reference portraits' original skin, eye fit and hair.
 const bob=!player&&id===0&&f
 const locked=player||id===0||id===31
 const shape=id===31?1:0
 const swept=!player&&!f&&id===10
 const identity=locked?null:swept?sidePart(base):fitIdentity(base,id,f)
 const levels=bob?(base.bobLevels??=fitBobContour(base)):(identity?.levels||profiles[shape])
 const flow=locked?new T.Vector4():new T.Vector4(1,identity.part,identity.wave,identity.swing)
 const eyeFit=identity?.eyeFit??new V(0,0,f?.05:-.3)
 // Open tighter lids more while retaining the individual crease and arch.
 const lidGain=player?0:1-.22*eyeFit.y-.07*eyeFit.x
 const mat=material.clone()
 const gaze=createGaze(id),pupilSize={value:2.08},lidDelay={value:0}
 const look=new T.Vector4(),mood=new T.Vector4()
 const build=player?1:(shape+Math.floor(number/5))%3
 const variant=new T.Vector4(
  [-.063,.003,.074][build]+.026*Math.sin(id*4.17),
  [.075,-.085,.045][build]+.036*Math.cos(id*6.45),
  .75*Math.sin(id*1.73),Math.sin(id*2.37))
 // #01 has a fitted contour at all three LODs. Avoid the generic jaw flare.
 if(bob)variant.set(-.063,0,0,0)
 const frame=new T.Vector4(f?1:0,spec.mouth,player?-.86:Math.sin(id*7.93),.5+.5*Math.sin(id*2.4))
 const detail=new T.Vector4(player?0:.5+.5*Math.sin(6.81*id+.4),player?0:.5+.5*Math.cos(2.2*id+.2),!player&&!f&&(number+2)%5===0?.87:0,Math.sin(id*4.1))
 const sculpt=new T.Vector3(0,0,player?0:Math.sin(id*3.8))
 const pigment=tone.clone().lerp(new T.Color(0xeebd9d),.48)
 if(!locked){
  pigment.lerp(tone,.38).multiplyScalar(.95+.11*cos(id*1.9))
  variant.set(0,0,0,0)
  frame.z=0
  sculpt.set(1,0,0)
  detail.w=0
  if(identity.loose)flow.x=2
  if(swept){
   // sculpt.x enables the matched eye, brow and complexion adjustments.
   detail.set(.38,.12,.37,.23)
   pigment.lerp(new T.Color(0xe1a480),.42)
  }else{
   detail.x=.16+.51*detail.x
   detail.y*=f?.47:.35
   detail.z=detail.z*.31+(f?0:.09)
   if(!f&&features[id+1]){
    detail.z=features[id+1][4]
    detail.y=.1+.52*detail.y+.31*(.5+.5*sin(id*2.68))
   }
   // Match the registered eye fit, with softer hair and cheek highlights.
   sculpt.y=1
   pigment.lerp(new T.Color(f?0xedb396:0xe2a986),.27)
  }
 }
 mat.onBeforeCompile=shader=>{
  skinShader(shader)
  shader.uniforms.lockLag={value:locks.offset}
  const style=!f&&!player&&features[id+1]
  const design=style&&portraitsByNumber[id+1]
  const params=(values,offset=0)=>({value:values?new T.Vector4().fromArray(values,offset):new T.Vector4()})
  shader.uniforms.eyeArc=params(design&&lidArcs[design[0]])
  shader.uniforms.eyeShape=params(design,1)
  shader.uniforms.browLine=params(design&&browLines[design[5]])
  shader.uniforms.browFit=params(design,6)
  shader.uniforms.finishFit=params(design&&finishes[design[10]])
  shader.uniforms.cropFade={value:style?maleFade(id):0}
  shader.uniforms.faceInk={value:style?new V(1,style[2],mouths[style[1]][3]):new V()}
  Object.assign(shader.uniforms,{lidGain:{value:lidGain},pupilSize,lidDelay,lashMap:{value:lashTexture()},browMap:{value:browsTexture()},surfaceDetail:{value:skinDetailTexture()},faceSeed:{value:id+1},
   fibreMap:{value:hairTexture()},tiedUp:{value:identity?.tied?1:0},eyeFit:{value:eyeFit},flow:{value:flow},traits:{value:detail},sculpt:{value:sculpt},look:{value:look},mood:{value:mood},variant:{value:variant},portraitFit:{value:frame},hairTint:{value:hair},complexion:{value:pigment}})
  const common='uniform vec4 look,mood,variant,portraitFit,traits,flow,eyeShape,eyeArc,browLine,browFit,finishFit; uniform vec3 sculpt; varying vec3 facePoint; varying float roots;varying vec2 marginFit; varying vec3 eyeView,orbitNormal;\n'
  shader.vertexShader=lockMotion+common+'attribute float scalp;attribute vec2 hairEdge;attribute vec3 restFace;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   facePoint=restFace;roots=scalp;marginFit=hairEdge;
   float r=abs(restFace.x),h=restFace.y;
   float fw=smoothstep(42.,78.,position.z);
   float jaw=smoothstep(19.,79.,-h)*(1.-smoothstep(91.,126.,-h));
   float cheek=exp(-pow(abs(h+35.)/31.,2.));
   float mouthY=h-portraitFit.y;
   float mouth=fw*exp(-pow(r/28.,4.)-pow(abs(mouthY)/14.,2.));
   float lower=fw*(1.-smoothstep(-11.,3.,mouthY));
   float bridge=fw*exp(-pow(r/18.,2.)-pow(abs(h+26.)/25.,2.));
   if(flow.x<.5){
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
   }
   float orbit=fw*exp(-pow(abs(r-31.)/16.,4.)-pow(abs(h)/9.,2.));
   transformed.x+=orbit*sign(position.x)*sculpt.z*1.65;
   transformed.y+=orbit*(h+.5)*traits.w*.18;
   transformed.x+=sign(position.x)*bridge*sculpt.z*2.1*smoothstep(0.,8.,r);
   // Relax the scan's baked upper-lid shelf onto a continuous orbital bed.
   // All gaze calculations below still use the undeformed face coordinates.
   float ex=r-31.;
   float fit=fw*(1.-smoothstep(.67,1.22,length(vec2(ex/18.,h/10.))));
   float bed=mix(87.,89.8,portraitFit.x)-.23*ex-.024*ex*ex-.019*h*h+.13*h;
   if(eyeShape.x<=0.)transformed.z+=fit*(bed-restFace.z)*mix(.89,.61,portraitFit.x);
   vec2 focus=vec2(ex-sign(position.x)*look.y*10.,h-look.z*9.);
   transformed.z+=fit*(.8*exp(-dot(focus,focus)/48.)+look.x*.36);
   transformed.y-=orbit*(look.x*.13+mood.w*.11)*(h+1.3);
   float brow=fw*exp(-pow(abs(r-31.)/21.,4.)-pow(abs(h-18.)/8.,2.));
   transformed.y+=brow*(mood.z*1.8+variant.w*.9);
   transformed.y+=mouth*smoothstep(5.,24.,r)*mood.x*3.3-lower*mood.y*3.7;
   transformed.z-=lower*mood.y*1.6;
   transformed.x+=sign(position.x)*mouth*mood.x*1.4;
   transformed+=swayLock(position,smoothstep(.42,.94,scalp));
   orbitNormal=normalize(normalMatrix*vec3(sign(position.x)*(.19+.042*ex),.048*h-.1,1.));
   eyeView=normalize((cameraPosition-(modelMatrix*vec4(transformed,1.)).xyz)*mat3(modelMatrix));
  `)
  shader.fragmentShader=common+hairShader+'uniform sampler2D lashMap,browMap,surfaceDetail;uniform float cropFade,lidGain,pupilSize,lidDelay,faceSeed,tiedUp;uniform vec3 faceInk,hairTint,complexion,eyeFit;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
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
   float cheekTone=exp(-pow(abs(r-44.)/25.,2.)-pow(abs(h+31.)/19.,2.))*front;
   float fleck=sin(11.*pore.w+sin(h*.27))*sin(.23*r+.19*h);
   diffuseColor.rgb*=vec3(1.)+skin*(vec3(.031,-.028,-.017)*cheekTone+.014*fleck);
   // Work in rest space so that the part stays anchored during gestures.
   float part=mix(24.,0.,f)+flow.y*16.;
   float u=p.x-part;
   float rear=1.-smoothstep(-85.,-25.,p.z);
   float crown=smoothstep(32.,94.,h)*(1.-rear);
   float fringe=(1.-f)*smoothstep(23.,57.,h)*smoothstep(14.,76.,p.z);
   float sweep=max(crown,fringe);
   // Gathered hair runs towards the knot and turns over much higher up.
   sweep=mix(sweep,smoothstep(75.,108.,h),tiedUp);
   float arc=atan(p.x,p.z+6.);
   float fall=arc*.63661977+h*(.0011*flow.w+.0016*sin(arc))
     +.013*flow.z*sin(.055*h+arc*2.)+.025*sin(arc*3.+.027*h);
   float crop=(h-.43*p.z+.003*p.z*p.z+.21*flow.z*p.z+2.9*sin(.07*h+.055*p.z+flow.z))/126.;
   float side=mix(crop,fall+.021*sin(h*.047+arc*2.+flow.z),f);
   float back=p.x*(1.-h*.0023)+6.*sin(.042*h+.03*p.x+flow.y)+.18*flow.z*h;
   float lift=(atan(h+9.,p.z)*77.+.0028*u*u+.14*flow.y*u+flow.z*3.1*sin(.062*u))/128.;
   // Break up long, ruler-straight grooves without moving the silhouette.
   lift+=.012*sin(18.*lift+u*.049+flow.y)*sin(u*.045+flow.w);
   side+=.009*sin(16.*side+mix(p.z,h,f)*.046+flow.z);
   float along=mix(p.z/220.,-h/214.,f);
   if(tiedUp>.5){
    side=(h+.46*p.z+.0025*p.z*p.z+.07*p.x+2.2*sin(.046*p.z+.043*h+flow.w))/115.;
    along=p.z/200.;
   }
   float sideburn=(1.-f)*smoothstep(53.,67.,r)*(1.-smoothstep(-14.,23.,h));
   float taper=(p.z-.21*h+.002*h*h+1.2*sin(.073*h+flow.w))/88.;
   vec4 lowerFibres=texture2D(fibreMap,vec2(side,along)+flow.yz);
   lowerFibres=mix(lowerFibres,texture2D(fibreMap,vec2(taper,h/140.)+flow.yz),sideburn);
   vec4 upperFibres=texture2D(fibreMap,vec2(lift,u/199.)+flow.zw);
   float backWeight=rear*(1.-tiedUp);
   vec4 backFibres=texture2D(fibreMap,vec2(back/136.,-h/172.)+flow.yw);
   float transition=smoothstep(.28,.72,sweep+.39*(upperFibres.r-.5)+.063*sin(p.z*.14+u*.11));
   vec4 fibre=mix(mix(lowerFibres,upperFibres,transition),backFibres,backWeight);
   vec3 lowerAxis=strandAxis(side,-vViewPosition);
   vec3 fadeAxis=strandAxis(taper,-vViewPosition);
   lowerAxis=mix(lowerAxis,fadeAxis*sign(dot(lowerAxis,fadeAxis)),sideburn);
   vec3 upperAxis=strandAxis(lift,-vViewPosition);
   vec3 axis=mix(lowerAxis,upperAxis*sign(dot(lowerAxis,upperAxis)),mix(sweep,transition,.65));
   vec3 backAxis=strandAxis(back,-vViewPosition);
   axis=mix(axis,backAxis*sign(dot(axis,backAxis)),backWeight);
   axis*=inversesqrt(max(1.e-8,dot(axis,axis)));
   // Use one dominant direction per tuft. Mixing coordinates across the
   // part makes false curls; mixing both at full contrast looks woven.
   float driver=mix(mix(side,taper,step(.5,sideburn)),lift,step(.5,sweep));
   float detailU=driver+.015*sin(.047*h+.023*p.x+flow.z);
   vec4 fine=texture2D(fibreMap,vec2(detailU*1.55,along+.23));
   fibre=mix(fibre,fine,.24*(1.-rear)*abs(2.*sweep-1.));
   float density=.38+.48*fibre.r+.59*fibre.g+.38*fibre.r*fibre.g;
   float groom=hair*smoothstep(.02,.52,roots);
   vec3 dye=hairTint*.79+.13*min(diffuseColor.rgb,vec3(.045));
   diffuseColor.rgb=mix(diffuseColor.rgb,dye*density,hair);
   // Feather the original dark border into small clumps and short hairs.
   // Do not move skin, eye or brow landmarks on the underlying scan.
   float zone=smoothstep(.22,.9,marginFit.x)*smoothstep(12.,28.,h+smoothstep(45.,63.,r)*57.);
   float run=r-.73*h-.47*p.z;
   float sweepAt=run+.32*marginFit.y+.86*sin(.39*run+flow.z)+.12*h;
   sweepAt+=f*(1.-smoothstep(23.,47.,r))*(.58*h-.003*u*u);
   vec4 down=texture2D(fibreMap,vec2(sweepAt/84.,marginFit.y*.027)+flow.wy);
   float roughEdge=marginFit.y+3.8*(down.r-.5)+3.6*(down.g-.5)+.66*sin(run*.55+flow.y);
   float fill=smoothstep(-2.6,4.5,roughEdge);
   float sparse=(1.-fill)*mix(.24,.69,sideburn)*(1.-.32*f);
   sparse+=.21*sideburn*smoothstep(15.,27.,-h)*smoothstep(0.,.45,down.r);
   vec3 hairSkin=complexion*skinTint(pore)*vec3(.63,.54,.49);
   diffuseColor.rgb=mix(diffuseColor.rgb,hairSkin,zone*hair*sparse);
   diffuseColor.rgb*=1.-.41*zone*(1.-hair)*smoothstep(-3.,1.,roughEdge);
   groom*=1.-zone*sparse;
   ${maleFadeShader}
   float collar=smoothstep(mix(98.,130.,f),mix(128.,161.,f),-h);
   collar=max(collar,(1.-smoothstep(-37.,15.,p.z))*smoothstep(75.,98.,-h)*(1.-hair));
   if(flow.x>1.5){
    float lining=smoothstep(32.,45.,r)*smoothstep(39.,64.,-h)*(1.-smoothstep(46.,61.,p.z));
    diffuseColor.rgb=mix(diffuseColor.rgb,hairTint*.59,lining);
    collar*=1.-lining;
   }
   diffuseColor.rgb=mix(diffuseColor.rgb,complexion*.72*skinTint(pore),collar);
   if(flow.x>.5)diffuseColor.rgb*=1.-.18*smoothstep(92.,124.,-h)*(1.-smoothstep(35.,77.,p.z))*(1.-hair);
   float lips=h-portraitFit.y-.002*r*r;
   float opening=front*(1.-smoothstep(13.,23.,r))*(1.-smoothstep(.09,.62,abs(lips)/(.61+2.4*mood.y)));
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.095,.023,.018),opening*(.18+.62*mood.y));
   float beard=(1.-f)*front*smoothstep(62.-.54*r,98.-.44*r,-h)*(1.-smoothstep(96.,114.,-h));
   float aboveMouth=front*exp(-pow(abs(h+56.)/4.5,2.)-pow(r/20.,4.));
   float stubble=traits.z*max(beard,aboveMouth*.68)*(1.-smoothstep(52.,62.,r));
   diffuseColor.rgb*=1.-stubble*(.5+.21*pore.w);
   float flush=front*exp(-pow(abs(r-40.)/17.,2.)-pow(abs(h+30.)/15.,2.));
   diffuseColor.gb*=1.-flush*traits.x*mix(.135,.067,step(.5,flow.x));
   float lipstick=front*exp(-pow(r/19.,4.)-pow(abs(lips)/6.,2.));
   diffuseColor.gb*=1.-lipstick*traits.y*(.16+.23*f);
   // Use the undeformed scan coordinates so hairs follow brow lifts and
   // the underlying face fit. Offset the two sides independently.
   float lateral=sign(p.x);
   float archT=clamp((r-13.)/37.,0.,1.);
   float browY=mix(13.45,17.25,f)+mix(2.91,3.1,f)*smoothstep(.0,.56,archT)
     -mix(2.57,2.81,f)*smoothstep(.67,1.,archT)+lateral*.24;
   browY+=.45*flow.z*(archT-.5)+.28*flow.y*sin(archT*4.);
   float browDelta=h-browY;
   float extent=(1.-smoothstep(4.2,8.4,abs(browDelta)))*smoothstep(7.,15.,r)
     *(1.-smoothstep(mix(47.,42.,f),mix(53.,48.,f),r))*front;
   vec2 localBrow=vec2((r-6.)/52.,.5+browDelta/(20.*mix(1.15,.91,f)*(1.+.093*flow.w)));
   float browDistance=browDelta;
   if(faceInk.x>.5){
    float u=(r-browFit.x)/browFit.y;
    float rise=smoothstep(-.08,browLine.z,u);
    float end=smoothstep(browLine.z-.075,1.06,u);
    float line=browLine.x+browLine.y*rise-browLine.w*end;
    line+=lateral*(.18+.27*flow.w)+.24*sin(u*6.+flow.z);
    browDistance=h-line;
    localBrow=vec2((6.5+37.*u)/52.,.5+browDistance/(19.8*browFit.z));
   }
   float tile=mod(faceSeed*3.+step(0.,p.x),8.);
   vec2 browUV=(clamp(localBrow,.01,.99)+vec2(mod(tile,2.),floor(tile*.5)))*vec2(.5,.25);
   float strand=texture2D(browMap,browUV).r;
   float browInk=extent*strand;
   browInk*=1.+faceInk.y*.23;
   if(faceInk.x>.5){
    float u=(r-browFit.x)/browFit.y;
    float ends=smoothstep(-.06,.14,u)*(1.-smoothstep(.69,1.04,u));
    float core=exp(-pow(abs(browDistance)/(3.14*browFit.z),2.));
    float bed=ends*core*(.47+.24*browFit.w);
    float taper=smoothstep(-.02,.22,u)*(1.-smoothstep(.72,1.02,u));
    browInk=front*browFit.w*(1.-(1.-bed)*(1.-strand*(.55+.45*taper)));
   }
   if(flow.x>.5){
    // Warm cheek / cool temple variation, local rather than a global tint.
    float underEye=front*exp(-pow(abs(r-30.)/16.,2.)-pow(abs(h+9.)/5.,2.));
    float temple=front*exp(-pow(abs(r-55.)/12.,2.)-pow(abs(h-6.)/25.,2.));
    diffuseColor.rgb*=1.-underEye*(.044+.108*traits.y)-temple*.057;
    diffuseColor.gb*=1.-flush*.038*(1.+flow.z);
    // Break up smooth cheeks without distributing noise over the eyes.
    float freckles=pow(max(0.,pore.z+.28),5.)*flush*traits.x;
    diffuseColor.rgb*=1.-min(.25,freckles);
    float lipShadow=front*exp(-pow(r/15.,4.)-pow(abs(lips+9.)/3.,2.));
    diffuseColor.rgb*=1.-lipShadow*(.11+.04*flow.y);
   }
   if(sculpt.x>.5){
    float orbital=front*exp(-pow(abs(h-5.)/10.,2.)-pow(abs(r-31.)/19.,4.));
    diffuseColor.rgb*=1.-(.19-.036*f)*orbital;
    float chin=front*smoothstep(46.,74.,-h);
    float ear=(1.-f)*smoothstep(59.,75.,r)*(1.-smoothstep(-1.,34.,h))*(1.-smoothstep(16.,42.,p.z));
    diffuseColor.rgb=mix(diffuseColor.rgb,complexion*.73,ear*(1.-hair)*(.37-.24*faceInk.x));
    diffuseColor.rgb*=1.-.064*chin;
    diffuseColor.gb+=vec2(.033,.026)*lipstick*(1.-.65*f);
    if(faceInk.x>.5){
     ${maleEarShader}
     // The neutral texture has one uniform horizontal lip edge. Vary
     // the peaks and tint in rest space to follow the fitted geometry.
     float vermilion=1.-smoothstep(14.,23.,r);
     float cupid=exp(-pow(abs(r-5.)/4.,2.))-.68*exp(-r*r/14.);
     float seam=lips-.38*faceInk.z*cupid;
     float body=vermilion*(1.-smoothstep(3.1,6.9,abs(seam)))*front;
     diffuseColor.rgb*=1.-vec3(.05,.01,.07)*body*(.6+traits.y);
     diffuseColor.rgb*=1.-.138*vermilion*front*exp(-seam*seam/.53);
     diffuseColor.rgb+=vec3(.012,.014,.008)*body*exp(-pow(abs(seam+3.3)/1.45,2.));
     // Keep the natural shadow just inside each nostril and the soft
     // alar crease attached to the rest landmarks, including in profile.
     vec2 wing=vec2((r-9.1)/3.72,(h+43.9-.19*(r-9.1))/1.7);
     float hollow=exp(-dot(wing,wing))*(1.-smoothstep(102.,107.,p.z));
     float recess=exp(-pow(abs(r-18.8+.12*(h+39.))/2.15,2.)-pow(abs(h+38.)/4.6,2.));
     diffuseColor.rgb*=1.-front*(.42*hollow+.103*recess);
     // Vary the shaved area from clean cheeks to a short evening shadow.
     // Follow the chin and upper lip separately. Use mip-filtered pores
     // so the shadow doesn't sparkle while a seated worker turns.
     float growth=smoothstep(.24,.54,traits.z);
     float jawLine=-h+.30*r-64.+2.5*flow.y;
     float whiskers=smoothstep(1.,18.,jawLine)*(1.-smoothstep(95.,114.,-h));
     float philtrum=exp(-pow(abs(h+55.+.16*r)/4.,2.))*smoothstep(1.,8.,r)*(1.-smoothstep(17.,26.,r));
     float scruff=max(whiskers,philtrum*.92);
     scruff*=front*(1.-smoothstep(51.,65.,r))*(1.-body)*(1.-lipstick);
     float grain=clamp(.38+1.55*pore.x+.7*pore.y+.24*pore.w,.12,1.);
     diffuseColor.rgb*=1.-vec3(.57,.53,.50)*scruff*growth*(.08+.34*grain);
     // Short nasolabial transition, not an outline around the mouth.
     float furrow=abs(r-21.-.36*(-h-44.)-.42*flow.w);
     diffuseColor.rgb*=1.-front*(.041+.095*growth)*exp(-pow(furrow/2.,2.)-pow(abs(h+53.)/12.,2.));
     float groove=exp(-pow(abs(h+79.)/4.4,2.)-pow(r/13.,2.));
     diffuseColor.rgb*=1.-front*groove*(.055+.078*growth);
    }
    diffuseColor.rgb*=1.-.12*smoothstep(92.,135.,-h);
    // Soft contact shade below the jaw and at the sides of the neck.
    float throat=smoothstep(71.,108.,-h)*(1.-smoothstep(33.,68.,p.z));
    diffuseColor.rgb*=1.-sculpt.y*throat*(1.-hair)*(.115+.09*smoothstep(25.,52.,r)+.11*faceInk.x);
    diffuseColor.gb+=sculpt.y*vec2(.019,.012)*flush;
    float cheekSide=smoothstep(36.,56.,r)*(1.-smoothstep(60.,73.,r))*exp(-pow(abs(h+22.)/27.,2.));
    diffuseColor.rgb*=1.-.11*sculpt.y*cheekSide*(1.-hair);
   }
   float wet=0.,lidMask=0.;
   vec3 reflection=vec3(0.);
   vec2 dx=dFdx(p.xy),dy=dFdy(p.xy);
   if(p.z>54.&&r>8.&&r<55.&&abs(h)<12.){
    // A shared resting-space parameterization keeps both canthi pinned,
    // including on the two original scans. Only the globe turns.
    float aa=clamp(.64*max(length(dx),length(dy)),.108,1.13);
    float center=mix(31.1-.56*f,31.65,sculpt.x);
    float halfSpan=mix(13.28-.55*f,13.06+.54*eyeFit.x,sculpt.x)+1.32*lidGain;
    if(faceInk.x>.5)halfSpan=eyeShape.x;
    float t=(r-center)/halfSpan;
    float arch=max(0.,1.-t*t);
    // Define the angle once around a level baseline. Shape the two arcs
    // separately so fuller eyes do not need a raised temporal corner.
    float tilt=.29*eyeFit.z-.22*max(eyeFit.z,0.);
    float line=h-tilt*t+mix(.64,.48,sculpt.x)+.18*t*t;
    float follow=look.z+lidDelay;
    float fullness=sin(2.91*faceSeed);
    float bow=pow(arch,.88-.036*f-.065*eyeFit.y+.096*fullness+faceInk.x*.09*flow.y);
    float upper=mix(3.48+.87*f,3.88+.48*f+.42*eyeFit.y,sculpt.x);
    upper=(upper+lidGain*(1.35-.17*f)+follow*5.6-.76*mood.w+.1*lateral*sin(faceSeed))*bow*(1.-(.129+.122*eyeFit.x+.05*fullness)*t);
    float lower=-(3.23+.35*f+.11*fullness+.57*lidGain-follow*2.2-.41*mood.w)*pow(arch,.96+.11*eyeFit.x)*(1.+(.149-.074*eyeFit.y)*t);
    if(faceInk.x>.5){
     // Move each margin about a common eye line. Both arcs converge
     // on the same two corners even during blinks and downwards glances.
     bow=pow(arch,eyeArc.x);
     upper=(eyeShape.y*eyeShape.w+follow*5.6-.76*mood.w+.09*lateral*sin(faceSeed))*bow*(1.-eyeArc.z*t);
     lower=-(eyeShape.y*(1.-eyeShape.w)-follow*2.2-.41*mood.w)*pow(arch,eyeArc.y)*(1.+eyeArc.w*t);
     line=h-.20*eyeFit.z*t+.44+.19*t*t;
    }
    float close=smoothstep(.018,.96,look.x);
    float seam=mix(lower,upper,.17);
    float nasal=smoothstep(.56,.965,-t)*arch;
    float top=mix(upper-.69*nasal,seam,close)-line;
    float bottom=line-mix(lower-.45*nasal,seam,close);
    float corner=1.-smoothstep(.84,1.024,abs(t));
    float aperture=corner*(1.-smoothstep(.88,.988,-t+.026*line))*(1.-smoothstep(.84,1.,close))*smoothstep(-aa,aa,min(top,bottom));
    lidMask=(1.-smoothstep(.81,1.13,length(vec2((r-31.)/20.,(h-.1)/9.7))))*smoothstep(54.,66.,p.z);

    // Rounded lid roll, changing crease depth and the pink lower margin.
    vec3 lidSkin=complexion*vec3(.86,.715,.678)*skinTint(pore)*(1.-.107*sculpt.x);
    float fold=line-upper-(.67+(1.18+.37*fullness)*bow+.37*eyeFit.y+.23*t+.14*lateral*arch)+.84*close*bow;
    if(faceInk.x>.5)fold=line-upper-(.59+eyeShape.z*(.72*bow+.32)+.69*t+.11*lateral*arch)+.8*close*bow;
    float crease=exp(-pow(abs(fold)/(.32+.46*aa),2.));
    float roll=exp(-pow(abs(top+1.04)/1.12,2.));
    float rim=exp(-pow(abs(bottom+.39)/(.41+.33*aa),2.))*(1.-close);
    float trough=exp(-pow(abs(bottom+2.02+.68*t)/(.48+.6*aa),2.));
    float socket=exp(-pow(abs(line-upper-.6)/3.38,2.));
    float creaseInk=.28*smoothstep(-.98,-.34,t);
    if(faceInk.x>.5){
     creaseInk=(.08+.34*smoothstep(.5,2.8,eyeShape.z))*smoothstep(-.35-.27*eyeShape.z,.14,t);
     crease=mix(crease,exp(-fold*fold*.67),.34);
     trough*=.57+.33*traits.y;
     float pad=exp(-pow(abs(bottom+2.1)/1.29,2.));
     float hollow=exp(-pow(abs(bottom+3.7+.73*t)/1.04,2.));
     lidSkin*=vec3(.99,1.,1.02)*(1.+corner*bow*(.12+.068*flow.z)*(pad-.65*hollow));
     lidSkin*=1.-.22*exp(-pow(abs(fold-1.2)/3.1,2.))*corner;
    }
    lidSkin*=1.-(.27*socket+(creaseInk*crease-.165*roll)*corner)*(1.-.75*close);
    lidSkin*=1.-corner*(.106*trough*bow+.14*(1.-bow));
    lidSkin+=corner*(vec3(.053,.04,.036)*exp(-pow(abs(bottom+1.05)/.41,2.))
     -vec3(.08,.084,.07)*rim);
    float inner=1.-smoothstep(.065,.26,length(vec2(t+.888,(line+.17)*.083)));
    float canthus=exp(-pow(abs(line+.19+3.8*(t-.98))/(.4+aa),2.))*smoothstep(.76,.92,t)*(1.-smoothstep(.91,1.17,t));
    lidSkin*=1.-vec3(.19,.33,.26)*canthus;
    float nasalFold=exp(-pow(abs(line-1.16-11.*(t+.88))/(.67+aa),2.));
    lidSkin*=1.-vec3(.13,.34,.32)*inner*(1.-.76*close);
    lidSkin*=1.-.28*nasalFold*inner*(1.-close);
    lidSkin+=vec3(.041,.032,.024)*roll*close*bow;
    vec3 base=mix(diffuseColor.rgb,lidSkin,lidMask);

    // Rotate the iris on a sphere. The visible disc narrows on sideways
    // glances and the shaded limbus follows the same surface as the pupil.
    vec2 local=vec2(p.x-lateral*(center-1.14+faceInk.x*.38),h+.23-faceInk.x*.54);
    vec2 angle=vec2(look.y-lateral*(look.w-.03),look.z*.87);
    vec2 tangent=vec2(local.x*(1.-.12*lateral*angle.x),local.y);
    vec3 sphere=vec3(tangent,sqrt(max(.01,121.-dot(tangent,tangent))));
    vec2 ca=cos(angle),sa=sin(angle);
    vec2 q=vec2(ca.x*sphere.x-sa.x*sphere.z,
      ca.y*sphere.y-sa.y*(sa.x*sphere.x+ca.x*sphere.z));
    float d=length(q);
    float radius=5.71+.13*sin(faceSeed*2.7)+.19*f+(.34+.10*f)*lidGain;
    if(faceInk.x>.5)radius=6.02+.22*cos(faceSeed*2.1);
    float iris=1.-smoothstep(radius-.23-aa,radius+.23+aa,d);
    float shade=.29+.71*smoothstep(-.45,4.6,top);
    float globeLight=(1.-.45*t*t)*shade*(.78+.22*smoothstep(-.3,1.6,bottom));
    vec3 white=mix(vec3(.584,.54,.522),vec3(.346,.221,.194),smoothstep(.27,.93,abs(t)));
    if(faceInk.x>.5){
     white*=vec3(.84,.80,.78)*(1.-.25*smoothstep(.54,.91,abs(t)));
     globeLight*=.76+.24*smoothstep(-.1,2.5,bottom);
    }
    // Recess the lacrimal lake under the nasal fold, keeping its light
    // off the iris. Faint branching veins fade out beyond close-up range.
    float duct=1.-smoothstep(-.82,-.689,t-.022*line+.025*line*line);
    float vein=1.22+.57*sin(t*7.+faceSeed)+.19*sin(t*17.+lateral);
    float trace=abs(bottom-vein-.1*sin(t*52.));
    float vessel=exp(-pow(trace/(aa+.061),2.))*smoothstep(.38,.78,abs(t));
    white.gb*=1.-.14*vessel*(1.-smoothstep(.12,.48,aa));
    white=mix(white,vec3(.517,.183,.147)*(.87+.21*sin(21.*t+line)),duct);
    float theta=atan(q.y,q.x+.00001)/6.2831853;
    float level=clamp(log2(aa*165./max(d,1.)),0.,6.);
    vec2 uv=vec2(theta+faceSeed*.317+.035*lateral,d*.045);
    vec3 rays=textureLod(fibreMap,uv,level).rgb-.5;
    vec3 spokes=textureLod(fibreMap,uv*vec2(2.,1.3)+rays.y*.015,level+1.).rgb-.5;
    // Uneven collarette and amber pigment are locked to the moving iris.
    float clearIris=1.-smoothstep(.16,.55,aa);
    float irisNotch=.18*sin(82.*theta+faceSeed)+.11*sin(136.*theta-.64*faceSeed);
    float ring=exp(-pow(abs(d-pupilSize-.76+.6*rays.z+irisNotch*clearIris)/.56,2.));
    vec3 brown=mix(vec3(.017,.008,.007),vec3(.053,.024,.013),.5+.45*cos(faceSeed*2.19));
    brown*=clamp(.91+1.32*rays.r+.87*spokes.g+.32*ring-.096*q.y,.33,1.81);
    brown+=vec3(.021,.009,.002)*ring*clearIris*(.65+.62*rays.r+.27*spokes.z);
    brown=mix(brown,vec3(.008,.006,.006),smoothstep(radius-1.48,radius-.13,d+.31*rays.g));
    brown=mix(vec3(.003,.002,.003),brown,smoothstep(pupilSize-.12-aa,pupilSize+.12+aa,d));
    vec3 eye=mix(white,brown,iris)*globeLight;
    wet=aperture*lidMask;
    diffuseColor.rgb=mix(base,eye,wet);

    // The lash fan curves out from the lid; only the roots form a dark line.
    float rootsBand=exp(-pow(abs(top)/(.47+.17*f+.31*aa+.074*smoothstep(-.18,.64,t)),2.));
    float fan=t*13.+.19*sin(t*9.+faceSeed);
    float strip=mod(faceSeed+(lateral+1.)*.5,4.)*2.;
    float scale=.89+.21*f+.095*cos(faceSeed);
    float curl=mix(1.,-.87,close);
    float up=clamp(-top/scale*sign(curl)/max(.13,abs(curl)),-.41,3.45);
    float down=clamp((-bottom-.29)/(1.33*scale),-.41,3.45);
    float lod=clamp(log2(aa*46.),0.,5.);
    float lashes=textureLod(lashMap,vec2(.5+fan/32.,(strip+(up+.44)*.25)/8.),lod).r;
    float sparse=textureLod(lashMap,vec2(.5+fan/32.,(strip+1.+(down+.44)*.25)/8.),lod).r;
    float hairs=(.97*lashes*smoothstep(.03,.27,abs(curl))+.62*sparse*(1.-close)*smoothstep(-.73,-.08,t))*(1.-smoothstep(.2,.94,aa));
    float density=corner*lidMask*smoothstep(-1.,-.46,t);
    float ink=1.-(1.-.92*rootsBand)*(1.-min(.96,hairs));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.016,.008,.006),density*ink);

    // A small split window reflection slides across the cornea with the
    // observer. Upper lid and lashes occlude it, including during blinks.
    vec2 gl=q*.72+local*.28-vec2(-1.46,1.04)-normalize(eyeView).xy*3.36;
    gl.y+=gl.x*.14;
    float pane=1.-smoothstep(-aa,aa,max(abs(gl.x)-.42,abs(gl.y)-.325));
    pane*=.43+.57*smoothstep(.04,.14+aa,abs(gl.x+.105));
    float film=exp(-dot(gl,gl)*.18);
    float bounce=exp(-pow(abs(d-4.86)/.41,2.))*smoothstep(2.6,5.5,-q.y);
    film+=bounce*(.31+.56*rays.r)*smoothstep(.04,1.24,bottom);
    float meniscus=exp(-pow(abs(bottom-.13)/(.105+.46*aa),2.))*smoothstep(.05,.62,abs(t));
    meniscus*=.56+.27*sin(24.*t+faceSeed)+.15*sin(73.*t);
    float tear=exp(-pow(abs(t+.816)*25.,2.)-pow(abs(line+.48)*2.2,2.));
    reflection=vec3(.84,.91,1.)*wet*(1.-density*ink)*(
      ((.43+.16*faceInk.x)*pane+.033*film+.085*exp(-dot(gl+vec2(.85,.27),gl+vec2(.85,.27))*16.))*smoothstep(.12,1.23,top)+meniscus*.19+tear*.178);
   }
   // Restore some of the shaded skin under the original painted brows.
   float undercoat=extent*(1.-smoothstep(2.,7.,abs(browDelta)));
   vec3 browBase=complexion*vec3(.82,.72,.68)*skinTint(pore);
   if(faceInk.x>.5){
    // Lift the baked dark arch before drawing the new, independently
    // positioned eyebrow. Keep the socket shadow below the brow bone.
    float feather=smoothstep(6.8,11.7,h)*(1.-smoothstep(19.,26.,h));
    float lift=feather*smoothstep(6.,13.,r)*(1.-smoothstep(47.,55.,r))*front;
    vec3 skinBase=browBase*(.67+.30*smoothstep(7.,22.,h));
    diffuseColor.rgb=mix(diffuseColor.rgb,max(diffuseColor.rgb,skinBase),.985*lift);
    diffuseColor.rgb*=1.-.155*exp(-pow(abs(browDistance+2.5)/4.6,2.))*extent;
   }else diffuseColor.rgb=mix(diffuseColor.rgb,max(diffuseColor.rgb,browBase),undercoat*mix(.085,.128,f));
   vec3 browColor=min(vec3(.047,.035,.031),vec3(.014,.008,.006)+.32*hairTint);
   diffuseColor.rgb=mix(diffuseColor.rgb,browColor,browInk*mix(.965,.856,f));
   // Relief stays in millimetres. Soften the fine pores on the lids, lips
   // and lower neck. Preserve the tear film and the moving pupil.
   vec2 dermalUV=tissue/48.+fract(vec2(faceSeed*.31,faceSeed*.237));
   if(faceInk.x>.5)dermalUV/=finishFit.x;
   vec4 pits=texture2D(surfaceDetail,dermalUV)-.5;
   vec4 fineSkin=texture2D(surfaceDetail,vec2(-dermalUV.y,dermalUV.x)*1.62)-.5;
   pits.xy+=vec2(fineSkin.y,-fineSkin.x)*.49;
   pits.z+=.24*fineSkin.z;
   float noseZone=front*(1.-smoothstep(10.,23.,r))*exp(-pow(abs(h+27.)/23.,2.));
   float delicate=front*exp(-pow(abs(r-31.)/21.,4.)-pow(abs(h)/10.,2.));
   float faceSkin=skin*(1.-wet)*(1.-.88*lipstick)*(1.-.81*delicate)*(1.-browInk);
   float relief=faceSkin*(.68+.32*flush+.21*noseZone)*(.61+.39*smoothstep(-112.,-63.,h));
   if(faceInk.x>.5){
    relief*=finishFit.y;
    float pigment=smoothstep(.024,.24,pits.z+.082*pore.w+.28*pits.w);
    float bridge=exp(-pow(abs(h+17.)/8.,2.))*front;
    float flecks=.62*finishFit.w*max(flush,bridge*.7)*pigment;
    diffuseColor.rgb*=1.+faceSkin*(finishFit.z*vec3(.04,.008,-.123)
      -vec3(.45,.61,.74)*flecks+vec3(.078,-.032,-.022)*flush*finishFit.w);
    float noseSide=abs(r-(9.+.16*max(0.,-h)));
    float ridge=exp(-pow(noseSide/5.,2.)-pow(abs(h+19.)/21.,2.));
    float cheekBone=exp(-pow(abs(r-46.)/16.,2.)-pow(abs(h+48.-.46*(r-46.))/16.,2.));
    diffuseColor.rgb*=1.-faceSkin*front*(.13*ridge+(.087+.12*traits.z)*cheekBone);
    // Larger, sparse pigment clusters have their own frequency. Filter
    // them out at distance, separately from the fine pore normal field.
    vec4 mottling=texture2D(surfaceDetail,dermalUV*.33)-.5;
    float clusters=smoothstep(.052,.24,mottling.z+.21*mottling.w+.08*pore.z);
    float pigmentZone=max(flush,.74*bridge)*finishFit.w*faceSkin*.51;
    diffuseColor.rgb*=1.-pigmentZone*(clusters*vec3(.43,.55,.63)+mottling.w*vec3(-.13,.19,.26));
    float marks=smoothstep(.62,.9,finishFit.w);
    vec2 spot=vec2(p.x-sign(flow.z)*(26.+12.*flow.w),h+19.-11.*flow.y);
    float mole=exp(-dot(spot,spot)/(.46+.37*abs(flow.w)));
    diffuseColor.rgb*=1.-.66*marks*front*mole*faceSkin;
   }
   // Low-frequency colour is independent of pore normals. The texture is
   // anchored to the scan so the cheeks do not shimmer on a head turn.
   float perfusion=faceSkin*front*max(noseZone*.76,flush)*(.52+pits.w*.34+pore.z*.23);
   diffuseColor.rgb*=1.+relief*(vec3(.246,-.045,-.137)*pits.w-.47*pits.z)+perfusion*vec3(.042,-.039,-.036);
  `).replace('#include <normal_fragment_maps>',`
   #include <normal_fragment_maps>
   if(lidMask>.001)normal=normalize(mix(normal,normalize(orbitNormal),lidMask*mix(1.,.27+.73*wet,faceInk.x)));
   normal=skinNormal(normal,-vViewPosition,tissue,pore.xy*skin*.84*(1.-wet)+pits.xy*relief*.73);
  `).replace('#include <roughnessmap_fragment>',`
   #include <roughnessmap_fragment>
   roughnessFactor=mix(clamp(roughnessFactor,.5+.095*sculpt.y,.79)+pore.z*.13,.63,wet);
   roughnessFactor=clamp(roughnessFactor+relief*(pits.z*.3-.108-.089*noseZone),.24,.92);
   if(faceInk.x>.5)roughnessFactor=clamp(roughnessFactor+faceSkin*(.14*(finishFit.x-1.)+.09*finishFit.w-.032),.30,.9);
   roughnessFactor=mix(roughnessFactor,.78,max(groom,browInk));
   roughnessFactor=mix(roughnessFactor,.37,wet*.66);
  `).replace('#include <opaque_fragment>',`
   float rimLight=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
   outgoingLight+=skin*(1.-wet)*rimLight*rimLight*diffuseColor.rgb*vec3(.087,.036,.021);
   outgoingLight+=reflection;
   outgoingLight+=silk(fibre,axis,normal,normalize(vViewPosition),hairTint)*groom*(1.-collar);
   #include <opaque_fragment>
  `)
 }
 const head=new T.Mesh(levels[2],mat)
 head.name='Office / portrait '+String(id+1).padStart(2,'0')
 head.userData.preserved=locked
 const locks=hairMotion(head,player?0:identity?.tied?.46:f?1:.39)
 head.userData.lockLag=locks.offset
 const fringeMesh=identity?fringe(levels[2],id,f,identity,hair,base.hairline,locks.offset):null
 if(fringeMesh)head.add(fringeMesh)
 const knot=identity?.tied?twist(identity,hair):null
 if(knot)head.add(knot)
 head.scale.set(!player&&number%2?-.001:.001,.001,.001)
 head.position.set(0,player?.09:.11,player?.009:.004)
 head.userData.gaze=gaze.state
 let level=2
 head.userData.animate=(t,talking,distance,pose,cam)=>{
  if(!player){
   const next=distance<2.45+(level===2?.27:0)?2:distance<8+(level===1?.65:0)?1:0
   if(level!==next)head.geometry=levels[level=next]
   if(fringeMesh){
    if(knot)knot.material.color.copy(hair)
    fringeMesh.visible=level>0
    // The silhouette fibres are smaller than a pixel beyond the near LOD.
    fringeMesh.geometry.setDrawRange(0,level===2?Infinity:fringeMesh.userData.fringeCount)
    fringeMesh.material.color.copy(hair)
   }
  }
  if(!player){
   locks.step(t,level>0&&distance<6.5)
   if(knot){knot.rotation.z=locks.offset.x*.003;knot.rotation.x=locks.offset.z*.003}
  }
  const eye=gaze.update(t,pose,talking,head,level?cam:null)
  look.set(eye.blink,eye.yaw,eye.pitch,eye.vergence)
  pupilSize.value=eye.pupil
  lidDelay.value=eye.lidPitch-eye.pitch
  mood.set(eye.smile-.46,eye.jaw,eye.lift-(pose?.tension||0),eye.squint)
 }
 return {mesh:head,collarOffset:swept?-.009:identity?.collarOffset??0,point:new V(0,identity?.lipY??spec.mouth+variant.w*3+variant.z*2.1,identity?.lipZ??spec.lip),look}
}

// Coordinates are in head space, in millimetres. Positive yaw looks
// towards +X. Keep each actor's fixations independent and time based.
function createGaze(id){
 let seed=(id+17)*2741
 const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
 const target=new V(),local=new V()
 const state={yaw:0,pitch:0,lidPitch:0,vergence:.035,blink:0,lift:0,focus:'',pupil:2.03,smile:.49,jaw:0,squint:0}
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
    yaw=(random()-.5)*.044;pitch=step%5===3?-.066:.003
    hold=step%5===3?.19+random()*.19:.58+random()*.76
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
  if(camera&&focus==='visitor'){
   local.copy(camera.position);head.worldToLocal(local)
   local.y+=3;local.z-=75
   const range=Math.max(230,local.length())
   if(local.z>0){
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
  // The upper lid settles a little later than a vertical saccade.
  state.lidPitch=reset?state.pitch:T.MathUtils.damp(state.lidPitch,state.pitch,19,dt)
  state.vergence=T.MathUtils.damp(state.vergence,depth,15,dt)
  state.lift=T.MathUtils.damp(state.lift,1.45*(pose?.think||0)+.81*(pose?.report||0)+(talking?.68+.54*Math.sin(phase*4.1):0),8,dt)
  state.pupil=T.MathUtils.damp(state.pupil,2.32-depth*5+.072*Math.sin(phase*1.6),5,dt)
  return state
 }
 function sinDrift(t){return Math.sin(t*8.3)+.4*Math.sin(19.1*t)}
 return {state,update}
}

// Fit the neck to the shirt in the suit's rest frame. The jaw follows the
// head, the base follows the upper spine, and the area in between can twist.
function collarFit(head,geometry,frame,player,spine,classic){
 const toBody=new T.Matrix4().copy(player.matrixWorld).invert().multiply(head.matrixWorld)
 const toHead=toBody.clone().invert()
 const bind=new T.Matrix4().copy(spine.matrixWorld).invert().multiply(head.matrixWorld)
 const pos=geometry.attributes.position,weights=new T.BufferAttribute(new Float32Array(2*pos.count),2)
 const v=new V()
 for(let i=0;i<pos.count;i++){
  v.fromBufferAttribute(pos,i)
  const {x,y,z}=v
  // Round the crease on the underside of the jaw without moving the
  // chin, ears or facial landmarks. Coordinates here are centimetres.
  const under=(1-smooth(Math.abs(x),.7,4.1))*Math.exp(-(((y+12.95)/1.12)**2+((z-6.67)/1.22)**2))
  v.y-=.61*under
  v.z+=.43*under
  const throat=1-smooth(z,6.76,9.26)
  const back=1-smooth(z,-3.5,2.1)
  const soft=throat*smooth(-y,8.5-3.3*back,13.65-4.2*back)
  if(!soft)continue
  v.applyMatrix4(toBody)
  const rim=classic?1.601-.68*v.z:1.554-.32*v.z
  const above=v.y-rim
  const anchor=soft*(1-smooth(above,-.002,.065))
  // Preserve the shape of the tendons above the band, blending to an
  // oval at the neckline. The lower rings are tucked under the shirt.
  const a=Math.atan2(x,z+.48),front=Math.cos(a),side=Math.sin(a)
  const tuck=smooth(-above,0,.049)
  const width=(classic?.048:.055)-.012*tuck
  const depth=(classic?.043:.060)-.016*tuck
  const center=classic?.003:.001
  const fit=soft*(1-smooth(above,-.001,.051))*throat
  // A slight taper under the jaw, with the muscle running diagonally
  // from below the ear to the inner end of the collarbone.
  const along=smooth(-y,7.6,16.8)
  const ridge=Math.exp(-(((Math.abs(a)-1.57+along)/.26)**2))
  const rise=soft*smooth(above,0,.021)
  const hollow=Math.exp(-(((y+11.75)/3.1)**2))
  v.x=mix(v.x,side*width,fit)+side*rise*(.0026*ridge-.0048*hollow)
  v.z=mix(v.z,center+front*depth,fit)+front*rise*(.002*ridge-.003*hollow)
  v.applyMatrix4(toHead)
  pos.setXYZ(i,v.x,v.y,v.z)
  const collar=1-smooth(above,-.004,.027)
  const jaw=smooth(z,1.2,6.7)*smooth(y,-16,-12)
  weights.setXY(i,anchor,soft*(.41*collar+.29*jaw))
 }
 geometry.setAttribute('neckFit',weights)
 geometry.computeVertexNormals()
 return ()=>frame.copy(head.matrixWorld).invert().multiply(spine.matrixWorld).multiply(bind)
}

// The executive is a separate multi-mesh head. Keep the eye and lip
// landmarks in the model's native centimetres, independent of staff IDs.
export async function executivePortrait(loader,startup){
 const tex=new T.TextureLoader()
 const [driver,face,normal,eyebrows,hair,eye,iris]=await Promise.all([
 startup?startup.model(loader,'/assets/driver.glb'):loader.loadAsync('/assets/driver.glb'),
 ...['','Normal','Brow','Hair','Eye','Iris'].map(n=>{
  const path='/assets/driver'+n+'.jpg'
  return startup?startup.texture(tex,path):tex.loadAsync(path)
 })
 ])
 for(const map of [face,normal,eyebrows,hair,eye,iris])map.flipY=false
 for(const map of [face,eye,iris])map.colorSpace=T.SRGBColorSpace
 prepareSkin(face.image)
 const head=driver.scene
 head.name='Executive portrait'
 head.scale.setScalar(.00935)
 const faceGeometry=head.getObjectByName('MI_Face').geometry
 const neckMatrix=new T.Matrix4()
 function fitCollar(player,spine,classic){
  head.position.set(0,classic?.092:.107,classic?-.009:-.003)
  player.updateMatrixWorld(true)
  return collarFit(head,faceGeometry,neckMatrix,player,spine,classic)
 }

 const material=opts=>new T.MeshStandardMaterial(opts)
 const eyes=material({map:eye,roughness:.31})
 const irisShift=new T.Vector2(),blink={value:0}
 eyes.onBeforeCompile=shader=>{
 shader.uniforms.iris={value:iris};shader.uniforms.irisShift={value:irisShift}
 shader.uniforms.blink=blink
 shader.vertexShader='uniform float blink;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n transformed.z-=.29*blink;')
 shader.fragmentShader='uniform sampler2D iris; uniform vec2 irisShift;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
 #include <map_fragment>
 vec2 d=vMapUv-vec2(.5)-irisShift;
 float r=length(d);
 vec3 pigment=texture2D(iris,d*3.1+.5).rgb*vec3(1.28,1.45,1.61);
 pigment=mix(vec3(.004),pigment,smoothstep(.054,.067,r));
 vec3 sclera=mix(diffuseColor.rgb,vec3(.64,.595,.535),.46);
 diffuseColor.rgb=mix(pigment,sclera,smoothstep(.139,.157,r));
 vec2 catchlight=d+irisShift*.75-vec2(.045,-.06);
 diffuseColor.rgb+=vec3(.65,.71,.81)*(1.-smoothstep(.008,.025,length(catchlight)));
 diffuseColor.rgb+=vec3(.26,.22,.18)*(1.-smoothstep(.004,.014,length(catchlight-vec2(-.046,.018))));
 `)
 }
 const mats={
 MI_Face:material({map:face,normalMap:normal,normalScale:new T.Vector2(.55,-.55),roughness:.62}),
 MI_EyeL:eyes,MI_EyeR:eyes,MI_Teeth_Baked:material({color:0xb0a498}),
 M_Brow:material({color:0x382922,alphaMap:eyebrows,side:T.DoubleSide,alphaTest:.016,transparent:true,depthWrite:false,roughness:.83}),
 M_Hair:material({color:0x30231e,alphaMap:hair,side:T.DoubleSide,alphaTest:.128,alphaToCoverage:true,roughness:.76}),
 M_Shell:material({color:0x2e211c,roughness:.85,transparent:true,depthWrite:false,vertexColors:true})}
 // The card coverage is packed into red in both driver atlases.
 for(const mat of [mats.M_Hair,mats.M_Brow]){
  mat.onBeforeCompile=shader=>{
   shader.vertexShader='varying float strandFade;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    strandFade=smoothstep(-12.1,-7.4,position.y-.43*abs(position.x));
   `)
   shader.fragmentShader='varying float strandFade;\n'+shader.fragmentShader.replace('#include <alphamap_fragment>',
    'diffuseColor.a *= smoothstep(.025,.59,texture2D(alphaMap,vAlphaMapUv).r)*strandFade;').replace('#include <alphatest_fragment>',`
     #include <alphatest_fragment>
     #ifdef ALPHA_TO_COVERAGE
      diffuseColor.a*=strandFade;
     #endif
    `)
  }
 }
 // Taper the root layer back from the hairline. The strand cards carry
 // the visible edges, including the temples and the sideburns.
 const cap=head.getObjectByName('M_Shell').geometry
 const roots=cap.attributes.position,edge=new Map(),points=[],ids=[],weld=new Map()
 for(let i=0;i<roots.count;i++){
  const p=new V().fromBufferAttribute(roots,i)
  const key=p.toArray().map(n=>Math.round(n*1000)).join()
  if(!weld.has(key))weld.set(key,i)
  ids.push(weld.get(key))
  points.push(p)
 }
 const tri=cap.index.array
 for(let i=0;i<tri.length;i++){
  const a=ids[tri[i]],b=ids[tri[i%3===2?i-2:i+1]]
  const key=Math.min(a,b)*roots.count+Math.max(a,b)
  if(!edge.delete(key))edge.set(key,[a,b])
 }
 const border=[...new Set([...edge.values()].flat())].map(i=>points[i])
 const coverage=new Float32Array(4*roots.count).fill(1)
 for(const [i,v] of points.entries()){
  let d=Infinity
  for(const p of border)d=Math.min(d,p.distanceToSquared(v))
  const weight=smooth(Math.sqrt(d),1.04,3.65)
  // At the nape fade into the short hairs already present on the skin.
  // The shell has very few vertices here, so keep its tips inside the scalp.
  const nape=smooth(v.y-.46*Math.abs(v.x),-10.1,-5.6)
  coverage[4*i+3]=weight*nape
  roots.setXYZ(i,v.x*(.923+.053*weight)*(.9+.1*nape),v.y-.28*(1-weight),v.z*(.915+.064*weight)*(.87+.13*nape))
 }
 cap.setAttribute('color',new T.BufferAttribute(coverage,4))
 mats.MI_Face.color.setRGB(1.36,1.57,1.62)
 mats.MI_Face.onBeforeCompile=shader=>{
  skinShader(shader)
  shader.uniforms.blink=blink
  shader.uniforms.neckMatrix={value:neckMatrix}
  shader.vertexShader=`
   varying vec3 faceBind;
   varying float lidSeam,collarShade;
   uniform float blink;
   uniform mat4 neckMatrix;
   attribute vec2 neckFit;
  `+shader.vertexShader.replace('#include <beginnormal_vertex>',`
   #include <beginnormal_vertex>
   objectNormal=normalize(mix(objectNormal,mat3(neckMatrix)*objectNormal,neckFit.x));
  `).replace('#include <begin_vertex>',`
   #include <begin_vertex>
   faceBind=position;
   transformed=mix(position,(neckMatrix*vec4(position,1.)).xyz,neckFit.x);
   collarShade=neckFit.y;
   float x=abs(position.x)-3.26;
   float aperture=(1.-smoothstep(1.11,1.84,abs(x)))*(1.-smoothstep(.61,1.21,abs(position.y+.12)))*smoothstep(9.1,10.42,position.z);
   float crease=-.345+.065*x+.047*x*x;
   float closure=aperture*(.103+.897*blink);
   transformed.y+=closure*(crease-position.y);
   transformed.z+=.128*closure;
   lidSeam=transformed.y-crease;
  `)
  shader.fragmentShader='varying vec3 faceBind; varying float lidSeam,collarShade; uniform float blink;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
   #include <map_fragment>
   diffuseColor.rgb*=1.-collarShade;
   float lidRadius=abs(abs(faceBind.x)-3.26);
   float rim=(1.-smoothstep(1.,1.56,lidRadius))*smoothstep(9.45,10.6,faceBind.z);
   float lashes=exp(-pow(abs(lidSeam)/.057,2.));
   diffuseColor.rgb*=1.-.82*lashes*rim*blink;
   float arch=abs(faceBind.x)-3.75;
   float shade=exp(-pow(abs(arch)/2.06,4.)-pow(abs(faceBind.y-1.78+.137*arch*arch)/.42,2.));
   diffuseColor.rgb*=1.-.42*shade*smoothstep(7.,9.,faceBind.z);
   vec2 mm=vMapUv*vec2(242.,319.);
   vec4 pores=skinTexture(mm);
   diffuseColor.rgb*=skinTint(pores);
  `).replace('#include <normal_fragment_maps>',`
   #include <normal_fragment_maps>
   normal=skinNormal(normal,-vViewPosition,mm,pores.xy*.59);
  `).replace('#include <roughnessmap_fragment>',`
   #include <roughnessmap_fragment>
   roughnessFactor=clamp(roughnessFactor+.19*pores.z,.35,.79);
  `)
 }
 head.traverse(o=>{if(o.isMesh)o.material=mats[o.name]})
 const gaze=createGaze(73)
 return {mesh:head,fitCollar,blink,point:new V(0,-7.45,12.45),animate(t,pitch,armed){
  const eyes=gaze.update(t,null,false,head,null)
  blink.value=eyes.blink
  irisShift.set(eyes.yaw*(armed?.037:.112),-.083*eyes.pitch-.023*pitch)
 }}
}
