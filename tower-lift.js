import * as T from '/three.module.js'

// A shared observation car and matching paired doors on each landing.
// Y is relative to the lobby, like the stairs and project galleries.
export const landing={x:15.78,z:-8.49}
export function observationLift({root,box,mesh,guardGlass,brass,graphite,walnut,officeStrips,batch,height}){
 const x=13.72,z=landing.z
 const glass=guardGlass.clone()
 glass.opacity=.092
 const car=new T.Group(),frame=new T.Group(),gates=[]
 car.name='Panoramic lift'
 root.add(car)
 car.position.set(x,0,z)
 car.add(frame)
 const b=(...args)=>box(...args,0,frame)
 const stone=new T.MeshStandardMaterial({color:0xe5dccb,roughness:.36})
 b(0,-.09,0,2.4,.171,1.86,graphite)
 b(0,.001,0,2.34,.022,1.8,stone)
 b(0,2.51,0,2.4,.115,1.86,graphite)
 b(0,2.45,0,2.26,.029,1.68,walnut)
 b(0,2.425,0,1.98,.022,1.4,officeStrips)
 b(0,2.401,0,1.91,.033,1.33,stone)
 for(const side of [-1,1]){
  for(const y of [.04,2.39])b(0,y,side*.89,2.34,.06,.048,brass)
  b(0,1.24,side*.89,2.34,2.4,.014,glass)
  b(0,.932,side*.8,2.19,.04,.045,brass)
  b(0,.875,side*.833,2.19,.065,.041,walnut)
  b(0,.014,side*.77,2.06,.004,.016,brass)
  for(const k of [-1,1]){
   b(k*1.16,1.23,side*.89,.069,2.44,.072,graphite)
   b(k*.95,.91,side*.85,.03,.07,.11,brass)
  }
 }
 b(-1.17,1.2,0,.014,2.4,1.78,glass)
 b(-1.076,.93,0,.045,.04,1.6,brass)
 b(-1.109,.88,0,.04,.066,1.72,walnut)
 b(-1.147,.052,0,.036,.08,1.76,brass)
 b(-1.145,2.36,0,.044,.018,1.76,officeStrips)
 b(-1.115,2.277,0,.074,.142,1.78,graphite)
 b(-1.18,2.52,0,.068,.166,1.86,brass)
 for(const side of [-1,1])b(1.15,1.233,side*.771,.09,2.44,.22,walnut)
 batch(frame)
 const doors=new T.Group()
 car.add(doors)
 for(const side of [-1,1]){
  const leaf=new T.Group();doors.add(leaf)
  box(1.165,1.18,side*.334,.032,2.36,.666,glass,0,leaf)
  box(1.156,1.18,side*.014,.055,2.36,.028,brass,0,leaf)
  box(1.156,.91,side*.334,.04,.051,.665,brass,0,leaf)
 }
 function aperture(open){
  doors.children.forEach((d,i)=>{d.position.z=(i?1:-1)*.655*open;d.visible=open<.996})
 }
 const canvas=document.createElement('canvas')
 canvas.width=1024;canvas.height=128
 const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace
 const sign=mesh(new T.PlaneGeometry(1.04,.13),new T.MeshBasicMaterial({map}),-1.076,2.277,0,frame)
 sign.rotation.y=Math.PI/2
 const g=canvas.getContext('2d')
 let last=''
 function position(level,dir=0,openness=0){
  car.position.y=(level-68)*height
  aperture(openness)
  for(const {gate,deck} of gates){
   const open=Math.abs(deck.position.y-car.position.y)<.04?openness:0
   gate.visible=open<.995
   gate.scale.z=1-open
  }
  const text=(dir>0?'↑   ':dir<0?'↓   ':'')+Math.round(level)+' F     /     MANHATTAN'
  if(last===text)return
  g.fillStyle='#202325';g.fillRect(0,0,1024,128);g.font='600 72px Manrope, sans-serif'
  g.fillStyle='#ffebc3';g.textAlign='center';g.fillText(text,512,90,1006)
  last=text;map.needsUpdate=true
 }
 function floor(deck){
  const structure=new T.Group()
  structure.position.set(x,0,z);deck.add(structure)
  const p=(...args)=>box(...args,0,structure)
  const gate=new T.Group()
  structure.add(gate);gates.push({gate,deck})
  for(const side of [-1,1]){
   p(1.303,1.78,side*.865,.18,3.59,.185,graphite)
   p(1.397,1.25,side*.77,.025,2.47,.04,officeStrips)
   p(-1.18,1.79,side*.971,.094,3.77,.068,graphite)
   p(-1.13,1.79,side*.971,.021,3.77,.041,brass)
   box(1.287,1.18,side*.393,.025,2.36,.775,glass,0,gate)
   box(1.303,1.18,side*.012,.03,2.36,.021,graphite,0,gate)
   box(1.303,.887,side*.399,.03,.053,.78,brass,0,gate)
  }
  p(1.302,2.987,0,.16,1.206,1.64,walnut)
  p(1.305,2.402,0,.196,.09,1.69,brass)
  p(1.282,.006,0,.29,.02,1.95,graphite)
  p(1.421,.01,0,.02,.02,1.71,brass)
  p(1.409,1.28,.95,.065,.32,.17,graphite)
  p(1.447,1.285,.95,.016,.116,.092,officeStrips)
  batch(structure)
 }
 position(68)
 function ride(from,to,seconds,view,pass){
  const span=Math.abs(to-from),direction=Math.sign(to-from)
  const travel=Math.min(9,2.4+Math.sqrt(span)*.93)
  const t=T.MathUtils.clamp((seconds-.46)/travel,0,1)
  const u=t*t*(3-2*t)
  const current=from+(to-from)*u
  const open=1-T.MathUtils.smoothstep(seconds,0,.44)+T.MathUtils.smoothstep(seconds-travel,.46,.92)
  // Resolve the active local origin before positioning the cabin. Changing
  // decks also updates landing gates, so the moving cabin has the last word.
  const origin=pass(Math.round(current))
  position(current,t>0&&t<1?direction:0,open)
  view.position.set(x+.73,1.56+(current-origin)*height,z+.035)
  view.rotation.set(-.105+.09*Math.sin(t*2*Math.PI)*direction,Math.PI/2+.24*Math.sin(u*Math.PI),0,'YXZ')
  view.fov=77
  view.updateProjectionMatrix()
  return {current,done:seconds>travel+1}
 }
 return {floor,position,ride,car}
}