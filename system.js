import {installFocus,recordingMode,publicDemo} from './focus.js'
import {tr,currentLanguage,ask as confirm} from './language.js'
import {installTools} from './desk-tools.js'
import {commandMenu} from './office-actions.js'
import {designs,saveDesign} from './saves.js'

const $=id=>document.getElementById(id)
function node(tag,text=''){
 const n=document.createElement(tag);n.textContent=text;return n
}
function group(...children){
 const row=node('div');row.className='syRow';row.append(...children);return row
}
const percent=v=>Number.isFinite(v)?v+'%':'—'
const ram=n=>n>0?(n>1073741824?(n/1073741824).toFixed(1)+' GB':Math.round(n/1048576)+' MB'):'—'
async function api(path,data={}){
 const response=await fetch('/desk/'+path,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify(data)})
 const value=await response.json()
 if(!response.ok)throw Error(value.error||'操作失败')
 return value
}
export function install(scene,read){
 if(publicDemo)return installFocus(scene)
 if(location.hash==='#office-window')sessionStorage.trayWindow='1'
 const route=to=>{
  if(to==='hide'&&sessionStorage.trayWindow==='1')window.close()
  if(to!=='hide')localStorage.officeMode=to
  const url=to==='hide'?'/park':to==='manage'?'/manage':'/'
  if(location.pathname!==url)location.replace(url)
  else window.focus()
 }
 if(scene)window.addEventListener('storage',e=>{
  if(e.key==='officeMode'&&e.newValue==='manage')route('manage')
 })
 const control=new EventSource('/window')
 control.onmessage=e=>route(e.data)
 if(location.pathname==='/park')return
 installFocus(scene,api)
 if(recordingMode){
  if(scene)$('liteMode').onclick=()=>route('manage')
  else $('fullMode').onclick=()=>route('office')
  return
 }
 installTools(api,scene,read)
 control.addEventListener('notice',e=>{
  if(!window.Notification||Notification.permission!=='granted')return
  const {id,message}=JSON.parse(e.data)
  new Notification('Slave Your Agents',{body:message.replace(/[^·]+$/,suffix=>tr(suffix)),tag:id})
 })
 if(!scene){
  const sheet=node('link');sheet.rel='stylesheet';sheet.href='/office-actions.css';document.head.append(sheet)
  commandMenu(read)
 }
 const views={}
 if(scene)window.addEventListener('office-ready',e=>Object.assign(views,e.detail.projects))
 const projects=async e=>{
  const {openProjects}=await import('/projects.js')
  openProjects(api,e?.detail||{},views)
 }
 $('openProjects').onclick=()=>projects({detail:{key:$('openProjects').dataset.key}})
 window.addEventListener('office-projects',projects)
 const css=node('link');css.rel='stylesheet';css.href='/system.css';document.head.append(css)
 const dialog=node('dialog');dialog.id='sySystem'
 const tabs=node('div');tabs.className='syTabs'
 const body=node('section'),info=node('output')
 let version=0,timer,fps=0,frames=0,since=performance.now(),lastFrame=0
 const counter=node('span','— FPS')
 function pinFPS(on){
  counter.hidden=!on
  localStorage.officeFPS=on?'on':'off'
 }
 if(scene){
  counter.id='syFPS';counter.hidden=localStorage.officeFPS!=='on'
  document.body.append(counter)
 }
 if(scene)window.officeFrame=ms=>{
  if(ms-lastFrame>1200){since=ms;frames=0}
  lastFrame=ms
  frames++
  if(ms-since>=1000){
   fps=Math.round(frames*1000/(ms-since));since=ms;frames=0
   if(!counter.hidden)counter.textContent=fps+' FPS'
  }
 }
 async function run(fn){
  const stamp=version
  info.textContent=''
  try{await fn()}catch(e){if(stamp===version)info.textContent=e.message||'无法连接办公室'}
 }
 function button(label,fn){
  const b=node('button',label)
  b.type='button'
  b.onclick=async()=>{b.disabled=true;try{await run(fn)}finally{b.disabled=false}}
  return b
 }
 function cycle(fn,delay){
  const stamp=version
  const valid=()=>stamp===version&&dialog.open
  async function tick(){
   if(!valid())return
   if(!document.hidden)await run(()=>fn(valid))
   if(valid())timer=setTimeout(tick,delay)
  }
  tick()
 }
 const menu=['性能','系统与更新','手机遥控','存档']
 const pages=[meters,settings,remote,()=>designs({node,button,body,run,group})]
 function show(i,force=false){
  renderUpdate=null
  version++;clearTimeout(timer)
  body.replaceChildren();info.textContent=''
  tabs.replaceChildren(...menu.map((title,j)=>{
   const b=button(title,()=>show(j))
   if(i===j)b.className='on'
   return b
  }))
  run(()=>pages[i](force))
 }
 dialog.append(group(node('h2','办公室设置'),button('关闭',()=>dialog.close())),tabs,body,info)
 document.body.append(dialog)
 dialog.addEventListener('close',()=>{version++;clearTimeout(timer)})
 dialog.addEventListener('keydown',e=>e.stopPropagation())
 $('systemMenu').onclick=()=>{dialog.showModal();show(0)}
 if(scene)$('liteMode').onclick=()=>route('manage')
 else $('fullMode').onclick=()=>route('office')
 function meters(){
  const output=node('div','正在读取本机计数器…')
  body.replaceChildren(output)
  if(scene){
   const showFPS=node('input');showFPS.type='checkbox';showFPS.checked=!counter.hidden
   showFPS.onchange=()=>pinFPS(showFPS.checked)
   const label=node('label');label.append(showFPS,' 游玩时持续显示帧率')
   body.append(label,node('p','设置面板打开时会降低渲染频率。关闭面板后可查看实际游玩帧率。'))
  }
  cycle(async valid=>{
   const data=await api('meter')
   if(!valid())return
   const cards=node('div');cards.className='syMeters'
   const frame=scene?(performance.now()-lastFrame>1600?0:fps)+' FPS':'已关闭'
   for(const [k,v] of [['3D',frame],['CPU',percent(data.cpu)],['GPU',percent(data.gpu)],['内存',ram(data.used)]]){
    const block=node('div');block.append(node('small',k),node('strong',v));cards.append(block)
   }
   const table=node('table')
   function row(values,tag='td'){
    const tr=node('tr')
    for(const value of values)tr.append(node(tag,value))
    table.append(tr)
   }
   row(['进程 / Agent','CPU','GPU','工作集'],'th')
   const entry=(label,v)=>row([label,percent(v?.cpu),percent(v?.gpu),ram(v?.rss)])
   entry('办公室服务',data.office)
   for(const a of data.agents)entry(a.name+(!a.usage?(a.provider==='DeepSeek'?' · API':' · 无独立计数'):' · '+a.usage.id),a.usage)
   output.replaceChildren(cards,table,node('p','本机内存共 '+ram(data.total)+'。约每 2 秒刷新，CPU 首次采样需等待。下表只统计能定位的独立进程，不含子进程。GPU 取最繁忙引擎，不支持的计数显示 —。'))
  },2100)
 }
 const updates=$('checkUpdates')
 updates.hidden=false
 const updateText=scene?updates:updates.querySelector('span')
 let checking,installing=false,nextCheck=0,failed='',notice='',renderUpdate
 const automatic=()=>localStorage.officeUpdates==='on'&&localStorage.officeAutoInstall==='on'
 function badge(label='检查更新'){
  updates.title=updateText.textContent=tr(label)
  updates.classList.toggle('hasRelease',label!=='检查更新')
 }
 async function inspect(force=false){
  checking??=api('version',{force}).finally(()=>{checking=null})
  const result=await checking
  badge(result.staged?'重启生效':result.available?'可更新 · '+result.tag:'检查更新')
  return result
 }
 async function apply(result,auto){
  if(installing||!result.available||result.method==='manual'||auto&&!automatic())return
  if(!auto&&!confirm('更新到 '+result.tag+'？保留当前偏好，并先创建一份本地存档。'))return
  installing=true
  badge('正在更新…')
  notice='正在更新，请暂时不要关闭办公室…'
  renderUpdate?.(result)
  try{
   saveDesign('更新前自动存档')
   const r=await api('update',{tag:result.tag})
   notice=r.message
   badge('重启生效')
   result.staged=result.tag
   result.available=false
  }catch(e){
   failed=result.tag
   notice=e.message||'更新未完成'
   badge('更新未完成')
  }finally{installing=false;renderUpdate?.(result)}
 }
 async function poll(){
  if(localStorage.officeUpdates!=='on'||installing||document.hidden||Date.now()<nextCheck)return
  nextCheck=Date.now()+60000
  try{
   const r=await inspect()
   if(localStorage.officeUpdates!=='on')return
   nextCheck=Date.now()+6*3600000
   if(r.available&&automatic()&&r.method!=='manual'&&failed!==r.tag){
    if(!r.idle||document.hidden)nextCheck=Date.now()+60000
    else await apply(r,true)
   }
   renderUpdate?.(r)
  }catch{nextCheck=Date.now()+15*60000}
 }
 updates.onclick=()=>{dialog.showModal();show(1,true)}
 dialog.addEventListener('close',()=>{renderUpdate=null})
 window.addEventListener('storage',e=>{
  if(e.key==='officeUpdates'||e.key==='officeAutoInstall'){nextCheck=0;poll()}
 })
 document.addEventListener('visibilitychange',poll)
 setInterval(poll,60000)
 poll()
 async function settings(force=false){
  const stamp=version
  body.textContent='读取系统设置…'
  const {tray,windows,updateMethod}=await api('status')
  if(stamp!==version)return
  const area=node('div')
  area.setAttribute('aria-live','polite')
  const update=node('input');update.type='checkbox';update.checked=localStorage.officeUpdates==='on'
  const auto=node('input');auto.type='checkbox';auto.id='autoInstall';auto.checked=automatic()
  const label=node('label');label.append(update,' 启动时检查正式版')
  const consent=node('label');consent.hidden=updateMethod==='manual';consent.append(auto,' 空闲时自动安装')
  const draw=result=>{
   if(stamp!==version)return
   const link=node('a','查看发布说明');link.href=result.url;link.target='_blank';link.rel='noopener noreferrer'
   const status=result.staged?'重启生效':result.available?'':'无需更新'
   area.replaceChildren(node('p','当前 v'+result.installed+'　/　最新 '+result.tag+(status?'　·　'+tr(status):'')),link)
   if(notice)area.append(node('p',notice))
   if(result.method==='manual'){
    consent.hidden=true
    if(result.available)area.append(node('p','请从官方发布页安装'))
   }else if(result.available&&!installing){
    if(!result.idle)area.append(node('p','关闭办公室托管的会话后才能安装。'))
    const install=button('更新至 '+result.tag,()=>apply(result,false))
    install.disabled=!result.idle
    area.append(install)
   }
  }
  renderUpdate=draw
  async function check(refresh){
   area.textContent='正在检查 GitHub 正式发布版…'
   try{draw(await inspect(refresh))}catch(e){area.textContent=e.message}
  }
  update.onchange=()=>{
   localStorage.officeUpdates=update.checked?'on':'off'
   if(!update.checked){localStorage.officeAutoInstall='off';auto.checked=false}
   else{nextCheck=0;poll();run(()=>check(false))}
  }
  auto.onchange=()=>{
   if(auto.checked&&!confirm('自动安装 GitHub 正式版？会先保存存档，所有托管会话关闭后才安装。')){auto.checked=false;return}
   localStorage.officeAutoInstall=auto.checked?'on':'off'
   if(auto.checked){
    localStorage.officeUpdates='on';update.checked=true;failed='';nextCheck=0
    poll();run(()=>check(false))
   }
  }
  const preferences=group(label,consent)
  body.replaceChildren(node('h3','版本更新'),group(button('检查更新',()=>check(true))),area,preferences,
   node('p','开启后每 6 小时检查一次。安装前会存档，Git 工作区有改动时不会覆盖。'),
   node('h3','运行方式'),group(button(scene?'切换至纯管理':'进入 3D 办公室',()=>route(scene?'manage':'office'))),
   node('p','纯管理模式不加载 3D。下次从同一浏览器打开时记住选择。'))
  if(windows)body.append(group(node('strong',tray?'系统托盘已启用':'系统托盘未启动'),tray?button('隐藏到托盘',()=>route('hide')):button('启用托盘',async()=>{await api('tray');await settings()})))
  if(force||update.checked)await check(force)
 }
 function remote(){
  body.textContent='正在读取网络…'
  let state=''
  cycle(async valid=>{
   const {mobile:m}=await api('status')
   if(!valid()||state===JSON.stringify(m))return
   state=JSON.stringify(m)
   if(!m.url){
    const ip=node('select')
    for(const value of m.addresses)ip.add(new Option(value,value))
    body.replaceChildren(node('h3','在手机上管理'),node('p','仅在可信的局域网使用。配对后可查看会话进度、追加任务、中断和审批。一次限一台设备，两小时后自动断开。'))
    if(m.addresses.length)body.append(group(ip,button('开启配对',async()=>{await api('mobile-on',{ip:ip.value});if(valid())show(2)})))
    else body.append(node('p','没有找到可用的局域网 IPv4 地址。'))
    return
   }
   body.replaceChildren(group(node('strong',m.paired?'手机已连接':'手机扫码打开'),button('关闭并撤销',async()=>{await api('mobile-off');if(valid())show(2)})),
    node('p','有效至 '+new Date(m.until).toLocaleTimeString(currentLanguage())))
   if(m.paired)return
   const qr=(await import('/qr.js')).default(0,'M');qr.addData(m.url);qr.make()
   if(!valid())return
   const image=node('canvas'),n=qr.getModuleCount()
   image.width=image.height=(n+8)*6
   const g=image.getContext('2d')
   g.fillStyle='#fff';g.fillRect(0,0,image.width,image.height)
   g.fillStyle='#101916'
   for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))g.fillRect((x+4)*6,(y+4)*6,6,6)
   const aside=node('div');aside.append(node('p',m.url),node('small','一次性配对码'),node('h2',m.pin))
   body.append(group(image,aside),node('p','本机使用临时自签名证书。请先核对手机浏览器显示的 SHA-256 指纹，无法核对或不一致时请勿配对。'),node('code',m.fingerprint))
  },3500)
 }
}
