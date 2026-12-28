import http from 'node:http'
import {resolve,relative,extname,isAbsolute,sep} from 'node:path'
import {realpathSync,statSync,createReadStream} from 'node:fs'
import {randomUUID} from 'node:crypto'

// Only the project's explicit play/ export is public to the sandboxed game.
// A separate loopback origin keeps game scripts away from the office API.
export function playWall(root,office){
 const base=resolve(root,'play'), prefix='/'+randomUUID()+'/'
 const types={'.html':'text/html;charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.json':'application/json','.glb':'model/gltf-binary','.gltf':'model/gltf+json','.bin':'application/octet-stream','.wasm':'application/wasm','.woff2':'font/woff2','.wav':'audio/wav'}
 function asset(name){
  if(!name||name.split('/').some(s=>!s||s.startsWith('.')||/[\\:]/.test(s)))return
  try{
   const path=realpathSync(resolve(base,name)),rel=relative(base,path),type=types[extname(path).toLowerCase()]
   if(!type||rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel)||realpathSync(base)!==base)return
   const stat=statSync(path)
   if(stat.isFile())return {path,type,stamp:stat.mtimeMs}
  }catch{}
 }
 let host
 const srv=http.createServer((req,r)=>{
  const fail=()=>{r.writeHead(404);r.end()}
  if(req.headers.host!==host||req.method!=='GET'||!req.url.startsWith(prefix))return fail()
  let file
  try{file=asset(decodeURIComponent(req.url.split('?')[0].slice(prefix.length))||'index.html')}catch{}
  if(!file)return fail()
  r.writeHead(200,{'Content-Type':file.type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
   'Access-Control-Allow-Origin':'null','Content-Security-Policy':"sandbox allow-scripts allow-pointer-lock; default-src 'none'; script-src http://"+host+" 'unsafe-inline'; style-src http://"+host+" 'unsafe-inline'; img-src http://"+host+" data: blob:; connect-src http://"+host+"; font-src http://"+host+"; media-src http://"+host+"; frame-ancestors "+office})
  createReadStream(file.path).on('error',()=>r.destroy()).pipe(r)
 })
 srv.listen(0,'127.0.0.1',()=>{host='127.0.0.1:'+srv.address().port}).unref()
 return (cover=false)=>{
  if(cover)return asset('cover.png')
  const entry=host&&asset('index.html')
  return entry?{url:'http://'+host+prefix,stamp:entry.stamp,cover:asset('cover.png')?.stamp}:{}
 }
}
