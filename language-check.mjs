import {chromium} from 'playwright-core'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtemp,mkdir,rm} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {languages} from './language.js'
const translations={'zh-CN':{}}
for(const code of Object.keys(languages).slice(1)){
 const pack=JSON.parse(await readFile('locales/'+code+'.json','utf8'))
 assert(Object.values(pack).every(s=>typeof s==='string'&&s.trim()))
 if(translations.en)assert.deepEqual(Object.keys(pack),Object.keys(translations.en),code)
 translations[code]=pack
}
const root=await mkdtemp(join(tmpdir(),'sya-languages-'))
const dirs=['Harbor','Maple'].map(s=>join(root,s))
for(const path of dirs)await mkdir(path)
const listener=createServer().listen(0,'127.0.0.1')
await once(listener,'listening')
const port=listener.address().port
listener.close()
const server=spawn(process.execPath,['fixture.mjs',...dirs.map(d=>'--project='+d)],{windowsHide:true,env:{...process.env,SYA_PORT:port,SYA_ACTIVITY:'off',SYA_PREVIEWS:'off'},stdio:['ignore','pipe','inherit']})
let browser,p
const out=process.env.SYA_SHOTS
const snap=async name=>{if(out)await p.screenshot({path:join(out,name+'.jpg'),quality:95})}
try{
 await once(server.stdout,'data')

 browser=await chromium.launch({channel:process.env.SYA_BROWSER||'msedge'})
 p=await browser.newPage({viewport:{width:1440,height:900}})
 p.setDefaultTimeout(12500)
 const errors=[]
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack?.slice(0,500))})
 await p.addInitScript(()=>{if(self===top)localStorage.officeQuality='1'})
 await p.route('**/room.js',async r=>{
  const res=await r.fetch()
  await r.fulfill({response:res,body:(await res.text()).replace('taskBoard=taskPanel(data=>{','window.qa={get board(){return taskBoard},get company(){return company}};taskBoard=taskPanel(data=>{')})
 })
 await p.goto('http://127.0.0.1:'+port)

 const switchTo=async (scope,id)=>{
  const pick=p.locator(scope+' select[data-language]')
  await pick.selectOption(id)
  await p.waitForFunction(id=>document.documentElement.lang===id&&localStorage.officeLanguage===id,id)
  assert.equal(await p.locator('html').getAttribute('dir'),['ar','he'].includes(id)?'rtl':'ltr')
  assert(await p.evaluate(id=>[...document.querySelectorAll('select[data-language]')].every(el=>el.value===id),id))
 }
 async function check(selector,label){
  const data=await p.locator(selector).first().evaluate(el=>{
   const visible=e=>e.getClientRects().length&&e.checkVisibility()
   const items=[el,...el.querySelectorAll('*')].filter(e=>visible(e)&&!e.closest('[translate=no],pre,kbd,code,svg,option,.taskAbstract,#taskTitle,.bubble,#path,#people [data-id] b,#people [data-id] span'))
   const left=items.flatMap(e=>[...e.childNodes].filter(n=>n.nodeType===3&&/[\u3400-\u9fff]/u.test(n.data)).map(n=>n.data.trim()))
   const clipped=items.filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+4&&e.matches('button,summary,h1,h2,strong')).map(e=>e.innerText.slice(0,50))
   return {left,clipped}
  })
  if(data.clipped.length||data.left.length)console.log(label,JSON.stringify(data).slice(0,620))
  assert.deepEqual(data.clipped,[],label)
  return data
 }
 await p.waitForSelector('#welcome[open]')
 if(out)await p.waitForFunction(()=>window.qa?.board.connected(),null,{timeout:85000})
 const typeSelector='select[data-typeface]'
 for(const id of ['system','editorial','modern']){
  await p.selectOption('#welcome '+typeSelector,id)
  assert(await p.evaluate(async id=>{
   document.body.offsetWidth
   await document.fonts.ready
   const {canvasSans}=await import('/language.js')
   const has=family=>[...document.fonts].some(f=>f.family.replaceAll('"','')===family&&f.status==='loaded')
   return localStorage.officeTypeface===id&&[...document.querySelectorAll('select[data-typeface]')].every(c=>c.value===id)
    &&(id==='system'?!canvasSans().includes('Office Latin'):canvasSans().includes('Office Latin')&&has('Office Hans')&&has('Office Latin'))
    &&(id!=='editorial'||(has('Office Song')&&has('Office Display')))
  },id),'font selection '+id)
 }
 const sequence=[...Object.keys(languages).slice(1),'zh-CN','en']
 for(const lang of sequence){
  await switchTo('#welcome',lang)
  assert.equal(await p.innerText('#welcomeTitle'),translations[lang]['欢迎来到办公室']||'欢迎来到办公室')
  if(lang==='en')await check('#welcome','welcome')
  await p.evaluate(()=>document.fonts.ready)
  await snap('welcome-'+lang)
 }
 await p.waitForFunction(()=>window.qa?.company&&qa.board.connected()&&qa.board.projects().length===2,null,{timeout:85000})
 await p.evaluate(async()=>{const [a]=qa.board.projects();await qa.board.hire(a.key,'Codex','项目组','','工作台 · 楼层导航 · 关闭会话')})
 await switchTo('#welcome','zh-CN')
 await p.setViewportSize({width:390,height:844})
 await snap('compact')
 await p.setViewportSize({width:1440,height:900})
 await p.click('#enterOffice')
 await p.waitForTimeout(250)
 await snap('office')
 await p.click('#map')
 await p.waitForTimeout(250)
 await snap('directory')
 await p.click('#hideMap')
 await p.click('#officeMore summary')
 await p.click('[aria-controls=systemTools]')
 await p.click('[aria-controls=accessSettings]')
 await p.click('#connectionHelp')
 await switchTo('#welcome','en')
 await p.click('#goBoard')
 await p.waitForSelector('aside .taskAbstract')
 await check('aside','board')
 await snap('board')
 await p.click('#deskMore summary')
 await switchTo('#deskMore','ar')
 await p.click('#deskMore summary')
 await snap('board-ar')
 assert(await p.locator('aside .taskAbstract').first().textContent().then(v=>v.includes('工作台')))
 await p.click('#close')
 await p.click('#officeMore summary')
 await p.click('[aria-controls=displaySettings]')
 await switchTo('#officeMore','de')
 await check('#guide','guide')
 await check('header','HUD')
 await snap('menu-de')
 await p.click('#officeMore summary')
 await p.click('#map')
 await p.waitForSelector('#tour:not([hidden])')
 await snap('floor-de')
 await check('#tour','floor')
 await p.click('#hideMap')
 await p.keyboard.press('F8')
 await p.waitForSelector('#coBroadcast')
 await check('#company','radio')
 await p.click('#coRadioAll')
 const draft='工作台 · 楼层导航 · 关闭会话'
 await p.fill('#coBroadcast',draft)
 await snap('radio-de')
 let dialog=''
 p.once('dialog',d=>{dialog=d.message();d.dismiss()})
 await p.click('#coSendRadio')
 assert(dialog.includes(draft)&&dialog.includes(translations.de['会向真实会话发送指令，可能修改项目或消耗额度。']),dialog)
 assert.equal(await p.inputValue('#coBroadcast'),draft)
 await p.click('#coExit')
 await p.goto('http://127.0.0.1:'+port+'/manage')
 await p.waitForSelector('#people button')
 assert.equal(await p.locator('html').getAttribute('lang'),'de')
 await p.setViewportSize({width:390,height:844})
 for(const lang of sequence){
  await p.click('#manageMore')
  await switchTo('header',lang)
  await p.click('#manageMore')
  const width=await p.evaluate(()=>document.documentElement.scrollWidth)
  assert(width<=390,lang+' width '+width)
  if(lang==='en')await check('#workspace','manage')
  if(['ar','pl','en','he'].includes(lang))await snap('mobile-'+lang)
 }
 await p.setViewportSize({width:1380,height:850})
 await switchTo('header','he')
 await p.selectOption(typeSelector,'editorial')
 await p.reload()
 await p.waitForSelector(typeSelector)
 assert.equal(await p.inputValue(typeSelector),'editorial')
 await p.selectOption(typeSelector,'modern')
 await p.waitForSelector('#people button')
 assert.equal(await p.locator('html').getAttribute('lang'),'he')
 await snap('manage-he')
 await switchTo('header','en')
 await snap('manage-en')
 await p.click('#openProjects')
 await p.waitForSelector('#prCenter .prBoard')
 await check('#prCenter','project board')
 await snap('project-en')
 await p.keyboard.press('Escape')
 await p.click('#systemMenu')
 await p.waitForSelector('#sySystem')
 await check('#sySystem','system')
 await p.waitForSelector('#sySystem table')
 await snap('system-en')
 await p.keyboard.press('Escape')
 await p.fill('#more','工作台 · 楼层导航 · 关闭会话')
 await switchTo('header','pl')
 assert.equal(await p.inputValue('#more'),'工作台 · 楼层导航 · 关闭会话')
 await p.route('**/locales/en.json',r=>r.fulfill({status:404}))
 assert.equal(await p.evaluate(async()=> (await import('/language.js')).chooseLanguage('en')),false)
 assert.equal(await p.inputValue('[data-language]'),'pl')
 await p.unroute('**/locales/en.json')
 assert.equal(await p.evaluate(async()=> {
  const {chooseLanguage,currentLanguage}=await import('/language.js')
  await Promise.all([chooseLanguage('ar'),chooseLanguage('en'),chooseLanguage('ja')])
  return currentLanguage()
 }),'ja')
 assert.deepEqual(errors,[])
 console.log('PASS language packs, 13 languages, bidirectional layout, 3D and management UI, session preservation, reload')
} finally{
 await browser?.close();server.kill()
 await rm(root,{recursive:true,force:true,maxRetries:4})
}
