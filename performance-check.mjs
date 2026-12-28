import assert from 'node:assert/strict'
import {frameGovernor,hiddenByWall} from './performance.js'

const controller=frameGovernor()
let now=10,quality=1
function run(fps,seconds,paused=false){
 for(let i=0;i<seconds*fps;i++){
  const next=controller.sample(now+=1000/fps,quality,paused)
  if(next)quality=next.level
 }
 return quality
}
assert.equal(run(25,3),1)
assert.equal(run(25,2),0)
assert.equal(run(60,17),0)
assert.equal(run(60,4),1)
assert.equal(run(60,22),2)
assert.equal(run(15,10,true),2)
assert.equal(run(12,2),2)
assert.equal(run(25,4),1)
const walls=[{axis:'x',across:'z',plane:1,mid:9,half:4}]
const eye={x:0,y:1.6,z:9}
assert(hiddenByWall(walls,eye,{x:5,z:9},.8,2.2))
assert(!hiddenByWall(walls,eye,{x:1.3,z:9},.8,2.2))
assert(!hiddenByWall(walls,eye,{x:2,z:1},.8,2.2))
assert(!hiddenByWall([],eye,{x:5,z:9},.8,2.2))
console.log('PASS: automatic quality, cooldown, suspended samples and conservative wall bounds')
