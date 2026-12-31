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
