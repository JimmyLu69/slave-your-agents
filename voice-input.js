import {entertainment,rehearsal} from './work-rules.js'
import {currentLanguage} from './language.js'

export function listen({mic,text,info,clock,meter,working,before=()=>true,valid=()=>true,accepted=()=>{},idle='开始听写'}){
 function available(s){return current===s&&valid()&&!document.hidden}
 let current=null
 const label=mic.querySelector("span")||mic
 const feedback=s=>info.textContent=s
 function reset(s){
  if(!s||current!==s)return
  current=null
  s.keys?.abort()
  release(s)
  s.request?.abort()
  if(s.rec){s.rec.onresult=s.rec.onend=s.rec.onerror=null;try{s.rec.abort()}catch{}}
  label.textContent=entertainment()?'语音演练':idle;mic.setAttribute('aria-pressed','false')
  meter.value=0
  working(false)
 }
 function release(s){
  clearTimeout(s.timer)
  s.stream?.getTracks().forEach(t=>{t.onended=null;t.stop()})
  if(s.node)s.node.port.onmessage=null
  s.node?.disconnect();s.source?.disconnect()
  if(s.ctx?.state&&s.ctx.state!=='closed')s.ctx.close().catch(()=>{})
 }
 const fail=(s,msg)=>{if(s===current){feedback(msg);reset(s)}}
 function accept(s,result){
  if(current!==s)return
  if(!available(s))return reset(s)
  if(s.practice||entertainment())return fail(s,rehearsal+' · '+result.trim().slice(0,180))
  const value=result.trim()
  if(!value)return fail(s,'没有听清，可以再试一次或输入文字。')
  if(value.length+text.value.length>text.maxLength)return fail(s,'文本过长，请缩短原文后重试。')
  text.value+=value
  text.dispatchEvent(new Event('input',{bubbles:true}))
  accepted()
  text.focus()
  feedback('已填入听写文字。请核对内容和收件人，再发送。')
  reset(s)
 }
 function timer(s){
  const start=performance.now()
  const tick=()=>{
   if(s!==current||s.finishing)return
   if(!available(s))return reset(s)
   const seconds=Math.floor((performance.now()-start)/1000)
   clock.textContent='0:'+String(seconds).padStart(2,'0')
   if(seconds>=30){stop(s);return}
   s.timer=setTimeout(tick,200)
  }
  tick()
  label.textContent='结束听写';mic.setAttribute('aria-pressed','true')
  feedback(s.keys?'正在听，松开 T 转成文字。':'正在听写，点“结束听写”转成文字。')
 }
 async function stop(s){
  if(current!==s)return
  if(!available(s))return reset(s)
  if(s.finishing||!s.started){reset(s);feedback('已取消听写。');return}
  s.keys?.abort()
  s.finishing=true
  release(s)
  label.textContent='取消';feedback('正在本机识别语音…')
  if(s.rec){
   try{s.rec.stop();s.timer=setTimeout(()=>fail(s,'本机识别超时。'),8000)}
   catch{fail(s,'听写已中止。')}
   return
  }
  if(s.frames.length<2)return fail(s,'录音太短，请重试。')
  s.request=new AbortController()
  try{
   const r=await fetch('/dictation',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Office-Language':s.language},
    body:new Blob(s.frames),signal:s.request.signal})
   const data=await r.json()
   if(!r.ok||data.error)throw Error(data.error||'语音转写失败。')
   accept(s,data.text)
  }catch(err){fail(s,err.message)}
 }
 async function start(hold=false){
  if(current||mic.disabled||document.hidden||!before()||!valid())return
  const lang=new Intl.Locale(currentLanguage()).maximize()
  const s=current={practice:entertainment(),frames:[],language:lang.language+'-'+lang.region}
  if(hold){
   s.keys=new AbortController()
   const signal=s.keys.signal
   window.addEventListener('keyup',e=>{if(e.code==='KeyT')stop(s)},{capture:true,signal})
   window.addEventListener('blur',()=>fail(s,'已取消听写。'),{signal})
  }
  clock.textContent='0:00'
  working(true)
  feedback('等待麦克风权限…')
  label.textContent='取消'
  try{
   if(!/Win/i.test(navigator.userAgentData?.platform||navigator.platform)){
    const Speech=window.SpeechRecognition||window.webkitSpeechRecognition
    if(!Speech||!('processLocally' in Speech.prototype))return fail(s,'无法获取麦克风，可使用系统听写或键盘输入。')
    const rec=s.rec=new Speech()
    rec.lang=s.language;rec.processLocally=true;rec.continuous=true;rec.interimResults=false
    let line=''
    rec.onresult=e=>{for(let i=e.resultIndex;i<e.results.length;i++)if(e.results[i].isFinal)line+=e.results[i][0].transcript}
    rec.onstart=()=>{if(s===current){s.started=true;timer(s)}}
    rec.onerror=()=>fail(s,'麦克风或离线听写不可用，请检查设备。')
    rec.onend=()=>accept(s,line)
    rec.start();return
   }
   if(!navigator.mediaDevices?.getUserMedia)return fail(s,'无法获取麦克风，可使用系统听写或键盘输入。')
   const ctx=s.ctx=new AudioContext({sampleRate:16000})
   // Prepare the worklet before opening the device so loading the module
   // cannot drop the first syllable after the microphone starts.
   await Promise.all([ctx.resume(),ctx.audioWorklet.addModule('/voice-pcm.js')])
   if(!available(s))return reset(s)
   const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:false}})
   if(!available(s)){stream.getTracks().forEach(t=>t.stop());reset(s);return}
   s.stream=stream
   s.source=ctx.createMediaStreamSource(stream)
   const node=s.node=new AudioWorkletNode(ctx,'office-voice')
   node.port.onmessage=e=>{
    if(s!==current||s.finishing||s.frames.length>=300)return
    s.frames.push(e.data)
    let peak=0
    for(const sample of e.data)peak=Math.max(peak,Math.abs(sample))
    meter.value=Math.min(1,peak/18000)
    if(s.frames.length===300)stop(s)
   }
   s.source.connect(node);node.connect(ctx.destination)
   stream.getAudioTracks()[0].onended=()=>fail(s,'麦克风连接已断开。')
   s.started=true;timer(s)
  }catch(err){fail(s,err.name==='NotAllowedError'?'未获麦克风权限，可以输入文字。':'麦克风或离线听写不可用，请检查设备。')}
 }
 mic.onclick=()=>current?stop(current):start()
 const hide=()=>{if(document.hidden&&current){reset(current);feedback('页面隐藏，已停止听写。')}}
 document.addEventListener('visibilitychange',hide)
 const cancel=()=>reset(current)
 window.addEventListener('pagehide',cancel)
 return {start,cancel,get busy(){return !!current},close(){
  document.removeEventListener('visibilitychange',hide)
  window.removeEventListener('pagehide',cancel)
  cancel()
 }}
}
/** A microphone is bound to one writable turn. Only the normal send action
 * can deliver the editable text, never a stop, timeout or recognition callback. */
export function voiceInput(id,text,{before,changed,accepted}={}){
 const mic=document.createElement('button'),status=document.createElement('div')
 const idle='语音喊话'
 mic.id=id;mic.className='talkMic';mic.type='button'
 mic.innerHTML='<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5M9 22h6"/></svg><span></span>'
 mic.lastChild.textContent=idle
 mic.setAttribute('aria-pressed','false')
 const hint='仅本机识别，每次最多 30 秒。录音不会发给员工。'
 status.className='talkStatus'
 status.innerHTML='<bdi hidden><meter min="0" max="1" value="0" aria-label="麦克风音量"></meter><span dir="ltr">0:00</span></bdi><span role="status"></span>'
 const info=status.lastChild,levels=status.firstChild
 let key=''
 const visible=()=>!!key&&mic.isConnected&&!mic.closest('[hidden],dialog:not([open])')
 const observer=new MutationObserver(()=>{if(!visible())clear()})
 const voice=listen({mic,text,idle,info,clock:levels.lastChild,meter:levels.firstChild,before,accepted,
  valid:visible,working(active){
   levels.hidden=!active
   mic.classList.toggle('listening',active)
   if(active){
    for(let el=mic;el;el=el.parentElement)observer.observe(el,{attributes:true,attributeFilter:['hidden','open']})
    mic.focus({preventScroll:true})
   }else observer.disconnect()
   changed?.(active)
  }})
 function clear(){
  voice.cancel()
  info.textContent=''
 }
 function bind(next){
  if(key!==next){
   key=next
   clear()
  }
  if(!voice.busy){
   const practice=entertainment()
   mic.title=practice?rehearsal:hint
   mic.lastChild.textContent=practice?'语音演练':idle
  }
  mic.disabled=!key
 }
 text.addEventListener('input',()=>{if(!voice.busy)info.textContent=''})
 bind('')
 return {mic,status,bind,clear,close:voice.close,hold:()=>voice.start(true),get busy(){return voice.busy}}
}
