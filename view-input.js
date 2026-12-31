// Pointer lock supplies relative motion. Outside lock, measure from the last
// canvas position so returning from a menu never counts as a mouse movement.
export function viewMotion(){
 let x,y,last=-Infinity,previous=0
 function reset(start){
  x=start?.clientX;y=start?.clientY
  last=-Infinity;previous=0
 }
 function read(event,locked){
  if(!locked){
   const dx=event.clientX-x,dy=event.clientY-y
   x=event.clientX;y=event.clientY
   if(!Number.isFinite(dx)||!Number.isFinite(dy)||Math.max(Math.abs(dx),Math.abs(dy))>320)return null
   return {dx,dy}
  }
  // A frame can carry many small high-DPI samples. Reject individual cursor
  // warps, never the sum of a deliberate fast turn or an entire slow frame.
  const samples=event.getCoalescedEvents?.()
  let dx=0,dy=0
  for(const s of samples?.length?samples:[event]){
   const n=Math.max(Math.abs(s.movementX),Math.abs(s.movementY))
   if(!n||!Number.isFinite(n))continue
   const elapsed=s.timeStamp-last
   const limit=elapsed>160||elapsed<0?128:Math.min(384,Math.max(192,previous*5))
   if(n>limit)continue
   last=s.timeStamp;previous=n
   dx+=s.movementX;dy+=s.movementY
  }
  return dx||dy?{dx,dy}:null
 }
 return {read,reset}
}

export function lookSettings(host){
 const values={normal:1,aim:1,third:1},ranges=[]
 const menu=document.createElement('details'),head=document.createElement('summary')
 menu.className='lookSettings';head.textContent='鼠标灵敏度';menu.append(head)
 for(const [id,label] of [['normal','普通视角'],['aim','开镜'],['third','第三人称']]){
  const row=document.createElement('label'),n=document.createElement('input'),out=document.createElement('output')
  n.type='range';n.min=25;n.max=200;n.step=5;n.id='look-'+id
  const key='officeLook-'+id
  const refresh=()=>{values[id]=n.valueAsNumber/100;out.value=n.value+'%'}
  n.value=100
  try{const v=Number(localStorage.getItem(key));if(v>=25&&v<=200)n.value=v}catch{}
  n.oninput=()=>{refresh();try{localStorage.setItem(key,n.value)}catch{}}
  refresh();row.append(label,n,out);menu.append(row);ranges.push(n)
 }
 const reset=document.createElement('button')
 reset.type='button';reset.textContent='恢复默认'
 reset.onclick=()=>{for(const n of ranges){n.value=100;n.oninput()}}
 menu.append(reset);host.append(menu)
 return values
}
