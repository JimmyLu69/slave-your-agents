import {randomUUID} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {mkdirSync,readFileSync,writeFileSync,renameSync,readdirSync,unlinkSync,realpathSync,lstatSync,statSync} from 'node:fs'
import {join,resolve,relative,isAbsolute,sep} from 'node:path'

const exec=promisify(execFile)
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value)
const stale='派单状态已变化，请刷新重试'
const disabled='全公司已暂停派单，请先恢复'
const directoryId=path=>{
 const st=statSync(path,{bigint:true})
 if(!st.isDirectory())throw Error('原工作树无效')
 return st.ino+'/'+st.birthtimeNs
}
const mk=dir=>mkdirSync(dir,{recursive:true,mode:0o700})
function read(file){
 const stat=lstatSync(file)
 if(!stat.isFile()||stat.nlink!==1||stat.size>4000000)throw Error('记录无效')
 return JSON.parse(readFileSync(file,'utf8'))
}
function write(file,value){
 const tmp=file+'.'+randomUUID()+'.tmp'
 writeFileSync(tmp,JSON.stringify(value),{mode:0o600,flag:'wx'})
 renameSync(tmp,file)
}
function occupied(pid){
 if(!Number.isSafeInteger(pid)||pid<=0)return true
 try{process.kill(pid,0);return true}catch(e){return e.code!=='ESRCH'}
}
async function git(cwd,...args){
 // Do not inherit a git hook's repository or index, or run checkout hooks.
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^GIT_/i.test(k)))
 const result=await exec('git',['-c','core.hooksPath='+ (process.platform==='win32'?'NUL':'/dev/null'),'-c','core.fsmonitor=false',...args],
  {cwd,env:{...env,GIT_TERMINAL_PROMPT:'0'},windowsHide:true,timeout:90000,maxBuffer:1048576})
 return result.stdout.trim()
}
async function repository(p){
 try{
  const root=realpathSync(await git(p.cwd,'rev-parse','--show-toplevel'))
  if(root!==p.cwd&&(process.platform!=='win32'||realpathSync.native(root)!==realpathSync.native(p.cwd)))throw Error()
  const base=await git(root,'rev-parse','--verify','HEAD^{commit}')
  if(!/^[a-f0-9]{40,64}$/.test(base))throw Error()
  return base
 }catch{throw Error('请先接入已有提交的 Git 仓库根目录')}
}
export function dispatchDesk({projects,home,fixture}){
 // Test processes opt in to a private temporary home. Never use the user's
 // existing checkpoints, Git worktrees, or preferences when running fixtures.
 const base=fixture?process.env.SYA_TEST_DISPATCH_HOME:home
 const root=base&&join(base,'.slave-your-agents','dispatch-v1')
 const local=new Map(),proofs=new WeakMap(),token=randomUUID()
 let paused=false,stamp=randomUUID(),preparing=0
 const check=()=>{if(paused)throw Error(disabled)}
 for(const {key,cwd} of projects){
  if(!cwd||!/^[a-f0-9]{20}$/.test(key)||!root)continue
  const dir=join(root,key)
  const p={key,cwd,dir,config:join(dir,'settings.json'),trees:join(dir,'trees'),lost:new Map(),sources:new Map(),active:new Set(),revision:randomUUID()}
  local.set(key,p)
  try{
   const cfg=read(p.config)
   if(typeof cfg.isolate!=='boolean'||typeof cfg.save!=='boolean')throw Error('配置无效')
   p.isolate=cfg.isolate;p.save=cfg.save
  }catch(e){if(e.code!=='ENOENT')p.fault=p.configError=true}
  try{
   for(const file of readdirSync(dir)){
    // A process may have exited while revalidating a claimed worktree.
    // Keep its draft available, but never replay it without confirmation.
    const claim=file.match(/^([a-f0-9-]+\.json)\.(\d+)\.([a-f0-9-]+)\.claim$/)
    if(claim&&(!uuid(claim[3])||occupied(Number(claim[2]))))continue
    const source=claim?.[1]||file
    if(!source.endsWith('.json')||!uuid(source.slice(0,-5)))continue
    let r
    try{r=read(join(dir,file))}catch(e){if(e.code!=='ENOENT')p.fault=true;continue}
    if(!r||!['session','chain','lead','dependency','recruit'].includes(r.kind))continue
    if(r.key!==key||source!==r.id+'.json'||!uuid(r.stamp)||occupied(r.pid))continue
    if(!Array.isArray(r.queue)||!r.queue.length||r.queue.length>13||r.queue.some(t=>typeof t!=='string'||!t.trim()||t.length>16000))continue
    p.sources.set(r.id,file);p.lost.set(r.id,r)
   }
  }catch(e){if(e.code!=='ENOENT')p.fault=true}
 }
 function project(key){
  const p=local.get(key)
  if(!p)throw Error('需要本机已接入的项目')
  return p
 }
 function savedTrees(p){
  if(!p)return []
  try{
   return readdirSync(p.trees,{withFileTypes:true}).filter(e=>e.isDirectory()&&uuid(e.name))
    .map(e=>({branch:'office/'+e.name,path:treePath(p,e.name)}))
  }catch{return []}
 }
 function view(key,detail=false){
  const p=local.get(key)
  return {paused,stamp,local:!!p,revision:p?.revision,isolate:!!p?.isolate,save:!!p?.save,
   saved:detail?savedTrees(p):undefined,fault:!!p?.fault,missing:p?.lost.size||0,rows:detail&&p?[...p.lost.values()].sort((a,b)=>a.at-b.at):undefined}
 }
 async function configure({key,isolate,save,revision},reserved=()=>false){
  const p=project(key)
  if(typeof isolate!=='boolean'||typeof save!=='boolean'||p.revision!==revision)throw Error(stale)
  if(isolate)await repository(p)
  if(p.revision!==revision)throw Error(stale)
  if(isolate!==!!p.isolate&&reserved())throw Error('该项目已有自动团队运行')
  mk(p.dir)
  write(p.config,{isolate,save})
  Object.assign(p,{isolate,save,revision:randomUUID(),fault:false,configError:false})
  if(!save)for(const id of p.active)forget(key,id)
 }
 function forget(key,id){
  const p=local.get(key)
  if(!p?.active.has(id))return
  try{unlinkSync(join(p.dir,id+'.json'));p.active.delete(id)}catch{p.fault=true}
 }
 // Only unfinished, explicitly opted-in local instructions are checkpointed.
 // No approvals, messages from tools, model outputs or IPC identities.
 function remember(key,id,data){
  const p=local.get(key)
  if(!p?.save||!uuid(id))return
  if(!data?.queue?.length||data.queue.some(t=>t.includes('[office-feedback]')||t.length>16000))return forget(key,id)
  try{
   write(join(p.dir,id+'.json'),{...data,id,key,origin:directoryId(p.cwd),treeId:data.tree?directoryId(treePath(p,data.tree)):undefined,pid:process.pid,owner:token,stamp:randomUUID(),at:Date.now()})
   p.active.add(id)
  }catch{p.fault=true}
 }
 const treePath=(p,id)=>join(p.trees,id)
 // Keep a private identity for each verified checkout. Never follow a replaced
 // directory, changed gitfile or manually switched branch when mutating it.
 function verify(tree){
  if(!tree)return
  const proof=proofs.get(tree)
  try{
   if(!proof||directoryId(proof.root)!==proof.origin||directoryId(tree.path)!==proof.treeId||
    realpathSync(tree.path)!==tree.path||readFileSync(join(tree.path,'.git'),'utf8')!==proof.registration||
    readFileSync(join(proof.meta,'HEAD'),'utf8').trim()!=='ref: refs/heads/'+tree.branch)throw Error()
  }catch{throw Error('原工作树无效')}
 }
 async function prepare(key,existing,fixedBase){
  const p=local.get(key)
  if(p?.configError)throw Error('无法读取派单设置')
  if(!existing&&!p?.isolate&&!fixedBase)return
  if(!p||existing&&!uuid(existing))throw Error('原工作树无效')
  const revision=p.revision,epoch=stamp
  const id=existing||randomUUID(),path=treePath(p,id),branch='office/'+id
  const rel=relative(p.cwd,p.trees)
  if(!rel||!isAbsolute(rel)&&!rel.startsWith('..'+sep))throw Error('工作树不能放在当前项目内部')
  preparing++
  try{
   const origin=directoryId(p.cwd),base=await repository(p)
   if(fixedBase&&base!==fixedBase)throw Error('项目提交已变化，请重新竞标')
   const tree={id,branch,path,base}
   check()
   if(p.revision!==revision||stamp!==epoch)throw Error(stale)
   try{
    mk(p.trees)
    if(realpathSync(p.trees)!==resolve(p.trees))throw Error()
    if(!existing)await git(p.cwd,'worktree','add','--no-track','-b',branch,'--',path,base)
    if(realpathSync(path)!==path||await git(path,'symbolic-ref','--short','HEAD')!==branch)throw Error()
    const common=async cwd=>realpathSync.native(resolve(cwd,await git(cwd,'rev-parse','--git-common-dir')))
    if(await common(p.cwd)!==await common(path))throw Error()
    if(existing)tree.base=await git(path,'rev-parse','--verify','HEAD^{commit}')
    const meta=realpathSync(await git(path,'rev-parse','--absolute-git-dir'))
    proofs.set(tree,{root:p.cwd,origin,meta,treeId:directoryId(path),registration:readFileSync(join(path,'.git'),'utf8')})
    verify(tree)
   }catch{throw Error('无法创建或验证独立工作树，请检查 Git 和磁盘空间。未向原目录派单。')}
   check()
   if(p.revision!==revision||stamp!==epoch)throw Error(stale)
   return tree
  }finally{preparing--}
 }
 async function recover(data,launch){
  const p=project(data.key),row=p.lost.get(data.id)
  if(!row||row.stamp!==data.stamp||data.confirm!==true)throw Error(stale)
  const path=join(p.dir,p.sources.get(row.id)),claim=join(p.dir,row.id+'.json.'+process.pid+'.'+token+'.claim')
  // One service wins an atomic rename even if the same project is open twice.
  let current
  try{current=read(path)}catch{throw Error(stale)}
  if(current.stamp!==row.stamp)throw Error(stale)
  renameSync(path,claim)
  p.lost.delete(row.id)
  let result={ok:true}
  try{
   if(data.action==='recover'){
    check()
    if(row.kind!=='session'||!p.save)throw Error('请先开启断点记录。流程和依赖需要重新指定员工。')
    if(row.origin!==directoryId(p.cwd)||row.tree&&(!uuid(row.tree)||row.treeId!==directoryId(treePath(p,row.tree))))throw Error('原工作树无效')
    const id=await launch(row)
    result={ok:true,id}
   }
  }catch(e){
   renameSync(claim,path);p.lost.set(row.id,row)
   throw e
  }
  p.sources.delete(row.id)
  try{unlinkSync(claim)}catch{p.fault=true}
  return result
 }
 function toggle(value,expected){
  if(typeof value!=='boolean'||value===paused||stamp!==expected)throw Error(stale)
  paused=value;stamp=randomUUID()
 }
 return {check,base:key=>repository(project(key)),get paused(){return paused},get stamp(){return stamp},get preparing(){return preparing},
  view,configure,prepare,verify,remember,forget,recover,toggle}
}
