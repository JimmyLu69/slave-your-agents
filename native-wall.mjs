import {randomUUID} from 'node:crypto'

// Only a trusted desktop host can register a launcher, before server startup.
// No executable, path, environment or argument comes from an HTTP request.
const sources=new Map()
let last=null
export function registerNativeGame({id,name,title,inspect,launch,cover}){
 if(!/^[a-z0-9-]+$/.test(id)||sources.has(id))throw Error('Invalid or duplicate native game')
 sources.set(id,{name,title,inspect,launch,cover})
}
export function nativeGames(){
 const entries=[]
 for(const [id,source] of sources){
  try{
   const version=source.inspect()
   if(!version){source.version=null;continue}
   if(source.version!==version){
    source.version=version
    source.ticket=randomUUID()
   }
   entries.push({key:'native:'+id,name:source.name,title:source.title,native:true,version,poster:!!source.cover,ticket:source.ticket})
  }catch{source.version=null}
 }
 return entries
}
export function nativeCover(ticket){
 for(const source of sources.values()){
  if(source.ticket===ticket&&source.version)return source.cover?.(source.version)
 }
}
export function nativeStatus(){return last||{phase:'idle'}}
export function startNativeGame(ticket){
 const game=nativeGames().find(g=>g.ticket===ticket)
 if(!game)return
 if(last?.phase==='starting'||last?.phase==='running')return last.key===game.key?last:null
 const run=last={key:game.key,id:randomUUID(),phase:'starting'}
 const finish=phase=>{if(run.phase==='starting'||run.phase==='running')run.phase=phase}
 try{
  const source=sources.get(game.key.slice(7))
  const child=source.launch(game.version,()=>{if(run.phase==='starting')run.phase='running'})
  child.once('error',()=>finish('failed'))
  child.once('close',code=>finish(code===0?'done':'failed'))
 }catch{finish('failed')}
 return run
}
