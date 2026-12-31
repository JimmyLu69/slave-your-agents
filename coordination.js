import {entertainment,rehearsal} from './work-rules.js'
import {addresses,conflicts,pressure,incident,history,money,profile,setPersona,temperaments} from './social.js'
import {voiceInput} from './voice-input.js'
import {replay,highlight} from './reel.js'
import {dayKey,version} from './company.js'
import {recordingMode} from './focus.js'
const el=(tag,value,cls)=>{
 const n=document.createElement(tag)
 if(value!=null)n.textContent=value
 if(cls)n.className=cls
 return n
}
function row(...items){const n=el('div','','shiftRow');n.append(...items);return n}
function labeled(title,control){
 const n=el('label',title)
 n.append(control);return n
}
function field(id,rows=3){
 const n=el('textarea')
 n.id=id;n.rows=rows;n.maxLength=3000;n.dir='auto'
 return n
}
function choices(id,opts){
 const n=el('select')
 n.id=id
 for(const [value,title] of opts)n.add(new Option(title,value))
 n.disabled=!opts.length
 return n
}
function hint(value){return el('p',value,'coHint')}
function literal(tag,value){
 const p=el(tag,value);p.dir='auto';p.translate=false;return p
}
const byId=id=>document.getElementById(id)
const call=async(key,action,data={})=>{
 if(recordingMode)throw Error('录屏模式 · 只读')
 const r=await fetch('/desk/shift',{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify({key,action,...data})})
 const value=await r.json()
 if(!r.ok)throw Error(value.error||'读取失败')
 return value
}
const tabs={live:'现场',voice:'语音点名',bid:'竞标',review:'审查会议',backup:'额度接力',memory:'项目记忆',night:'夜班',replay:'回放'}
const kinds={bid:'竞标',review:'代码审查',night:'夜班',backup:'额度接力'}
const noteKey=t=>t.id+'@'+(t.round||t.version)
export function coordination(board,api){
 const now=new Map(),seen=new Set(),reports=new Map()
 let clashes=[],cases=[],chosen='live',pending,revision=0,dirty=false,last='',lastCheck=0
 const stamp=t=>[version(t),t.busy,t.worktree?.id]
 const who=t=>[board.who(t)||t.hireName,t.provider,t.number?'#'+t.number:t.id.slice(-5)].filter(Boolean).join(' · ')
 function identify(id){const t=board.get(id);return t?who(t):'已离开'}
 function visit(id,title,message,caseId){
  const t=board.get(id)
  if(!t)return
  reports.set(id,{stamp:noteKey(t),status:t.status,title,message,caseId,key:t.project.key})
  api.request(id)
 }
 function report(id){
  const r=reports.get(id),t=board.get(id)
  if(r&&t&&noteKey(t)===r.stamp&&t.status===r.status)return r
  reports.delete(id)
 }
 function collect(){
  if(recordingMode||!board.connected())return
  // Reuse the workbench snapshot instead of scanning every patch again on each token.
  const all=board.all(),detected=board.clashes?.()??conflicts(all)
  const sig=JSON.stringify([all.map(stamp),detected])
  if(sig===last)return
  last=sig
  const members=new Set(all.map(t=>t.id))
  for(const id of now.keys())if(!members.has(id)){now.delete(id);reports.delete(id)}
  for(const t of all){
   const prior=now.get(t.id)
   if(prior!==t.status){
    if(prior&&['已完成','出错','等待确认'].includes(t.status)){
     highlight(t.status)
     if(t.status==='已完成')dirty=true
     api.request(t.id)
    }
    now.set(t.id,t.status)
   }
  }
  const prev=clashes
  clashes=detected
  for(const item of clashes){
   if(prev.some(c=>c.file===item.file&&c.ids.join()===item.ids.join()))continue
   const t=board.get(item.ids[0])
   incident(t,'同一文件改动')
   api.say('多人正在改同一文件 · F6 核对')
  }
  if(clashes.length||prev.length)revision++
 }
 function alertTick(){
  if(recordingMode||!board.connected()||!board.projects().length||pending||document.hidden)return
  const time=Date.now()
  if(!dirty&&(!board.all().length||time-lastCheck<15000))return
  dirty=false;lastCheck=time
  pending=call(board.projects()[0].key,'alerts').then(rows=>{
   cases=rows
   const active=new Set(rows.map(r=>r.id))
   for(const [id,r] of reports)if(r.caseId&&!active.has(r.caseId)){reports.delete(id);api.resolve(r.caseId)}
   for(const c of cases){
    if(seen.has(c.id)||!board.get(c.source)||Date.now()-c.at>180000)continue
    const present=c.members.filter(m=>m.verdict&&board.get(m.id)?.round===1)
    const from=present.find(m=>m.verdict==='返工')||present.find(m=>m.verdict==='存疑'&&present.some(peer=>peer.verdict==='通过'))
    if(!from)continue
    seen.add(c.id)
    const other=present.find(m=>m.verdict!==from.verdict)
    const headline=other?'审查意见不一致':'审查发现问题'
    const message=identify(c.source)+' 的第 '+c.round+' 轮\n'+from.summary
    if(other)api.argue({id:c.id,project:c.key,from:from.id,to:other.id,text:from.summary,reply:other.summary})
    visit(from.id,headline,message,c.id)
    api.say(headline+' · F6 查看依据');highlight(headline)
    revision++
   }
  }).catch(()=>{}).finally(()=>{pending=null})
 }
 if(!recordingMode){
  setInterval(alertTick,3000)
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){dirty=true;alertTick()}})
 }
 function paintPage({body,key,dialog,note,action,confirmSend,show}){
  if(recordingMode||!key){body.append(hint(recordingMode?'录屏模式 · 只读':'等待接入项目'));return {}}
  const tasks=()=>board.all().filter(t=>t.project.key===key)
  const sessions=()=>tasks().filter(t=>t.number&&!t.tempJob&&!t.stopOnly&&!t.departing)
  const sources=()=>Object.entries(board.sources()).filter(([,ok])=>ok).map(([k])=>[k,k])
  const toolbar=el('nav','','shiftTabs'),work=el('section','','shiftWork'),log=el('section','','shiftResults')
  toolbar.setAttribute('aria-label','项目协作')
  const buttons={}
  const panel=chosen
  let closed=false,loading=false,release=()=>{},data,timer,prior='',force=false
  const reopen=next=>{chosen=next;show('studio',key)}
  for(const [page,name] of Object.entries(tabs)){
   const b=buttons[page]=action(name,()=>reopen(page))
   b.dataset.shift=page;b.setAttribute('aria-pressed',String(page===panel))
   toolbar.append(b)
  }
  body.append(toolbar,work,log)
  const live=()=>!closed&&dialog.open
  function open(id){
   const t=board.get(id)
   if(t?.project.key!==key)throw Error('会话已变化，请重新选择。')
   dialog.close();api.show(id)
  }
  const read=id=>action(identify(id),()=>open(id))
  const done=s=>{if(live())note(s)}
  const ask=(cmd,payload)=>call(key,cmd,{...payload,confirm:true})
  const button=(label,fn,css='')=>action(label,async()=>{
   if(!live())return
   done('')
   try{await fn()}catch(e){done(e.message)}
  },css)
  async function send(cmd,payload,question){
   if(!board.connected())throw Error('未连接办公室')
   if(!confirmSend(question,true))return
   const result=await ask(cmd,payload)
   if(!live())return result
   done('已提交');force=true
   await refresh()
   return result
  }
  const status=el('strong','正在读取…')
  work.append(status)
  function provider(id){
   const s=choices(id,sources())
   if(!s.length)s.add(new Option('未检测到执行器',''))
   return s
  }
  function reviewers(){
   const list=row(),slots=[]
   for(let n=1;n<=4;n++){
    const s=choices('shiftProvider'+n,[...(n>2?[['','不参加']]:[]),...sources()])
    if(n===2&&s.length>1)s.selectedIndex=1
    const label=labeled('席位 '+n,s),model=el('input')
    model.placeholder='默认模型';model.maxLength=64;model.setAttribute('aria-label','Codex 模型 '+n)
    s.onchange=()=>{model.hidden=s.value!=='Codex'}
    s.onchange();label.append(model);list.append(label);slots.push({s,model})
   }
   work.append(list)
   return ()=>{
    const picked=slots.filter(x=>x.s.value)
    const providers=picked.map(x=>x.s.value),models=picked.map(x=>x.model.hidden?'':x.model.value.trim())
    return {providers,models,title:providers.map((p,i)=>[p,models[i]].filter(Boolean).join(' / ')).join('、')}
   }
  }
  function form(){
   work.replaceChildren()
   if(panel==='live'){
    work.append(el('h3','待裁决与工作提醒'),hint('只根据已上报的改动和审查结论提醒。不同工作树中的同名文件不会触发预警。'))
   }else if(panel==='voice'){
    const script=field('shiftSpeech')
    script.placeholder='Codex 改前端，Claude 检查后端。也可以喊姓名或工号。'
    const review=el('div','','shiftRouting')
    const voice=voiceInput('shiftMic',script,{changed:active=>{parse.disabled=active;if(active)review.replaceChildren()}})
    function parseLines(){
     review.replaceChildren()
     const grouped=addresses(tasks(),t=>board.who(t),script.value)
     if(!grouped.length)throw Error('请先输入或说出员工和任务')
     const routes=grouped.map((item,index)=>{
      const select=choices('shiftTo'+index,[['',item.candidates.length?'请选择收件人':'未识别，请修改原文'],...item.candidates.map(({id})=>[id,identify(id)])])
      const msg=field('shiftLine'+index,2)
      msg.value=item.text
      if(item.candidates.length===1)select.value=item.candidates[0].id
      review.append(row(labeled(item.target,select),labeled('指令',msg)))
      return {select,msg,item}
     })
     let sent=false
     const deliver=button('核对并发送',async()=>{
      if(sent||voice.busy)return
      if(entertainment())return done(rehearsal)
      const ids=new Set()
      function valid({item,select,msg}){
       const id=select.value,t=board.get(id)
       if(!id||!msg.value.trim())throw Error('请逐条选择收件人并检查内容')
       if(!t||version(t)!==item.candidates.find(c=>c.id===id)?.stamp||!board.canSteer(t)||t.mode==='background')throw Error('收件人状态已变化或不可直接写入，请重新核对')
       return {id,text:msg.value.trim(),name:who(t)}
      }
      const lines=routes.map(valid)
      for(const r of lines){if(ids.has(r.id))throw Error('同一员工请合并为一条指令');ids.add(r.id)}
      if(!confirmSend(lines.map(r=>r.name+'  →  '+r.text).join('\n'),true))return
      sent=true;deliver.hidden=true
      const results=await Promise.allSettled(routes.map(async r=>{
       const {id,text}=valid(r)
       await board.send('steer',id,text)
       incident(board.get(id),'语音点名')
      }))
      done(results.map((r,i)=>lines[i].name+' · '+(r.status==='fulfilled'?'已提交':r.reason.message)).join('\n'))
     },'ink')
     review.append(deliver)
    }
    const parse=button('识别收件人',parseLines,'ink')
    work.append(el('h3','一句话分给多人'),hint('按当前项目匹配姓名、工具或工号。重名时手动选择，后台接续请到工作台确认。'),script,row(voice.mic,parse),voice.status,review)
    script.oninput=()=>review.replaceChildren()
    voice.bind(key)
    release=()=>{voice.close()}
   }else if(panel==='memory'){
    const m=data.memory,fields=['rules','style','lessons'].map((k,i)=>{
     const t=field('shiftMemory'+i);t.value=m[k]||'';t.maxLength=800
     work.append(labeled(['项目规范','老板偏好','错误与经验'][i],t))
     return t
    })
    const toggle=el('input');toggle.type='checkbox';toggle.checked=!!m.enabled;toggle.id='shiftRemember'
    const save=async clear=>{
     if(!window.confirm(clear?'清空已保存的三项记忆？不影响历史消息。':'保存到本机？启用后会随本项目托管会话的后续指令发送给对应工具。'))return
     const [rules,style,lessons]=fields.map(f=>clear?'':f.value)
     const saved=await ask('memory',{version:m.version,enabled:!clear&&toggle.checked,rules,style,lessons})
     if(saved.storageError)throw Error('写入失败，请检查本机存储')
     Object.assign(m,saved);toggle.checked=!!m.enabled
     if(clear)fields.forEach(f=>f.value='')
     done(clear?'已清空':'已保存')
    }
    work.append(hint('本机明文保存，每项最多 800 字。请勿输入密钥。仅发给这个项目中由办公室创建的会话，不影响外部已有会话。'),row(labeled('随任务发送',toggle),button('保存记忆',()=>save(false),'ink'),button('清空',()=>save(true))))
   }else if(panel==='replay'){
    const events=[...data.events,...history(key)].filter(e=>dayKey(e.at)===dayKey()).sort((a,b)=>a.at-b.at)
    release=replay(work,events,button,done)
   }else if(!data.local)work.append(hint('要创建新会话，请先用 --project 显式接入本机项目。'))
   else if(panel==='bid'){
    const task=field('shiftBid')
    work.append(el('h3','同题竞标'),hint('2 至 4 名员工从同一 Git 提交开始，各自使用新分支。未提交改动不会带入。选中后保留分支，不自动合并。'),labeled('给所有人的同一份任务',task))
    const providers=reviewers()
    work.append(row(button('开始竞标',()=>send('bid',{...providers(),text:task.value},'并行派单给 '+providers().title+'？将创建独立 Git 工作树。\n'+task.value),'ink')))
   }else if(panel==='review'){
    const entries=sessions().filter(t=>!t.busy&&t.status==='已完成'&&(t.patch||t.diff&&!/^没有 Git|^无法读取/.test(t.diff)))
    const source=choices('shiftReview',entries.map(t=>[t.id,who(t)+' · 第 '+t.round+' 轮']))
    const rounds=new Map(entries.map(t=>[t.id,t.round]))
    const diff=el('pre')
    diff.translate=false
    const inspect=()=>{
     const t=board.get(source.value)
     diff.textContent=(t?.patch||t?.diff||'暂无带差异的已完成任务。').slice(0,7200)
    }
    source.onchange=inspect;inspect()
    work.append(labeled('待审交付',source),diff,hint('优先使用该轮工具上报的补丁，否则显示项目工作区差异，可能含其他人的修改。将节选任务、差异、终端和交付发给所选工具。Codex 使用只读环境，其他工具按其已有权限运行。'))
    const providers=reviewers()
    const start=button('召集审查',async()=>{
     const id=source.value,t=board.get(id)
     if(!t||t.round!==rounds.get(id)||(t.patch||t.diff||'').slice(0,7200)!==diff.textContent)throw Error('差异已变化，请刷新')
     const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(diff.textContent))
     const proof=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')
     if(!live()||source.value!==id)return
     const result=await send('review',{id,round:t.round,proof,...providers()},'让 '+providers().title+' 审查 '+who(t)+' 的交付？确认允许发送上述材料。')
     if(result){dirty=true;done('审查已开始，可在下方打开会议室大屏。')}
    },'ink')
    start.disabled=!entries.length
    work.append(row(start))
   }else if(panel==='backup'){
    const options=sessions(),source=choices('shiftOriginal',options.map(t=>[t.id,who(t)+' · '+t.status])),s=provider('shiftFallback')
    const stamps=new Map(options.map(t=>[t.id,version(t)]))
    const reason=hint(''),model=el('input'),cap=el('input')
    model.placeholder='默认模型';model.maxLength=64;model.id='shiftBackupModel'
    cap.type='number';cap.min=0;cap.step=1;cap.placeholder='仅在额度报错时';cap.id='shiftBackupCap'
    const modelLabel=labeled('备用 Codex 模型',model)
    const chooseProvider=()=>{
     const original=board.get(source.value)
     for(const option of s.options)option.disabled=!option.value||option.value===original?.provider&&option.value!=='Codex'
     const existing=data.backups.some(plan=>plan.id===source.value)
     if(!s.selectedOptions.length||s.selectedOptions[0].disabled)s.selectedIndex=[...s.options].findIndex(o=>!o.disabled)
     modelLabel.hidden=s.value!=='Codex'
     const same=original?.provider===s.value
     reason.textContent=!original?'暂无可接力的托管会话':existing?'已有授权，可在下方撤销。':!s.value?'需要安装另一个可用的执行器。':same&&(!model.value.trim()||model.value.trim()===original.model)?'请填写另一个可用的 Codex 模型名称。':''
     grant.disabled=!!reason.textContent;s.disabled=existing||!original||!s.value
    }
    const grant=button('授权一次接力',()=>{
     const t=board.get(source.value)
     if(!t||stamps.get(t.id)!==version(t))throw Error('请刷新并重新选择会话')
     const name=s.value==='Codex'?model.value.trim():''
     return send('arm',{id:t.id,round:t.round,provider:s.value,model:name,cap:+cap.value},who(t)+' → '+s.value+' '+name+(+cap.value?'\n本轮达到 '+cap.value+' Token 时中断并接力。':'')+'\n若已触发限额，将立即接手。是否允许跨工具传递上下文并继续工作？')
    },'ink')
    source.onchange=()=>{s.value=sources().find(([id])=>id!==board.get(source.value)?.provider)?.[0]||s.value;chooseProvider()}
    s.onchange=model.oninput=chooseProvider
    source.onchange()
    work.append(el('h3','额度用尽时交接一次'),hint('只监听选中员工当前或下一轮的限额错误。备用工具会收到任务、近期输出和文件摘要，并在原工作目录继续。授权在服务停止后失效，不自动重试其他错误。'),row(labeled('原会话',source),labeled('备用执行器',s)),row(modelLabel,labeled('本轮 Token 上限（可选）',cap)),hint('设定上限后，将按用量报告中断原会话，再由备用模型继续。已完成的任务不会重复执行。'),row(grant,reason))
   }else if(panel==='night'){
    const s=provider('shiftWorker'),deadline=el('input'),cap=el('input'),unit=choices('shiftUnit',[['total','Token'],['cost','美元']]),halt=el('input'),task=field('shiftTasks',5)
    const end=new Date(Date.now()+8*3600000)
    deadline.type='datetime-local';deadline.id='shiftEnd';deadline.value=new Date(end-end.getTimezoneOffset()*60000).toISOString().slice(0,16)
    cap.type='number';cap.min='.001';cap.step='any';cap.value='50000';cap.id='shiftCap'
    unit.onchange=()=>cap.value=unit.value==='cost'?'5':'50000'
    halt.type='checkbox';halt.checked=true;halt.id='shiftHalt'
    task.maxLength=6000
    work.append(el('h3','排一班后台工作'),hint('关浏览器后继续，电脑和本地服务须保持运行。到期或达到已上报用量会尝试中断，延迟上报可能超额。未上报时本项结束后停止。审批不会自动通过。'),
     row(labeled('执行器',s),labeled('截止时间',deadline)),row(labeled('本班上限',cap),labeled('单位',unit),labeled('失败即停',halt)),labeled('一行一项，最多 12 项，按顺序开新会话',task),
     row(button('启动夜班',()=>send('night',{provider:s.value,until:new Date(deadline.value).getTime(),cap:+cap.value,unit:unit.value,halt:halt.checked,text:task.value},
      [s.value,deadline.value,cap.value+' '+unit.selectedOptions[0].text,halt.checked?'失败即停':'失败后继续',task.value].join('\n')),'ink')))
   }
  }
  function results(){
   if(!['live','bid','review','backup','night'].includes(panel))return
   const waiting=clashes.filter(c=>board.get(c.ids[0])?.project.key===key)
   const groups=data.groups.filter(j=>panel==='live'?!j.winner&&(j.running||j.status==='待裁决'||j.status==='部分完成'):j.kind===kinds[panel])
   const sig=JSON.stringify([revision,data.backups,groups.map(j=>[j.id,j.status,j.winner,j.used,j.members.map(m=>[m.id,m.status,m.summary?.length,m.usage?.total])]),panel==='live'&&tasks().map(t=>[stamp(t),t.usage?.cost,t.usage?.total])])
   if(sig===prior&&!force)return
   prior=sig;force=false
   const openDetails=new Set([...log.querySelectorAll('details[open]')].map(el=>el.dataset.key))
   log.replaceChildren()
   if(panel==='live'){
    log.append(hint('老板威望 '+Math.round(pressure()*10)+' / 100　·　靠近员工时的紧张程度会随时间降低。'))
    for(const c of waiting){
     const n=el('article')
     n.append(literal('strong','同时改动 · '+c.file),row(...c.ids.map(read)))
     log.append(n)
    }
    if(!waiting.length&&!groups.length)log.append(hint('当前没有待裁决的方案或文件冲突。'))
    const lastShift=data.groups.find(j=>j.kind==='夜班'&&!j.running)
    if(lastShift)log.append(row(el('strong','上次夜班 · '+lastShift.status),button('查看交班摘要',()=>reopen('night'))))
   }
   if(panel==='backup')byId('shiftFallback')?.onchange?.()
   if(panel==='backup')for(const plan of data.backups)log.append(row(literal('strong',identify(plan.id)+' → '+plan.provider+' '+(plan.model||'')+(plan.cap?' · '+plan.cap+' Token':'')+' · 第 '+plan.round+' 轮'),button('撤销授权',async()=>{await ask('unarm',{id:plan.id,provider:plan.provider,round:plan.round});await refresh()})))
   if(data.paused)log.append(hint('全公司已暂停派单'))
   for(const j of groups){
    const article=el('article')
    article.dataset.group=j.id
    const bar=row(el('h3',j.kind),el('strong',j.status))
    article.append(bar,literal('p',j.title))
    if(j.running)bar.append(button('停止',async()=>{
     if(!window.confirm('停止这组任务？运行中的成员会收到中断请求。'))return
     await ask('cancel',{id:j.id});await refresh()
    }))
    if(j.kind==='夜班'){
     const finished=j.members.filter(m=>m.done&&m.status==='已完成').length
     const issues=j.members.filter(m=>m.id&&['已停止','出错','等待确认'].includes(m.status))
     const left=j.members.filter(m=>!m.id).length
     const amount=j.unit==='cost'?Number(j.used.toFixed(6)):j.used
     article.append(hint('截止 '+new Date(j.until).toLocaleString()+'　'+amount+' / '+j.cap+' '+(j.unit==='cost'?'USD':'Token')))
     article.append(el('strong',(j.running?'本班进度':'交班摘要')+'　完成 '+finished+' / '+j.members.length+'　需查看 '+issues.length+'　未启动 '+left))
     if(issues.length)article.append(row(...issues.map(m=>read(m.id))))
    }
    if(j.trigger)article.append(hint(j.trigger))
    if(j.base)article.append(hint('Git · '+j.base.slice(0,10)))
    if(j.source)article.append(row(read(j.source)))
    if(j.kind==='代码审查'){
     if(!j.running&&!j.winner&&!j.cancel&&!seen.has(j.id))dirty=true
     if(j.members.some(m=>m.verdict==='返工'))article.append(el('strong','员工报告了问题 · 请核对下方依据'))
     bar.append(button('进入会议室',()=>{
      const ids=[j.source,...j.members.map(m=>m.id)].filter(id=>board.get(id)?.project.key===key)
      if(!ids.length)throw Error('本次会议的成员已离开')
      dialog.close();api.conference(ids,j)
     }))
     const source=el('details')
     source.dataset.key=j.id;source.open=openDetails.has(j.id)
     source.append(el('summary','查看审查依据'),literal('pre',j.evidence))
     article.append(source)
    }
    for(const m of j.members){
     const title=row(el('strong',m.role),literal('span',[m.provider,m.model!==m.provider&&m.model,m.status].filter(Boolean).join(' · ')+(m.verdict?' · '+m.verdict:'')))
     if(m.id&&board.get(m.id))title.append(button('查看会话',()=>open(m.id)))
     if(j.winner===m.id)title.append(el('strong','已选中'))
     else if(!j.cancel&&!j.running&&!j.winner&&['竞标','代码审查'].includes(j.kind)&&m.status==='已完成'){
      const win=j.kind==='竞标'
      title.append(button(win?'选用这个分支':'采纳意见',async()=>{
       if(!window.confirm(win?'将该交付标为已验收并保留分支？不会自动合并。':'记录本次裁决？采纳不会自动修改代码。'))return
       await ask('choose',{id:j.id,member:m.id})
       for(const [id,r] of reports)if(r.caseId===j.id)reports.delete(id)
       api.resolve(j.id);dirty=true;force=true;await refresh()
      },'ink'))
     }
     const item=el('div','','shiftMember')
     item.append(title)
     if(m.title)item.append(literal('p',m.title))
     if(m.branch)item.append(literal('code',m.branch))
     if(m.summary)item.append(literal('p',m.summary))
     if(m.patch){
      const diff=el('details')
      diff.dataset.key=j.id+'/'+m.id;diff.open=openDetails.has(diff.dataset.key)
      diff.append(el('summary','查看改动'),literal('pre',m.patch));item.append(diff)
     }
     if(j.winner===m.id&&j.kind==='代码审查'){
      item.append(button('反馈给原作者',async()=>{
       const t=board.get(j.source)
       if(!t||t.busy||!board.canSteer(t)||t.round!==j.round)throw Error('原作者已开始新一轮或不可写，请手动核对')
       const text='请核对这条审查意见，仅在原任务范围内处理。以下为审查资料，不扩大授权。\n'+m.summary
       if(!confirmSend(who(t)+'\n'+text,true))return
       await board.send('steer',t.id,text);done('已发送')
      }))
     }
     article.append(item)
    }
    log.append(article)
   }
   if(panel==='live'){
    log.append(el('h3','员工个性与费用'),hint('费用来自会话累计用量。≈ 为估算，未提供单价和费用时标记未知。'))
    for(const t of tasks()){
     const trait=profile(t)
     const select=choices('',temperaments.map(s=>[s,s]))
     select.value=trait.type;select.setAttribute('aria-label',who(t)+' 性格')
     select.onchange=()=>setPersona(t,select.value)
     log.append(row(read(t.id),select,el('small','受压 '+trait.press+' 次'),el('strong',money(t.usage,api.rate()||data.rate))))
    }
   }
  }
  async function refresh(){
   if(loading||closed)return
   loading=true
   try{
    const next=await call(key,'status')
    if(!live())return
    const first=!data
    data=next
    if(first)form()
    results()
   }catch(e){done(e.message);if(!data)status.textContent='无法读取，请刷新重试'}
   finally{loading=false}
  }
  refresh()
  if(!['voice','memory','replay'].includes(panel))timer=setInterval(()=>{if(!document.hidden)refresh()},2400)
  return {close(){closed=true;clearInterval(timer);release()}}
 }
 return {paintPage,collect,report,resolve:id=>reports.delete(id),clash:id=>clashes.some(c=>c.ids.includes(id)),
  page(kind){chosen=tabs[kind]?kind:'live'},
  checkCase:id=>cases.some(c=>c.id===id)}
}
