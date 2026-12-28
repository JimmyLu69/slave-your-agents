// Original, self-contained articulated figures for the redistributable build.
// Mesh parts are merged in bind space. All five fingers on each hand have
// independent joints so the interaction rig works with no external avatar service.
import * as T from './three.module.js'
import {mergeGeometries} from './utils/BufferGeometryUtils.js'
const V=T.Vector3, skin=[0xf0b692,0xeeb697,0xc88864,0xe2a27d,0xf6c8ab]
function material(){return new T.MeshStandardMaterial({roughness:.78,vertexColors:true})}
function palette(){
 const chunks=[]
 function part(geo,x,y,z,w,h,d,color,bone,rot=0){
 geo.scale(w,h,d);geo.rotateZ(rot);geo.translate(x,y,z)
 const n=geo.attributes.position.count,c=new T.Color(color)
 const rgb=new Float32Array(n*3)
 for(let k=0;k<n;k++)c.toArray(rgb,k*3)
 geo.setAttribute('color',new T.BufferAttribute(rgb,3))
 if(bone!==undefined){
 const joints=new Uint16Array(n*4),weight=new Float32Array(n*4)
 for(let i=0;i<n;i++){joints[4*i]=bone;weight[i*4]=1}
 geo.setAttribute('skinIndex',new T.BufferAttribute(joints,4))
 geo.setAttribute('skinWeight',new T.BufferAttribute(weight,4))
 }
 chunks.push(geo)
 }
 return {
 oval:(...args)=>part(new T.SphereGeometry(1,12,8),...args),
 band:(...args)=>part(new T.CylinderGeometry(.94,1,1,12),...args),
 ring:(...args)=>part(new T.TorusGeometry(1,.075,5,20),...args),
 bake(){const g=mergeGeometries(chunks);for(const part of chunks)part.dispose();return g}
 }
}
export function figure(id=1){
 const root=new T.Group(),joints=[],bind={},byName={}
 const body=palette(),top=palette(),legs=palette()
 function link(name,parent,x,y,z){
 const node=new T.Bone(),offset=bind[name]=new V(x,y,z)
 node.name=name;byName[name]=node
 node.position.copy(offset)
 if(parent)node.position.sub(bind[parent])
 ;(byName[parent]||root).add(node)
 joints.push(node);return joints.length-1
 }
 const hip=link('Hips',null,0,1.016,0)
 link('Spine','Hips',0,1.106,0)
 const trunk=link('Spine1','Spine',0,1.245,0)
 const chest=link('Spine2','Spine1',0,1.394,0)
 const neck=link('Neck','Spine2',0,1.535,0)
 link('Head','Neck',0,1.604,.006)
 const tone=skin[id%skin.length],shade=0xf8fafb
 const w=.166+id%4*.006
 top.band(0,1.155,0,w,.31,.119,shade,trunk)
 top.oval(0,1.377,0,w*1.21,.179,.13,shade,chest)
 top.band(0,1.518,0,.092,.053,.093,0x394053,chest)
 top.band(0,1.038,0,w*1.035,.104,.122,shade,hip)
 body.band(0,1.559,.008,.066,.14,.069,tone,neck)
 legs.oval(0,.977,0,.168,.118,.107,0xc6ced6,hip)
 legs.band(0,1.005,0,.166,.034,.109,0x3b302a,hip)
 for(const s of [-1,1]){
 const side=s===1?'Left':'Right'
 const upper=link(side+'UpLeg','Hips',s*.096,1.012,0)
 const shin=link(side+'Leg',side+'UpLeg',s*.096,.556,.005)
 const foot=link(side+'Foot',side+'Leg',s*.096,.119,0)
 link(side+'ToeBase',side+'Foot',s*.096,.036,.155)
 legs.band(s*.096,.776,0,.088,.46,.096,shade,upper)
 legs.oval(s*.096,.557,.004,.082,.085,.084,shade,shin)
 legs.band(s*.096,.349,0,.076,.411,.081,shade,shin)
 legs.band(s*.096,.154,0,.077,.043,.081,0x8c9199,shin)
 legs.oval(s*.096,.087,.058,.082,.078,.15,0x1f252c,foot)
 legs.oval(s*.096,.042,.065,.085,.034,.155,0x55595e,foot)
 link(side+'Shoulder','Spine2',s*.09,1.455,0)
 const arm=link(side+'Arm',side+'Shoulder',s*.196,1.447,0)
 const elbow=link(side+'ForeArm',side+'Arm',s*.488,1.447,0)
 const hand=link(side+'Hand',side+'ForeArm',s*.754,1.447,0)
 top.oval(s*.204,1.447,0,.094,.083,.085,shade,arm)
 top.band(s*.346,1.447,0,.072,.299,.074,shade,arm,Math.PI/2)
 top.oval(s*.488,1.447,0,.071,.068,.068,shade,elbow)
 top.band(s*.602,1.447,0,.058,.246,.059,shade,elbow,-s*Math.PI/2)
 top.band(s*.719,1.447,0,.054,.038,.055,0x9da7ad,elbow,Math.PI/2)
 body.oval(s*.779,1.447,0,.072,.026,.048,tone,hand)
 for(const [i,f] of ['Thumb','Index','Middle','Ring','Pinky'].entries()){
 const key=side+'Hand'+f,thumb=!i
 let x=thumb?.775:.827,y=1.447,z=thumb?.039:(2.5-i)*.021
 for(let k=1;k<=4;k++){
 const bone=link(key+k,k===1?side+'Hand':key+(k-1),s*x,y,z)
 if(k===4)break
 const len=[.061,.082,.09,.082,.069][i]*[0,.46,.31,.23][k]
 body.oval(s*(x+len*.5),y,z,len*.67,.011,.0105,tone,bone)
 x+=len
 }
 }
 }
 root.updateMatrixWorld(true)
 const skeleton=new T.Skeleton(joints)
 for(const [name,batch] of [['Body',body],['Outfit_Top',top],['Outfit_Bottom',legs]]){
 const mesh=new T.SkinnedMesh(batch.bake(),material())
 mesh.name='Wolf3D_'+name;root.add(mesh);mesh.bind(skeleton)
 mesh.frustumCulled=false
 }
 return root
}
export function portrait(id,model,female=false){
 const {oval,band,ring,bake}=palette()
 const tone=skin[model%skin.length],hair=[0x241e23,0x372623,0x30262a,0x53352c][id%4]
 const w=.084+(id%5)*.002,eye=.031+(id%3)*.0015,angle=.09*Math.sin(id)
 oval(0,.111,0,w,.119,.094,tone)
 oval(0,.071,.027,w*.88,.076,.073,tone)
 oval(0,.085,.099,.012,.016,.011,tone)
 oval(0,.051,.097,.023,.003,.002,0x8d4943)
 for(const s of [-1,1]){
 oval(s*w,.095,0,.014,.025,.014,tone)
 oval(s*eye,.109,.094,.006,.009,.004,0x2e2224)
 oval(s*eye,.132,.093,.021,.004,.004,hair,undefined,s*angle)
 if(id%3===1)ring(s*.036,.108,.102,.031,.024,.025,0x373636)
 }
 if(id%3===1)band(0,.111,.103,.002,.018,.003,0x373636,undefined,Math.PI/2)
 oval(0,.174,-.012,w*1.09,.079,.105,hair)
 oval(0,.105,-.054,w*1.05,.105,.064,hair)
 for(let i=-3;i<=3;i++){
 const off=(id%2?1:-1)*i
 oval(i*.022,.19+.006*off,.061-.003*i*i,.036,.027+(id%5)*.002,.038,hair,undefined,.38*(id%2?1:-1))
 }
 if(female){
 if(id%3)oval(0,.045,-.077,.096,.16,.065,hair)
 if(id%2)oval(0,.215,-.079,.057,.061,.053,hair)
 }
 const head=new T.Mesh(bake(),material())
 head.userData.animate=()=>{}
 return head
}
export function dressPortrait(actor,bank,model,profile){
 const face=portrait(profile.id,model,profile.gender==='女')
 actor.getObjectByName('Head').add(face)
 actor.userData.portrait=face
 actor.userData.hemClearance=.24
 actor.userData.lip={mesh:face,cards:new T.Group(),point:new V(0,.051,.097)}
}
