// Office character meshes. Rest positions are in 1/50 mm units.
// One indexed surface runs from the collar through the sleeves and trousers.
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
 const xyz=[],index=[],bones=[],weights=[],rgb=[]
 const tints=palette.map(c=>new T.Color(c))
 for(const {p,i,b,w,m,d} of parts){
  const offset=xyz.length/3
  for(const v of i)index.push(v+offset)
  for(const x of p)xyz.push(x/50000)
  for(let k=0;k<m.length;k++){
   const c=tints[m[k]],shade=d[k]/175
   rgb.push(c.r*shade,c.g*shade,c.b*shade)
   bones.push(b[2*k],b[2*k+1],0,0)
   weights.push(1-w[k]/255,w[k]/255,0,0)
  }
 }
 const geo=new T.BufferGeometry()
 geo.setIndex(index)
 geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
 geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
 geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(bones,4))
 geo.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
 geo.computeVertexNormals()
 return geo
}
const shirts=[0x527476,0x37455d,0xd8d6cc,0x773e47,0x83a69b,0x495869,0x283640,0x577897,0xb7aea6,0x5a594f,0xc5ab95,0x293942,0x7f8469,0x9da9c0,0x624957,0x284e51]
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
 root.updateMatrixWorld(true)
 const skeleton=new T.Skeleton(bones)
 const palette=[skinTone(id),shirts[id], [0x323842,0x252a33,0x55524c,0x33465c][id%4],
  new T.Color(shirts[id]).multiplyScalar(.58),0x353e48,0x92989e,0x192430,0x2c2d31,0xc6bfb6,0x404351]
 const style=id===1?1:(id+Math.floor(id/3))%3
 for(const [name,parts] of [['Office_Outfit',[wardrobe.outfits[style],...wardrobe.shoes]],['Office_Body',wardrobe.hands]]){
  const mat=new T.MeshStandardMaterial({roughness:.81,vertexColors:true,side:T.DoubleSide})
  const mesh=new T.SkinnedMesh(surface(parts,palette),mat)
  mesh.name=name
  mesh.bind(skeleton)
  root.add(mesh)
 }
 return root
}
