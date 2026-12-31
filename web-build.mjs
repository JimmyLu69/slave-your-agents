// Public deployments use only this static allowlist. No office server or project data.
import {createRequire} from 'node:module'
const sharp=createRequire(new URL('./packaging/web/package.json',import.meta.url))('sharp')
import {files,modules} from './public-assets.mjs'
import {mkdirSync,writeFileSync,readFileSync,existsSync,readdirSync,lstatSync} from 'node:fs'
import {join,dirname,relative,resolve,sep} from 'node:path'
const out=resolve('dist','web')
const build=new Map()
for(const [url,source] of Object.entries(files)){
 if(['/park','/manage','/manage.js','/manage.css','/welcome.js'].includes(url))continue
 const name=url==='/'?'index.html':url.slice(1)
 if(!/\.(html|js|css|jpg|bin|woff2|glb|json)$/.test(name)||name.includes('..')||name.startsWith('/'))throw Error('Unexpected asset '+name)
 let bytes=readFileSync(source)
 // Re-encode only the web copy. Keep the original face and hand detail.
 if(name.endsWith('.jpg')&&!name.endsWith('/driver.jpg')){
  const skyline=/\/(manhattan|view\d+)\.jpg$/.test(name)
  bytes=await sharp(bytes).resize({width:skyline?2304:768,withoutEnlargement:true})
   .jpeg({quality:skyline?83:80,chromaSubsampling:skyline?'4:2:0':'4:4:4'}).toBuffer()
 }
 build.set(name,bytes)
}
for(const [url,source] of Object.entries(modules)){
 build.set(url.slice(1),readFileSync('node_modules/three/examples/jsm/'+source,'utf8').replaceAll("from 'three'","from '/three.module.js'"))
}
for(const name of ['demo.js','demo.css','LICENSE','SCENE-CREDITS.md'])build.set(name,readFileSync(name))
// Start the wardrobe, portraits and floor textures alongside the JS module graph.
const preload=[]
for(const name of build.keys()){
 if(!name.startsWith('assets/'))continue
 if(/(Diffuse|nor_gl|driver)\.jpg$/.test(name))preload.push('<link rel="preload" as="image" crossorigin href="/'+name+'">')
 if(/\.(glb|bin|json)$/.test(name))preload.push('<link rel="preload" as="fetch" crossorigin href="/'+name+'">')
}
for(const name of ['assets/webxr-LICENSE.md','assets/office-people-CREDITS.txt',...['latin','display','hans','song'].map(f=>'fonts/'+f+'-OFL.txt')])build.set(name,readFileSync(name))
for(const name of ['three','@fontsource-variable/fraunces','@fontsource-variable/manrope']){
 build.set('licenses/'+name.split('/').pop()+'.txt',readFileSync('node_modules/'+name+'/LICENSE'))
}
build.set('licenses/qr.md',readFileSync('node_modules/qrcode-generator/README.md'))
const index=build.get('index.html').toString().replace('<title>', '<link rel="icon" href="data:,">'+preload.join('')+'<title>')
build.set('index.html',index.replace('<html lang=', '<html data-office-demo="1" lang=').replace('<title>Slave Your Agents</title>',
 '<title>Slave Your Agents · 办公室体验版</title><link rel="stylesheet" href="/demo.css">').replace('<script type="module" src="/boot.js"', '<script type="module" src="/demo.js"></script><script type="module" src="/boot.js"'))
if(!build.get('index.html').includes('data-office-demo="1"'))throw Error('Missing demo flag')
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
