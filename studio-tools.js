import * as T from './three.module.js'
const $=id=>document.getElementById(id)
export function vinylDeck({scene,mesh,box,station,keys}){
 const unit=new T.Group(),disc=new T.Group(),arm=new T.Group()
 scene.add(unit);unit.add(disc,arm);unit.position.set(-5.735,.438,8)
 const metal=new T.MeshStandardMaterial({color:0xbab5ad,metalness:.62,roughness:.31})
 const black=0x171719
 const cylinder=(r,h,x,y,z,m,g=unit)=>mesh(new T.CylinderGeometry(r,r,h,64),m,x,y,z,g)
 const part=(x,y,z,w,h,d,m,r=0,g=unit)=>box(x,y,z,w,h,d,m,r,g)
 for(const x of [-.19,.19])for(const z of [-.14,.14])cylinder(.023,.02,x,.01,z,black)
 part(0,.048,0,.473,.063,.37,0x583623,.009)
 part(0,.082,0,.47,.009,.369,black,.004)
 disc.position.set(-.042,.09,0)
 cylinder(.163,.023,0,.006,0,metal,disc)
 cylinder(.153,.005,0,.02,0,0x0c0d0f,disc)
 for(let i=0;i<12;i++){
 const o=mesh(new T.TorusGeometry(.062+i*.008,.00038,4,80),0x303034,0,.0226,0,disc)
 o.rotation.x=Math.PI/2
 }
 cylinder(.049,.002,0,.0237,0,0xb3593b,disc)
 part(.005,.025,.023,.049,.001,.005,0xffecca,0,disc)
 cylinder(.003,.017,0,.03,0,metal,disc)
 arm.position.set(.172,.124,-.099)
 cylinder(.032,.049,0,-.017,0,metal,arm)
 part(0,.017,.1,.006,.007,.28,metal,.002,arm)
 part(0,.011,.223,.023,.016,.04,black,.003,arm)
 part(0,-.002,.234,.009,.01,.008,0xb45532,0,arm)
 cylinder(.021,.026,.185,.098,.14,metal)
 const light=new T.MeshBasicMaterial({color:0xe8a357})
 cylinder(.003,.002,.155,.087,.142,light)
 station('vinyl','操作黑胶唱片机',-5.735,8,1.58,null)
 const modal=$('vinyl'),client=$('playerApp'),gain=$('appGain'),toggle=$('vinylToggle')
 let playing=false,busy=false,refresh
 client.value=localStorage.officeMusic||'spotify'
 function lock(wait,connected=false){
 client.disabled=$('refreshMedia').disabled=wait
 for(const btn of modal.querySelectorAll('[data-media]'))btn.disabled=wait||!connected
 gain.disabled=true
 }
 async function command(action='status'){
 if(busy)return
 busy=true;lock(true)
 clearTimeout(refresh)
 const name=client.selectedOptions[0].textContent
 $('mediaStatus').textContent='正在读取 '+name+'…'
 try{
 const response=await fetch('/media',{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify({client:client.value,action,level:Number(gain.value)})})
 if(!response.ok)throw Error()
 const data=await response.json()
 playing=!!data.playing
 $('song').textContent=data.title||name
 $('artist').textContent=data.artist||''
 toggle.dataset.media=playing?'pause':'play';toggle.textContent=playing?'暂停':'播放'
 lock(false,data.connected)
 gain.disabled=data.volume<0
 gain.value=Math.max(0,data.volume);$('gainText').textContent=data.volume<0?'—':data.volume+'%'
 $('mediaStatus').textContent=action!=='status'&&!data.accepted?'播放器未接受这项操作':!data.connected?'未发现该播放器的 Windows 媒体会话':data.volume<0?'已连接 · 暂无可控的应用音频通道':'已连接 · '+name
 }catch{
 playing=false;lock(false)
 $('mediaStatus').textContent='本地媒体服务不可用，请检查 Windows 客户端及服务版本。'
 }finally{
 busy=false
 if(modal.open)refresh=setTimeout(()=>command(),action==='status'?8500:450)
 }
 }
 function open(){
 keys.clear();document.exitPointerLock?.()
 if(!modal.open)modal.showModal()
 command()
 }
 modal.onclose=()=>clearTimeout(refresh)
 $('vinylOpen').onclick=open
 $('vinylClose').onclick=()=>modal.close()
 $('refreshMedia').onclick=()=>command()
 client.onchange=()=>{localStorage.officeMusic=client.value;command()}
 gain.oninput=()=>$('gainText').textContent=gain.value+'%'
 gain.onchange=()=>command('volume')
 for(const btn of modal.querySelectorAll('[data-media]'))btn.onclick=()=>command(btn.dataset.media)
 return {open,update(dt){
 if(playing)disc.rotation.y-=dt*3.49
 arm.rotation.y=T.MathUtils.damp(arm.rotation.y,playing?-.47:0,6,dt)
 light.color.set(playing?0x96d49f:0xe8a357)
 }}
}
export function fractures(scene){
 const lines=[],chips=[]
 const glaze=new T.LineBasicMaterial({color:0xeffaff,opacity:.84,transparent:true,depthWrite:false})
 const shard=new T.BufferGeometry()
 shard.setAttribute('position',new T.Float32BufferAttribute([-.012,0,0,.013,.006,0,.007,.036,.003],3))
 const glint=new T.MeshBasicMaterial({color:0xb8d8e5,transparent:true,opacity:.76,side:T.DoubleSide})
 const normal=new T.Vector3(0,0,1)
 function breakAt(point,axis,quality,radius=.38,panel=null){
 const mark=new T.LineSegments(new T.BufferGeometry(),glaze)
 mark.position.copy(point).addScaledVector(axis,.003)
 mark.quaternion.setFromUnitVectors(normal,axis.clone().normalize())
 const v=[],rays=[]
 for(let n=0;n<13;n++){
 const angle=n*2*Math.PI/13+.26*Math.random(),reach=radius*(.51+.49*Math.random())
 const ray=[[0,0,0]]
 for(let i=1;i<=7;i++){
 const r=reach*i/7,a=angle+.22*(Math.random()-.5)
 const end=[r*Math.cos(a),r*Math.sin(a),0]
 v.push(...ray[i-1],...end);ray.push(end)
 if(i>1&&Math.random()<.55)v.push(...end,end[0]+.036*Math.cos(a+1),end[1]+.036*Math.sin(a+1),0)
 }
 rays.push(ray)
 }
 for(let j=0;j<13;j++)for(let k=1;k<6;k++)if(Math.random()>.135*k)v.push(...rays[j][k],...rays[(j+1)%13][k],)
 // Clip each segment in pane coordinates; clamping vertices would draw
 // false borders along the frame when struck near a corner.
 if(panel){
 const local=panel.clone().translate(point.clone().negate()).applyMatrix4(new T.Matrix4().makeRotationFromQuaternion(mark.quaternion.clone().invert()))
 let count=0
 for(let i=0;i<v.length;i+=6){
 let lo=0,hi=1
 for(let j=0;j<2;j++){
 const start=v[i+j],delta=v[i+j+3]-start
 const min=local.min.getComponent(j),max=local.max.getComponent(j)
 if(Math.abs(delta)<1e-8){if(start<min||start>max)hi=-1;continue}
 const u=(min-start)/delta,w=(max-start)/delta
 lo=Math.max(lo,Math.min(u,w));hi=Math.min(hi,Math.max(u,w))
 }
 if(lo>=hi)continue
 for(let j=0;j<3;j++){
 const start=v[i+j],delta=v[i+j+3]-start
 v[count+j]=start+delta*lo;v[count+j+3]=start+delta*hi
 }
 count+=6
 }
 v.length=count
 mark.name='PC / fracture';mark.renderOrder=5
 }
 mark.geometry.setAttribute('position',new T.Float32BufferAttribute(v,3))
 mark.raycast=()=>{};scene.add(mark);lines.push(mark)
 if(lines.length>22){const old=lines.shift();old.removeFromParent();old.geometry.dispose()}
 for(let n=0;n<8+quality*7&&chips.length<72;n++){
 const o=new T.Mesh(shard,glint);o.raycast=()=>{};scene.add(o)
 o.position.copy(point);o.scale.setScalar((panel?.45:1)*(.36+1.15*Math.random()))
 const speed=new T.Vector3(Math.random()-.5,Math.random(),Math.random()-.5).multiplyScalar(2.4).add(axis)
 chips.push({o,speed,t:0})
 }
 }
 return {breakAt,update(dt){
 for(let i=chips.length-1;i>=0;i--){
 const c=chips[i];c.t+=dt;c.speed.y-=9.81*dt
 c.o.position.addScaledVector(c.speed,dt);c.o.rotateX(9*dt);c.o.rotateZ(6*dt)
 if(c.t>1.1||c.o.position.y<.02){c.o.removeFromParent();chips.splice(i,1)}
 }
 }}
}
