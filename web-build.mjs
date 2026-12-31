// Public deployments use only this static allowlist. No office server or project data.
import {createRequire} from 'node:module'
const webRequire=createRequire(new URL('./packaging/web/package.json',import.meta.url))
const sharp=webRequire('sharp'),esbuild=webRequire('esbuild')
import {files,modules} from './public-assets.mjs'
import {mkdirSync,writeFileSync,readFileSync,existsSync,readdirSync,lstatSync} from 'node:fs'
import {join,dirname,relative,resolve,sep,posix} from 'node:path'
const out=resolve('dist','web')
const build=new Map()
// The opening camera is many metres from the agents. Keep the vertex streams,
// index buffers and UVs byte-for-byte. Extract the embedded JPEGs for streaming.
async function openingPortrait(name,source){
 const jsonEnd=20+source.readUInt32LE(12)
 const gltf=JSON.parse(source.subarray(20,jsonEnd))
 const bin=source.subarray(jsonEnd+8)
 if(gltf.buffers.length!==1||gltf.images.map(x=>x.name).join(',')!=='diffuse,orm,normal')throw Error('Unexpected portrait '+name)
 const parts=[]
 let offset=0
 for(const [i,view] of gltf.bufferViews.entries()){
  const start=view.byteOffset||0
  let data=bin.subarray(start,start+view.byteLength)
  const image=gltf.images.find(x=>x.bufferView===i)
  if(image){
   build.set('detail/'+name+'-'+image.name+'.jpg',data)
   data=await sharp(data).resize({width:image.name==='diffuse'?384:160,withoutEnlargement:true}).jpeg({quality:82}).toBuffer()
  }
  view.byteOffset=offset;view.byteLength=data.length
  const padding=Buffer.alloc((4-data.length%4)%4)
  parts.push(data,padding);offset+=data.length+padding.length
 }
 gltf.buffers[0].byteLength=offset
 const json=Buffer.from(JSON.stringify(gltf))
 const padded=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)])
 const header=Buffer.from(source.subarray(0,20)),chunk=Buffer.from(source.subarray(jsonEnd,jsonEnd+8))
 header.writeUInt32LE(28+padded.length+offset,8)
 header.writeUInt32LE(padded.length,12)
 chunk.writeUInt32LE(offset)
 return Buffer.concat([header,padded,chunk,...parts])
}
const detail={}
for(const [url,source] of Object.entries(files)){
 if(['/park','/manage','/manage.js','/manage.css','/welcome.js'].includes(url))continue
 const name=url==='/'?'index.html':url.slice(1)
 if(!/\.(html|js|css|jpg|bin|woff2|glb|json)$/.test(name)||name.includes('..')||name.startsWith('/'))throw Error('Unexpected asset '+name)
 let bytes=readFileSync(source)
 if(/^assets\/portrait-(man|woman)\.glb$/.test(name))bytes=await openingPortrait(posix.basename(name,'.glb'),bytes)
 // These full textures are identical to the previous web version. Small
 // previews are used only until the first interactive frame.
 if(name.endsWith('.jpg')&&!name.startsWith('assets/driver')){
  const skyline=/\/(manhattan|view\d+)\.jpg$/.test(name)
  bytes=await sharp(bytes).resize({width:skyline?2304:768,withoutEnlargement:true})
   .jpeg({quality:skyline?83:80,chromaSubsampling:skyline?'4:2:0':'4:4:4'}).toBuffer()
  if(bytes.length>50000){
   const full='detail/'+posix.basename(name)
   build.set(full,bytes)
   detail['/'+name]='/'+full
   bytes=await sharp(bytes).resize({width:skyline?1024:352,withoutEnlargement:true}).jpeg({quality:81}).toBuffer()
  }
 }
 build.set(name,bytes)
}
for(const [url,source] of Object.entries(modules)){
 build.set(url.slice(1),readFileSync('node_modules/three/examples/jsm/'+source,'utf8').replaceAll("from 'three'","from '/three.module.js'"))
}
for(const name of ['demo.js','demo-desk.js','demo.css','LICENSE','SCENE-CREDITS.md'])build.set(name,readFileSync(name))
for(const name of ['assets/webxr-LICENSE.md','assets/office-people-CREDITS.txt',...['latin','display','hans','song'].map(f=>'fonts/'+f+'-OFL.txt')])build.set(name,readFileSync(name))
for(const name of ['three','@fontsource-variable/fraunces','@fontsource-variable/manrope']){
 build.set('licenses/'+name.split('/').pop()+'.txt',readFileSync('node_modules/'+name+'/LICENSE'))
}
build.set('licenses/qr.md',readFileSync('node_modules/qrcode-generator/README.md'))
// Resolve exclusively against the same in-memory whitelist as the HTML.
// No file-system fallback is allowed when following a module import.
const runtime=await esbuild.build({
 stdin:{contents:`
  import {initLanguage} from './language.js'
  import {installFocus} from './focus.js'
  window.officeStartup.step('正在初始化渲染器',6)
  await initLanguage()
  installFocus(true)
  await import('./room.js')
 `,sourcefile:'web-entry.js',resolveDir:'/'},
 write:false,bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true,legalComments:'inline',
 plugins:[{name:'public-office',setup(api){
  api.onResolve({filter:/.*/},args=>{
   if(args.path==='/demo.js')return {path:args.path,external:true}
   const name=posix.resolve('/',posix.dirname(args.importer||'index.js'),args.path).replace(/^\//,'')
   if(!build.has(name)||!name.endsWith('.js'))throw Error('Unlisted demo import '+name)
   return {path:name,namespace:'office'}
  })
  api.onLoad({filter:/.*/,namespace:'office'},args=>({contents:build.get(args.path).toString(),loader:'js'}))
 }}]
})
build.set('office-app.js',runtime.outputFiles[0].contents)
const assetSizes={},preloads=[
 '<link rel="icon" href="data:,">',
 '<link rel="modulepreload" fetchpriority="high" href="/demo.js">',
 '<link rel="modulepreload" href="/demo-desk.js">',
 '<link rel="modulepreload" fetchpriority="high" href="/office-app.js">',
 '<link rel="preload" href="/demo-cover.jpg" as="image">',
 ...['manrope','fraunces','fonts/latin'].map(f=>'<link rel="preload" href="/'+f+'.woff2" as="font" type="font/woff2" crossorigin>')
]
for(const [name,data] of build){
 if(!name.startsWith('assets/')||!/(?:jpg|glb|json|bin)$/.test(name))continue
 assetSizes['/'+name]=data.length
 if(!/^assets\/(manhattan|view\d+)\.jpg$/.test(name))preloads.push('<link rel="preload" as="fetch" fetchpriority="low" crossorigin href="/'+name+'">')
}
// Inline one compressed stylesheet. No chained @import or render-blocking
// requests ahead of the first useful loading screen.
const sheets=[]
const base=build.get('index.html').toString().replace(/<link rel="stylesheet" href="\/([^"]+)">/g,(_,file)=>{
 sheets.push(build.get(file).toString().replace("@import url('/desk-tools.css');",()=>build.get('desk-tools.css').toString()))
 return ''
})
const css=await esbuild.transform([...sheets,build.get('demo.css').toString()].join('\n'),{loader:'css',minify:true,target:'es2022'})
const intro=readFileSync('demo.html','utf8')
const html=base.replace('<html lang=', '<html data-office-demo="1" lang=')
 .replace('<title>Slave Your Agents</title>',()=>'<title>Slave Your Agents · 办公室体验版</title>'+preloads.join('')+'<style>'+css.code+'</style>')
 .replace(/<script type="module" src="\/boot.js"[^>]*><\/script>/,()=>'<script id="assetSizes" type="application/json">'+JSON.stringify({assetSizes,detail})+'</script>'+intro)
if(!html.includes('data-office-demo="1"')||!html.includes('id="demoPlay"'))throw Error('Missing demo shell')
build.set('index.html',html)
build.set('demo-cover.jpg',readFileSync('demo-cover.jpg'))
if(existsSync(out)){
 if(lstatSync(out).isSymbolicLink())throw Error('Invalid web output')
 for(const name of readdirSync(out,{recursive:true})){
  const item=lstatSync(join(out,name))
  if(item.isSymbolicLink()||!item.isDirectory()&&!build.has(name.split(sep).join('/')))throw Error('Unlisted output: '+name)
 }
}
for(const [name,data] of build){
 const file=join(out,name)
 if(relative(out,file).startsWith('..'))throw Error(name)
 mkdirSync(dirname(file),{recursive:true})
 writeFileSync(file,data)
}
console.log('Public walkthrough · '+build.size+' files in '+out)
