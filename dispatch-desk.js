import {ask as confirm,currentLanguage,tr} from './language.js'

export function dispatchControl({state,api,body,go,button,tell,submit,node,group,line,reassign}){
 const d=state.dispatch
 if(!d)return null
 const {key}=state.project
 const act=(action,data)=>api('dispatch',{key,action,...data})
 const plain=(tag,text)=>{
  const el=node(tag,text)
  el.translate=false
  return el
 }
 function toggle(){
  const b=button(d.paused?'恢复所有项目派单':'暂停所有项目派单',()=>submit(async()=>{
   if(!confirm(d.paused?'恢复所有项目的派单、排队指令和自动接力？':'暂停所有项目的派单、排队指令和自动接力？正在执行的任务与审批不受影响。'))return
   await act(d.paused?'resume':'pause',{stamp:d.stamp})
   await go(12)
  }),d.paused?'primary':'')
  b.id='dispatchToggle'
  return b
 }
 function settings(){
  const b=button('本项目派单设置',()=>go(11))
  if(d.missing)b.append(node('span','待恢复 · '+d.missing))
  b.id='dispatchOpen'
  return b
 }
 function showGlobal(){
  const wrap=node('section','','dispatchDesk')
  body.append(wrap)
  wrap.append(group('prTools',node('h3',d.paused?'全公司已暂停派单':'全公司派单'),button('返回任务看板',()=>go(0))),
   node('p','暂停会阻止所有项目派发新任务、执行排队指令和自动接力。正在执行的任务与审批不受影响。'),line(toggle()))
  if(d.paused){
   const office=d.targets.filter(t=>!t.manual),others=d.targets.filter(t=>t.manual)
   const buttonFor=(items,external)=>{
    const b=button(external?'中断可控外部会话':'中断办公室任务',()=>submit(async()=>{
     const list=items.map(t=>t.project+' · '+t.name).join('\n')
     if(!confirm('中断以下任务并取消追加指令？已写入的文件会保留。\n'+list))return
     const targets=items.map(({id,ref,manual})=>({id,ref,manual}))
     const response=await act('interrupt',{targets,external,stamp:d.stamp})
     await go(12)
     tell(tr('已提交中断请求')+' '+response.sent+' · '+tr('失败')+' '+response.failed)
    }),'danger')
    b.disabled=!items.length
    b.id=external?'dispatchStopExternal':'dispatchStop'
    return b
   }
   wrap.append(line(buttonFor(office,false),...(others.length?[buttonFor(others,true)]:[]),button('刷新',()=>go(12))))
  }
 }
 function show(){
  const wrap=node('section','','dispatchDesk')
  body.append(wrap)
  wrap.append(group('prTools',node('h3','本项目派单设置'),button('返回任务看板',()=>go(0))))
  if(!d.local)return
  function choice(text,detail,id,checked){
   const el=node('input');el.type='checkbox';el.checked=checked;el.id=id
   const block=node('label');block.append(el,group('',node('b',text),node('small',detail)))
   wrap.append(block)
   return el
  }
  const isolated=choice('独立工作树','新会话从 Git 当前提交创建分支，不复制未提交的改动。请自行合并和清理。','dispatchIsolate',d.isolate)
  const save=choice('记录未完成任务','任务指令和队列以明文保存在本机。重启后逐项确认。请勿输入密钥。','dispatchSave',d.save)
  const apply=button('保存派单设置',()=>submit(async()=>{
   if(save.checked&&!d.save&&!confirm('保存当前及后续的未完成指令？不记录审批和截图。'))return
   await act('configure',{isolate:isolated.checked,save:save.checked,revision:d.revision})
   await go(11)
   tell('已保存本项目的派单设置。')
  }))
  apply.id='dispatchApply'
  wrap.append(line(apply))
  if(d.fault)wrap.append(node('p','请检查磁盘和用户目录权限。','prWarn'))
  if(d.rows.length)wrap.append(node('h3','等待恢复'),node('small','请先检查是否已执行。确认后按原顺序在新会话中执行。协作需重新分配。'))
  const kinds={dependency:'任务依赖',lead:'主管协作',chain:'协作接力',recruit:'自动招聘'}
  for(const row of d.rows){
   const card=node('article')
   const item={id:row.id,stamp:row.stamp,confirm:true}
   const title=row.kind==='session'?[row.name,row.provider,row.model].filter(Boolean).join(' · '):kinds[row.kind]
   card.append(line(row.kind==='session'?plain('b',title):node('b',title),node('small',new Date(row.at).toLocaleString(currentLanguage()))))
   if(row.tree)card.append(plain('code','office/'+row.tree))
   if(row.needs)card.append(plain('p',row.needs.join(' + ')+' → '+row.name))
   for(const text of row.queue)card.append(plain('pre',text))
   const tools=line()
   if(row.kind==='session'){
    const resume=button('确认恢复',()=>submit(async()=>{
     if(!confirm('重新执行以下指令？可能消耗额度或修改文件。\n'+state.project.name+' · '+title+'\n'+row.queue.join('\n\n')))return
     await act('recover',item)
     await go(0)
    }),'primary')
    resume.disabled=d.paused||!d.save
    tools.append(resume)
    if(!d.save)tools.append(node('small','请先开启记录未完成任务'))
   }else tools.append(button(row.kind==='dependency'?'重建依赖':'重新分配',()=>reassign(row)))
   tools.append(button('删除记录',()=>submit(async()=>{
    if(!confirm('删除恢复记录？文件和工作树会保留。'))return
    await act('discard',item)
    await go(11)
   })))
   card.append(tools);wrap.append(card)
  }
  const trees=[...d.trees]
  for(const r of state.reports)if(r.worktree&&!trees.some(t=>t.branch===r.worktree.branch))trees.push({...r.worktree,name:r.name})
  for(const tree of d.saved)if(!trees.some(t=>t.branch===tree.branch))trees.push(tree)
  if(trees.length)wrap.append(node('h3','独立工作树'))
  for(const tree of trees){
   const copy=button('复制路径',async()=>{
    await navigator.clipboard.writeText(tree.path)
    tell('路径已复制')
   })
   wrap.append(group('dispatchTree',line(tree.name?plain('b',tree.name):node('small','已保留'),plain('code',tree.branch),copy)))
  }
 }
 return {settings,show,showGlobal}
}
