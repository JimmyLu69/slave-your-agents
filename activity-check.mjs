import {activities} from './activity.mjs'
import {mkdtemp,mkdir,writeFile,appendFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
const base=await mkdtemp(join(tmpdir(),'office-meta-'))
const stamp=Date.now
try{
 const dir=join(base,'.codex','sessions','2026','12','25'),claude=join(base,'.claude','sessions')
 for(const folder of [dir,claude])await mkdir(folder,{recursive:true})
 const agent=join(dir,'one.jsonl'),other=join(claude,'one.json')
 const line=(type,payload)=>JSON.stringify({timestamp:new Date().toISOString(),type,payload})+'\n'
 await writeFile(agent,line('session_meta',{cwd:base})+line('event_msg',{type:'task_started'})+line('turn_context',{model:'test-coder'})+line('event_msg',{type:'user_message',message:'private'}))
 const state=status=>writeFile(other,JSON.stringify({status,model:'test-claude',pid:process.pid,sessionId:'test',cwd:join(base,'.')}))
 await state('busy')
 const get=activities(base,base)
 const a=await get()
 assert.equal(a.agents.length,2)
 assert.deepEqual(a.agents.map(a=>a.model).sort(),['test-claude','test-coder'])
 assert.equal(a.agents[0].project.key,a.agents[1].project.key)
 assert(!JSON.stringify(a).includes('private'))
 assert(!JSON.stringify(a).includes(base))
 await appendFile(agent,line('event_msg',{type:'task_complete'}))
 Date.now=()=>stamp()+6000
 assert.deepEqual((await get()).agents.map(a=>a.provider),['Claude'])
 await state('idle')
 Date.now=()=>stamp()+12000
 assert.deepEqual((await get()).agents,[])
 console.log('Shared workspace, metadata filtering, end and idle OK')
}finally{Date.now=stamp;await rm(base,{recursive:true,force:true})}
