import {entertainment,rehearsal} from './work-rules.js'
import {listen} from './voice-input.js'
import {tr,currentLanguage,languages} from './language.js'
import {ready,version} from './company.js'

// Eligibility must match the per-thread controls. In particular, a background
// client may implement "append" by killing and resuming its current process.
export function reason(t){
 if(!t)return '会话已关闭'
 if(t.departing||t.worker||t.tempJob)return '暂不可派发'
 if(t.stopOnly||!(t.control||t.number))return '只读'
 if(t.mode==='background')return '需要重启进程'
 if(t.approvals?.length||t.status==='等待确认')return '等待审批'
 if(t.status==='工作中')return t.canSteer===false?'暂不可追加':''
 return ready(t)?'':t.status||'暂不可用'
}

export function createBroadcast({body,board,all,confirmSend,draft}){
 const shell=document.createElement('section')
 shell.className='radioPanel'
 shell.innerHTML=`<div class="radioCompose">
  <h3>下达指令</h3>
  <div class="radioRecord"><button id="coMic" type="button" aria-pressed="false">开始听写</button>
   <meter min="0" max="1" low="0" value="0" aria-label="麦克风音量"></meter>
   <output id="coTimer">0:00</output></div>
  <p id="coListening" class="coHint" role="status"><span translate="no">${languages[currentLanguage()]}</span> · 仅本机识别，每次最多 30 秒。录音不会发给员工。</p>
  <textarea id="coBroadcast" rows="6" maxlength="3200" aria-label="广播内容" placeholder="说完后可以修改，也可以直接输入指令。"></textarea>
  <div class="radioSubmit"><button class="ink" type="button" id="coSendRadio">发送广播</button><span id="coRadioCount"></span></div>
  <p class="coHint">确认后才会发到所选会话。运行中的任务会追加指令或排队。</p>
  <p id="coReceipt" role="status"></p>
 </div>
 <div class="radioRoster">
  <div class="radioSubmit"><h3>收件人</h3><button type="button" id="coRadioAll">全选</button><button type="button" id="coRadioNone">清空</button></div>
  <div class="radioList"></div>
 </div>`
 body.append(shell)
 const find=s=>shell.querySelector(s)
 if(entertainment())find('.radioCompose h3').textContent='广播演练 · 不会发送'
 const mic=find('#coMic'),text=find('#coBroadcast'),receipt=find('#coReceipt'),send=find('#coSendRadio')
 const checkAll=find('#coRadioAll'),checkNone=find('#coRadioNone'),count=find('#coRadioCount'),list=find('.radioList')
 const entries=new Map(),names=new Map()
 let sending=false,recording=false,closed=false
 text.value=draft.value
 function tally(){
  const checked=[...entries.values()].filter(e=>e.input.checked&&!e.input.disabled).length
  const cap=[...entries.values()].filter(e=>!e.input.disabled).length
  count.textContent=sending?'正在提交…':'已选 '+checked+' / '+cap+' 名可接收员工'
  send.disabled=sending||recording||!checked||!text.value.trim()||!board.connected()
  checkAll.disabled=sending||!cap
  checkNone.disabled=sending||!checked
  mic.disabled=sending
  text.readOnly=sending
 }
 function refresh(){
  if(sending||closed)return
  const tasks=all(),existing=new Set(tasks.map(t=>t.id))
  for(const [id,e] of entries){
   if(!existing.has(id)){e.row.remove();entries.delete(id)}
  }
  for(const t of tasks){
   let e=entries.get(t.id)
   if(!e){
    const row=document.createElement('label')
    row.innerHTML='<input type="checkbox"><span><strong></strong><small></small></span><em></em>'
    e={row,input:row.firstChild,title:row.querySelector('strong'),info:row.querySelector('small'),state:row.lastChild}
    entries.set(t.id,e)
    e.input.onchange=()=>{e.follow=null;e.result='';if(board.get(t.id))e.stamp=version(board.get(t.id));refresh()}
    list.append(row)
   }
   const why=reason(t),stamp=version(t)
   if(e.input.checked&&(why||e.stamp!==stamp)){
    e.input.checked=false;e.result='有变化，请重选'
   }
   e.input.disabled=!!why
   const name=board.who(t)||t.hireName||t.provider
   const title=name+(name===t.provider?'':' · '+t.provider)+(t.number?' #'+t.number:t.ref?' · '+t.ref:'')
   names.set(t.id,title+' / '+t.project.name)
   const tracked=e.follow&&t.round===e.follow.round&&t.messages?.findLast(m=>m.role==='user')?.text===e.follow.message
   const replied=tracked&&t.status==='已完成'&&t.answer
   const status=why||(tracked?(replied?'已回复':t.status):e.result||t.status)
   if(e.title.textContent!==title)e.title.textContent=title
   const excerpt=(replied||t.title||'').slice(0,72)
   const summary=t.project.name+(excerpt?'　'+excerpt:'')
   if(e.info.textContent!==summary)e.info.textContent=summary
   if(e.state.textContent!==status)e.state.textContent=status
   e.row.title=status
  }
  if(!tasks.length&&!list.textContent)list.textContent='这里还没有会话。可以先招聘员工，或切换到全公司。'
  if(tasks.length&&list.firstChild?.nodeType===3)list.firstChild.remove()
  tally()
 }
 function select(value){
  if(sending)return
  for(const [id,e] of entries){
   const t=board.get(id)
   e.input.checked=value&&!reason(t)
   if(e.input.checked){e.stamp=version(t);e.result='';e.follow=null}
  }
  refresh()
 }
 checkAll.onclick=()=>select(true)
 checkNone.onclick=()=>select(false)
 text.oninput=()=>{draft.value=text.value;receipt.textContent='';tally()}
 const voice=listen({mic,text,info:find('#coListening'),clock:find('#coTimer'),meter:find('meter'),
  working:value=>{recording=value;tally()}})
 send.onclick=async()=>{
  if(sending||recording||closed||!board.connected())return
  const msg=text.value.trim()
  if(entertainment()){receipt.textContent=rehearsal;return}
  const chosen=[...entries].filter(([,e])=>e.input.checked&&!e.input.disabled)
  if(!msg||!chosen.length||!confirmSend(tr('广播给 '+chosen.length+' 人')+'\n'+chosen.map(([id])=>names.get(id)).join('\n')+'\n\n'+msg,true))return
  sending=true;tally()
  for(const e of entries.values())e.input.disabled=true
  let sent=0,skipped=0,failed=0,index=0
  function progress(){
   receipt.textContent='已提交 '+sent+'　跳过 '+skipped+'　失败 '+failed+'　/　'+chosen.length+' 人'
  }
  // Limit simultaneous control requests. Revalidate the selected thread
  // and turn just before each dispatch, even if the roster has changed.
  async function worker(){
   while(index<chosen.length){
    const [id,e]=chosen[index++],t=board.get(id)
    if(entertainment()||reason(t)||version(t)!==e.stamp||!board.connected()){
     e.result='已跳过 · 状态变化';e.input.checked=false;skipped++
    }else{
     e.state.textContent='提交中'
     const queued=t.mode==='queue'||(t.busy&&(t.mode==='editor'||t.number&&t.provider!=='Codex'))
     try{
      await board.send('steer',id,msg)
      e.follow=t.number?{round:t.round+(t.busy&&!queued?0:1),message:msg}:null
      e.input.checked=false;e.result=queued?'已排队':'已提交';sent++
     }catch(err){
      e.result='失败 · '+err.message;failed++
     }
    }
    e.state.textContent=e.result;progress()
   }
  }
  try{
   await Promise.all(Array.from({length:Math.min(chosen.length,4)},worker))
   if(!failed&&!skipped&&draft.value.trim()===msg){
    draft.value=text.value=''
    if(!closed)find('#coListening').textContent='可继续听写。新广播需要重新选择收件人。'
   }
  }finally{sending=false;refresh()}
 }
 refresh()
 return {paint:refresh,close(){closed=true;voice.close()}}
}
