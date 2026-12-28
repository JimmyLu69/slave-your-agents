import {spawnSync} from 'node:child_process'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {detect} from './providers.mjs'
const prefix='--project='
const projects=process.argv.filter(a=>a.startsWith(prefix))
for(let i=2;i<process.argv.length;i++)if(process.argv[i].startsWith(prefix))process.argv[i]=prefix+resolve(process.argv[i].slice(prefix.length))
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
if(Number(process.versions.node.split('.')[0])<20)throw Error('Node.js 20+ required')
const lock=readFileSync('package-lock.json','utf8')
const installed='node_modules/.office-dependencies'
if(!existsSync(installed)||readFileSync(installed,'utf8')!==lock||!existsSync('node_modules/three/build/three.module.js')){
 const args=['ci','--ignore-scripts','--no-audit','--no-fund']
 const step=process.platform==='win32'?spawnSync('cmd.exe',['/d','/c','npm.cmd',...args],{stdio:'inherit'}):spawnSync('npm',args,{stdio:'inherit'})
 if(step.error||step.status!==0)throw step.error||Error('npm ci failed')
 writeFileSync(installed,lock)
}
console.log('Detected providers',detect())
if(!projects.length)mkdirSync('studio',{recursive:true})
if(!process.argv.includes('--no-open'))process.argv.push('--open')
await import('./server.mjs')
