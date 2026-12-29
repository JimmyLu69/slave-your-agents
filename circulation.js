import * as T from '/three.module.js'
import {landing} from './tower-lift.js'

const V=T.Vector3, clamp=T.MathUtils.clamp, ease=T.MathUtils.smoothstep
const pt=(x,z)=>new V(x,0,z)
const titles={conference:'参会',stairs:'走楼梯',lift:'坐观光电梯',slide:'滑滑梯',visit:'拜访项目组',meet:'跨层碰面',coffee:'喝咖啡',walk:'步行',work:'工作中'}

// The office is a view onto real sessions. A session can own one travelling
// rig or one desk, and changing levels never creates another conversation.
export function circulation({board,building,staff,lead,pool,drink,cam,atrium,machines,meeting,blocked,say}){
 const {stairs,tube,lift}=atrium
 const height=stairs.height,jobs=new Map(),remote=new Set(),onLoan=new Map()
 const f=new T.Frustum(),matrix=new T.Matrix4(),bounds=new T.Sphere(new V(),1.02)
 const up=pt(-15.78,stairs.upZ),down=pt(-15.78,stairs.downZ),door=pt(landing.x,landing.z)
 const slide=pt(-4.70,-4.08),runout=pt(2.96,-6.45)
 let last=0,next=0,index=0,rooms=[],syncAt=0,office=68,shown=[]
 const desks=[0,-10,10].flatMap(x=>Array.from({length:6},(_,seat)=>{
  const side=seat<3?-1:1
  return {x:x+(seat%3-1)*2.36,z:-2.9+side*1.36,y:0,yaw:side<0?0:Math.PI,kind:'work'}
 }))
 const drawn=new Set(),levels=new Map()
 function invalidate(){syncAt=0}
 const local=id=>id===board.lead()?lead.member:staff.team.find(m=>m.live===id)
 const idle=t=>t&&!t.busy&&!t.approvals?.length&&!['等待确认','工作中','停止中','出错'].includes(t.status)
 const ready=t=>{
  const m=local(t.id)
  return idle(t)&&m&&!staff.arrivals.has(t.id)&&!jobs.has(t.id)&&!m.meeting&&!m.visiting&&!m.talking&&!m.recalled&&
   !m.actor.userData.physics&&drink.reporter!==t.id&&!drink.reportQueue?.includes(t.id)&&!blocked(t.id)
 }
 function lookup(id){
  const here=local(id)
  if(here)return here
  const candidate=onLoan.get(id)
  if(candidate&&!candidate.live)return candidate
  const free=m=>!m.live&&![...onLoan.values()].includes(m)
  const m=pool.find(m=>m.lastSession===id&&free(m))||pool.find(free)
  if(m)onLoan.set(id,m)
  return m
 }
 function reset(m){
  if(!m)return
  tube.restore(m.actor)
  m.actor.visible=false;m.cup.visible=false
  m.actor.rotation.set(0,0,0)
  m.drawn=false
 }
 function finish(j){
  if(!jobs.delete(j.id))return
  if(!j.rig.live||j.rig.live===j.id)reset(j.rig)
  if(j.coffee)j.coffee.cup.visible=true
  const m=local(j.id)
  if(j.mode!=='conference'&&m&&m!==lead.member&&!m.meeting){
   if(j.pose&&Math.abs(atrium.level-j.pose.floor)<.1&&j.pose.kind==='walk')m.at.set(j.pose.x,0,j.pose.z)
   else m.at.copy(m.home)
   m.phase='break';m.path=[];m.age=1.6;m.activity='';m.pendingHome=false
   if(m.atWork||m.recalled)staff.work(m,m.liveTitle||m.project.name)
  }
  if(j.pose?.kind==='lift')lift.position(atrium.level)
  next=last+24
 }
 // Use the same obstacle map as regular staff. The grid is captured only
 // when a route starts, including the player's actual furniture positions.
 function plan(t,mode,target,side=0){
  const m=local(t.id),queue=[]
  let n=atrium.level,p=m.at.clone()
  const maps=new Map()
  const grid=()=>{
   if(n===atrium.level)return staff.grid
   if(!maps.has(n))maps.set(n,atrium.grid(n,staff))
   return maps.get(n)
  }
  function walk(goal){
   const map=grid()
   const path=staff.route(p,goal,null,map)
   if(!path||!map[staff.tile(goal)])throw Error('路线被家具挡住了')
   for(const b of [...path,goal]){
    const distance=Math.hypot(b.x-p.x,b.z-p.z)
    if(distance>.012)queue.push({kind:'walk',n,a:p,b,duration:distance/1.62})
    p=b
   }
  }
  function vertical(to,kind){
   if(to===n)return
   if(kind==='lift'){
    walk(door)
    queue.push({n,to,kind,duration:4.94+Math.min(6,Math.abs(n-to)*.87)})
    n=to;return
   }
   while(n!==to){
    const dir=Math.sign(to-n)
    walk(dir>0?up:down)
    const edge=pt(stairs.entry,p.z)
    queue.push({kind:'walk',n,a:p,b:edge,duration:p.distanceTo(edge)/1.62})
    queue.push({n,to:n+dir,kind:'stairs',duration:stairs.length/1.34})
    n+=dir;p=pt(stairs.entry,dir>0?stairs.downZ:stairs.upZ)
    walk(dir>0?down:up)
   }
  }
  const home=n,start=m.at.clone()
  if(!grid()[staff.tile(p)])p=m===lead.member?pt(1,-.86):m.home.clone()
  const origin=p.clone()
  if(mode==='slide'){
   vertical(69,'stairs');walk(slide)
   queue.push({kind:'slide',n,duration:tube.duration})
   p=runout;n=68
  }else if(mode==='coffee'){
   vertical(68,'lift')
   const device=machines.find(d=>d.name==='咖啡')
   walk(pt(device.x,3.24))
   queue.push({kind:'coffee',n,a:p,device,duration:9})
  }else{
   const nearMeeting=mode==='meet'&&side===1&&Math.abs(target-home)===1
   vertical(target,mode==='stairs'||nearMeeting?'stairs':'lift')
   if(mode==='meet'||mode==='visit'){
    // Wide end of the north gallery beside the project desks.
    const site=pt(-15.91+side*.68,-10.52)
    walk(site)
    queue.push({kind:mode,n,a:site,yaw:side?-side*Math.PI/2:.13,duration:mode==='meet'?11:6})
   }else{
    const site=mode==='lift'?pt(15.8,-7.22):pt(-15.78,-7.53)
    walk(site)
    queue.push({kind:'visit',n,a:site,yaw:mode==='lift'?-Math.PI/2:Math.PI/2,duration:3.5})
   }
  }
  vertical(home,mode==='lift'?'stairs':'lift')
  walk(origin)
  if(!queue.length)throw Error('请选择其他楼层')
  return {id:t.id,queue,age:0,rig:m,home,start,mode,pose:null,history:[]}
 }
 function send(mode,id){
  if(meeting()||jobs.size||drink.stairs||staff.exits.length)return '请等当前行程或会议结束'
  const candidates=board.all().filter(ready)
  const t=id?candidates.find(t=>t.id===id):candidates[index%Math.max(1,candidates.length)]
  if(!t)return '当前楼层没有可出发的空闲员工'
  const other=candidates.find(o=>o!==t)
  if(mode==='meet'&&!other)return '跨层碰面需要两位空闲员工'
  const assigned=building.directory().find(d=>d.key===t.project.key)?.num
  const target=assigned&&assigned!==atrium.level&&mode!=='stairs'?assigned:atrium.level===68?69:atrium.level-1
  let trips
  try{
   trips=[plan(t,mode,target,mode==='meet'?-1:0)]
   if(mode==='meet'){
    const second=plan(other,mode,target,1)
    // Neighbours split between the stairs and the lift. Longer trips share
    // the car in order, so the second visitor only leaves once it is free.
    if(second.queue.some(q=>q.kind==='lift'&&q.to===target)){
     const first=trips[0].queue
     second.age=-first.slice(0,first.findIndex(q=>q.kind==='meet')).reduce((n,q)=>n+q.duration,1)
    }
    // Count the actual conversation only once both visitors arrive.
    second.queue.find(q=>q.kind==='meet').duration+=9
    trips.push(second)
   }
  }catch{return '暂时找不到畅通路线，请换一名员工或移开通道上的家具'}
  for(const j of trips){
   const m=j.rig
   if(m===lead.member)lead.resetSeat()
   else{staff.release(m);m.path=[];m.phase='break';m.activity=titles[mode]}
   jobs.set(j.id,j)
  }
  index++
  return ''
 }
 // A meeting borrows idle *rigs*, never the underlying sessions. Keep the
 // current project roster and the player's deck intact throughout the trip.
 function invite(ids){
  cancel()
  onLoan.clear()
  const guests=new Map(),maps=new Map(),floors=new Map(building.directory().map(f=>[f.key,f.num]))
  const target=atrium.level
  let stairTime=0,carTime=0
  for(const id of ids){
   const t=board.get(id)
   if(!t||local(id)||guests.has(id))continue
   const rig=lookup(id)
   if(!rig)continue
   const home=floors.get(t.project.key)
   if(home==null)continue
   const queue=[],adjacent=Math.abs(home-target)===1,goingUp=target>home
   const landing=adjacent?(goingUp?up:down):door,from=adjacent?-15.78:15.78
   function path(n,start,end){
    if(!maps.has(n))maps.set(n,n===target?staff.grid:atrium.grid(n,staff))
    const map=maps.get(n)
    const route=staff.route(start,end,null,map)
    if(!route||!map[staff.tile(start)]||!map[staff.tile(end)])return false
    let a=start
    for(const b of [...route,end]){
     const d=a.distanceTo(b)
     if(d>.01)queue.push({kind:'walk',n,a,b,duration:d/1.62})
     a=b
    }
    return true
   }
   const start=pt(from,-10.55)
   let delay=0
   // If a custom furnishing blocks the gallery, let this guest join via
   // the meeting-room cut rather than passing through the furnishing.
   if(home!==target&&path(home,start,landing)){
    if(adjacent){
     delay=stairTime;stairTime+=.97
     const a=pt(stairs.entry,goingUp?stairs.downZ:stairs.upZ)
     queue.push({kind:'walk',n:home,a:landing,b:pt(stairs.entry,landing.z),duration:(stairs.entry-landing.x)/1.62})
     queue.push({kind:'stairs',n:home,to:target,duration:stairs.length/1.34})
     const b=goingUp?down:up
     queue.push({kind:'walk',n:target,a,b,duration:a.distanceTo(b)/1.62})
     path(target,b,pt(from,-10.61))
    }else{
     const duration=4.94+Math.min(6,Math.abs(home-target)*.87)
     delay=carTime;carTime+=duration+1.5
     queue.push({kind:'lift',n:home,to:target,duration})
     path(target,door,pt(from,-10.61))
    }
   }
   const j={id,rig,home,mode:'conference',start,queue,age:-delay,history:[],pose:null}
   guests.set(id,j);jobs.set(id,j)
  }
  return guests
 }
 function seatGuests(){
  for(const j of jobs.values())if(j.mode==='conference'){
   j.queue.length=0;j.seated=true
  }
  lift.position(atrium.level)
 }
 function sample(j,q,u,dt,transit){
  const y=(q.n-atrium.level)*height,kind=q.kind
  let x=q.a?.x,z=q.a?.z,h=y,yaw=q.yaw||0,travel=0,treads,device
  if(kind==='walk'){
   x+=u*(q.b.x-x);z+=u*(q.b.z-z)
   yaw=Math.atan2(q.b.x-q.a.x,q.b.z-q.a.z)
   travel=dt*1.62
   if(q.n===68&&atrium.level===68)h+=drink.grade(x,z)
  }else if(kind==='stairs'){
   const a=q.to>q.n
   treads=stairs.at(a?u:1-u,a?y:y-height)
   treads.dir=a?1:-1
   const p=treads.pos
   x=p.x;z=p.z;h=p.y-treads.base;yaw=p.yaw+(a?Math.PI:0);travel=dt*1.34
  }else if(kind==='lift'){
   const level=q.n+(q.to-q.n)*ease(u,.25,.75)
   if(transit!=='lift')lift.position(level,Math.sign(q.to-q.n),1-ease(u,.19,.24)+ease(u,.76,.81))
   const inside=ease(u,.015,.18)-ease(u,.82,.985)
   x=door.x-2.03*inside;z=door.z;h=(level-atrium.level)*height+.013*inside
   yaw=-Math.PI*.5+Math.PI*ease(u,.68,.88)
   travel=inside<1?dt*1.6:0
  }else if(kind==='slide'){
   const p=tube.bed(u)
   x=p.x;z=p.z;h=p.y-.62+(68-atrium.level)*height
  }else if(kind==='coffee'&&atrium.level===68){
   if(!q.device.occupant&&!q.device.time&&!q.device.ready&&drink.kind!==q.device.name&&drink.trip!==q.device.name){
    device=j.coffee=q.device
    device.cup.visible=j.age<2.56||j.age>q.duration-.92
   }
  }
  return {x,y:h,z,yaw,kind,floor:atrium.level+h/height,u,treads,travel,age:j.age,left:q.duration-j.age,device}
 }
 function move(j,dt,transit){
  let q=j.queue[0]
  if(j.age<0){
   j.age+=dt
   j.pose={x:j.start.x,y:(j.home-atrium.level)*height,z:j.start.z,yaw:0,kind:'visit',floor:j.home}
   return
  }
  if((q.kind==='stairs'&&drink.stairs||transit===q.kind)&&j.age===0)return
  if(!j.age&&q.kind==='lift'&&[...jobs.values()].some(o=>o!==j&&o.queue[0]?.kind==='lift'&&o.age>0))return
  if(!j.age&&j.history.at(-1)!==q.kind)j.history.push(q.kind)
  const before=j.age
  if(q.kind==='meet'&&!j.met){
   const peer=[...jobs.values()].find(o=>o!==j)
   if(peer&&peer.queue[0]?.kind!=='meet'){
    j.pose=sample(j,q,0,dt,transit)
    return
   }
   if(peer)peer.met=true
   j.met=true
  }
  j.age=Math.min(q.duration,j.age+dt)
  const s=sample(j,q,j.age/q.duration,dt,transit)
  if(q.kind==='walk'&&Math.abs(s.y)<.4){
   const dist=p=>Math.hypot(p.x-s.x,p.z-s.z)
   const other=[cam.position,...staff.team.filter(o=>!jobs.has(o.live)&&o.phase!=='work').map(o=>o.at)]
   if(other.some(p=>dist(p)<.57&&(!j.pose||dist(p)<Math.hypot(p.x-j.pose.x,p.z-j.pose.z)))){
    j.age=before
    j.waited=(j.waited||0)+dt
    if(j.waited>14){j.queue.length=0;return}
    j.block=(j.block||0)+dt
    if(j.block>2.9){
     const path=staff.route(pt(s.x,s.z),q.b,other)
     if(path?.length&&path[0].distanceTo(q.b)>.2){
      let a=pt(s.x,s.z)
      j.queue.splice(0,1,...path.map(b=>{const move={kind:'walk',n:q.n,a,b,duration:Math.max(.01,a.distanceTo(b)/1.62)};a=b;return move}))
      j.age=0
     }
     j.block=0
    }
    if(j.pose)j.pose.travel=0
    return
   }
  }
  j.pose=s
  j.block=0;j.waited=0
  if(j.age>=q.duration){
   if(j.coffee){j.coffee.cup.visible=true;j.coffee=null;j.rig.cup.visible=false}
   j.age=0;j.queue.shift()
  }
 }

 function tick(t,view,transit){
  const dt=Math.max(0,Math.min(.15,t-last));last=t
  if(!next)next=t+19
  if(office!==atrium.level||t>=syncAt){
   rooms=building.directory();office=atrium.level
   levels.clear()
   for(const room of rooms)levels.set(room.key,room.num)
   shown=board.all()
   syncAt=t+.91
   for(const id of onLoan.keys())if(!jobs.has(id))onLoan.delete(id)
  }
  // Clear only free rigs borrowed for remote floors. A pool member can be
  // assigned to a live local session between two frames.
  for(const m of remote){
   m.visitorTask=null
   if(!m.live)m.actor.visible=m.cup.visible=false
  }
  remote.clear()
  for(const [id,m] of onLoan)if(!board.get(id)||m.live)onLoan.delete(id)
  if(!jobs.size&&shown.length&&t>=next&&!meeting()&&!transit&&cam.position.x> -100){
   const types=['stairs','slide','coffee','lift','visit','meet']
   const type=types[index%types.length]
   if(send(type))index++
   next=t+22
  }
  view.updateMatrixWorld()
  f.setFromProjectionMatrix(matrix.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse))
  function visible(s){
   bounds.center.set(s.x,s.y+.9,s.z)
   return f.intersectsSphere(bounds)
  }
  for(const j of jobs.values()){
   const task=board.get(j.id),m=lookup(j.id)
   const visitor=j.mode==='conference'
   if(!m||!task||(visitor?!meeting()||!j.meeting:
     meeting()||!idle(task)||drink.reporter===j.id||drink.reportQueue?.includes(j.id)||m.visiting||m.recalled||!j.queue.length)){finish(j);continue}
   if(m!==j.rig){if(!j.rig.live||j.rig.live===j.id)reset(j.rig);j.rig=m}
   if(!local(j.id)){remote.add(m);m.visitorTask=task}
   if(visitor){
    m.actor.visible=false
    if(j.seated){
     const {at,sit,yaw}=j.meeting
     const s={x:at.x,y:0,z:at.z,kind:'conference',sit,yaw:yaw||0}
     if(visible(s)){
      if(sit<1||!j.lastSeated||t>=j.lastSeated){
       lead.roam(m,s,t,dt,view)
       j.lastSeated=sit===1?t+[.19,.11,.055][drink.quality]:0
      }else m.actor.visible=true
     }
     continue
    }
    if(!j.queue.length)continue
    if(j.age<0){j.age=Math.min(0,j.age+dt);continue}
   }
   move(j,dt,transit)
   const s=j.pose
   if(!s)continue
   // Preserve world height when the camera crosses decks mid-pause.
   s.y=(s.floor-atrium.level)*height
   if(s.kind!=='slide')tube.restore(m.actor)
   m.actor.visible=false;m.cup.visible=false
   if(m.live===j.id){
    m.activity=titles[s.kind]
    m.at.set(s.x,0,s.z)
    m.drawn=false
   }
   if(!visible(s))continue
   if(s.kind==='slide'){
    m.actor.visible=true
    tube.rider(m.actor,s.u,(68-atrium.level)*height)
   }else{
    if(s.device)m.cup.visible=s.age>2.56&&s.left>.92
    lead.roam(m,s,t,dt,view)
   }
  }
  // Reuse idle rigs for adjacent project desks. If headquarters already
  // shows a person, never render them again in the same line of sight.
  if(meeting()||Math.abs(view.position.x)>30||view.position.z>1)return
  let budget=[4,8,14][drink.quality]||6
  const near=drink.quality===0?1.65:2.65
  const floor=atrium.level+view.position.y/height
  const nearby=rooms.filter(r=>r.num!==atrium.level&&Math.abs(r.num-floor)<=near&&atrium.isDeckVisible(r.num))
  nearby.sort((a,b)=>Math.abs(a.num-floor)-Math.abs(b.num-floor))
  drawn.clear()
  for(const room of nearby){
   let seat=0
   for(const task of shown){
    if(seat>=desks.length)break
    if(!task.busy||jobs.has(task.id)||drawn.has(task.id))continue
    if(room.num===68){
     // HQ represents staff whose own floor is outside the visible stack.
     if(Math.abs(levels.get(task.project.key)-floor)<=near)continue
    }else if(room.owner?room.owner!==task.id:task.project.key!==room.key)continue
    const idx=seat++,point=desks[idx]
    point.y=(room.num-atrium.level)*height
    if(!visible(point))continue
    const here=local(task.id)
    if(here?.actor.visible)continue
    const m=lookup(task.id)
    if(!m)continue
    drawn.add(task.id)
    // The local detail scheduler must pose the rig again when it returns.
    m.drawn=false
    if(!here){remote.add(m);m.visitorTask=task}
    const key=room.num+'/'+idx+'/'+task.id
    if(m.remoteKey!==key||t>=m.nextRemote||here){
     m.remoteKey=key;m.nextRemote=t+[.25,.16,.11][drink.quality]
     lead.roam(m,point,t,dt,view)
    }else m.actor.visible=true
    if(--budget===0)return
   }
  }
 }
 function cancel(kind){
  for(const j of jobs.values())if(!kind||kind==='conference'&&j.mode===kind||kind===j.pose?.kind)finish(j)
 }
 function status(){
  return [...jobs.values()].map(j=>{
   const t=board.get(j.id)
   return (t?.hireName||t?.provider||'')+' · '+titles[j.pose?.kind||j.mode]+' · '+Math.round(j.pose?.floor??j.home)+'F'
  }).join('　')
 }
 return {send,tick,invite,seatGuests,invalidate,jobs,away:id=>jobs.has(id),ready,cancel,status,reserved:d=>[...jobs.values()].some(j=>j.coffee===d||j.queue.some(q=>q.device===d))}
}
