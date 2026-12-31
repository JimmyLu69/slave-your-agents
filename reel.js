// No microphone, DOM or desktop recording. Keep a small opt-in rolling
// history of the WebGL view, trimming both frames and total byte weight.
const clips=[],ring=[]
let enabled=false,last=-Infinity,busy=false,surface,target,epoch=0
export const armed=()=>enabled
export function arm(on){
 enabled=on;epoch++;ring.length=0;target=null
 if(!on)surface=null
}
export function highlight(label){
 if(!enabled||document.hidden||!ring.length)return
 const now=performance.now()
 if(target&&now<target.end)return
 const recent=ring.filter(f=>now-f.at<2700)
 if(!recent.length)return
 target={label,at:Date.now(),end:now+3400,frames:recent}
 clips.push(target)
 while(clips.length>5)clips.shift()
}
export function capture(view,now){
 if(!enabled||busy||now-last<100||document.hidden||document.querySelector('dialog[open]'))return
 last=now
 const serial=epoch
 if(!surface){
  surface=document.createElement('canvas')
  surface.width=960;surface.height=540
 }
 const g=surface.getContext('2d'),w=Math.min(960,540*view.width/view.height),h=w*view.height/view.width
 g.fillStyle='#161719';g.fillRect(0,0,960,540)
 g.drawImage(view,(960-w)/2,(540-h)/2,w,h)
 busy=true
 surface.toBlob(blob=>{
  busy=false
  if(serial!==epoch||!blob||blob.size>300000)return
  const f={blob,at:now}
  ring.push(f)
  while(ring.length>27)ring.shift()
  if(!target)return
  if(now>target.end){target=null;return}
  target.frames.push(f)
  while(clips.length>1&&clips.reduce((n,c)=>n+c.frames.reduce((a,b)=>a+b.blob.size,0),0)>26e6)clips.shift()
 },'image/jpeg',.8)
}
const clock=at=>new Date(at).toLocaleTimeString()
export function replay(container,events,button,status){
 let stopped=false,running=false,rec,stream,advance
 const doc=document,canvas=doc.createElement('canvas'),row=doc.createElement('div'),hint=doc.createElement('p'),info=doc.createElement('p')
 row.className='shiftRow';hint.className='coHint'
 canvas.width=960;canvas.height=540;canvas.className='shiftCanvas'
 const g=canvas.getContext('2d')
 const palette=['#d3dfec','#d9e9df','#eedbbb','#dad5f5']
 const list=events.slice(-80)
 const delay=ms=>new Promise(ok=>{
  const timer=setTimeout(ok,ms)
  advance=()=>{clearTimeout(timer);ok()}
 })
 function title(s,y,n,color='#fafafa'){
  g.fillStyle=color;g.font='500 '+n+'px system-ui,sans-serif'
  g.fillText(s,50,y,845)
 }
 function draw(i){
  const e=list[i]
  g.fillStyle='#16181e';g.fillRect(0,0,960,540)
  title('SLAVE YOUR AGENTS     /     '+(e?clock(e.at):'REPLAY'),68,22,'#c2c9d7')
  title(e?.type||'今日暂无记录',213,68)
  const label=e?.n?'#'+String(e.n).padStart(2,'0'):''
  title([label,e?.provider].filter(Boolean).join('   '),296,36,'#dcdfec')
  list.forEach((r,k)=>{
   g.fillStyle=k===i?'white':k<i?palette[(r.n||0)%4]:'#393b41'
   g.fillRect(50+860*k/list.length,430-(k===i?28:0),Math.max(2,860/list.length-4),k===i?60:32)
  })
  title((i+1)+'   /   '+list.length,504,20,'#a8b2bf')
 }
 async function play(download,video=false){
  if(running||stopped)return
  const series=video?clips.flatMap(c=>c.frames.map(f=>({...f,label:c.label}))):list.map((r,i)=>i)
  if(!series.length)return status('暂无可播放的片段')
  if(download&&(!window.MediaRecorder||!canvas.captureStream))return status('浏览器不支持视频导出')
  running=true;row.querySelectorAll('button').forEach(b=>b.disabled=true)
  try{
   if(download){
    stream=canvas.captureStream(24)
    const chunks=[]
    const mime=['video/webm;codecs=vp8','video/webm','video/mp4'].find(t=>MediaRecorder.isTypeSupported(t))
    if(!mime)throw Error('浏览器不支持视频导出')
    rec=new MediaRecorder(stream,{mimeType:mime})
    rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
    rec.onerror=()=>status('视频编码失败，请稍后再试')
    rec.onstop=()=>{
     if(stopped)return
     if(chunks.reduce((sum,blob)=>sum+blob.size,0)<1024)return status('没有捕捉到有效画面，请重新录制')
     const a=doc.createElement('a')
     a.href=URL.createObjectURL(new Blob(chunks,{type:mime}))
     a.download='Office-'+Date.now()+(mime.startsWith('video/webm')?'.webm':'.mp4')
     a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
    }
    rec.start()
   }
   for(const i of series){
    if(stopped)break
    if(video){
     const frame=await createImageBitmap(i.blob)
     g.drawImage(frame,0,0);frame.close()
     g.fillStyle='#13161cd9';g.fillRect(25,451,400,63)
     title(i.label,492,27)
    }else draw(i)
    if(download)stream.getVideoTracks()[0]?.requestFrame?.()
    await delay(video?100:Math.max(350,Math.min(1300,20000/series.length)))
   }
   if(download&&!stopped){
    g.drawImage(canvas,0,0)
    stream.getVideoTracks()[0]?.requestFrame?.()
    await delay(230)
   }
  }finally{
   if(rec?.state==='recording')rec.stop()
   stream?.getTracks().forEach(t=>t.stop())
   row.querySelectorAll('button').forEach(b=>b.disabled=false)
   running=false
  }
 }
 const toggle=button('',()=>{
  if(!enabled&&!window.confirm('会保留最近几段游戏画面，可能包含工位屏幕内容。仅保存在当前标签页，确认开启？'))return
  arm(!enabled);update()
 })
 function update(){
  toggle.textContent=enabled?'停止捕捉':'开启精彩片段'
  info.textContent='今日事件 '+list.length+' 条　·　现场片段 '+clips.length+' 段'
 }
 const scrub=doc.createElement('input')
 scrub.type='range';scrub.min=0;scrub.max=Math.max(0,list.length-1);scrub.value=scrub.max
 scrub.setAttribute('aria-label','事件位置')
 scrub.oninput=()=>{if(!running)draw(+scrub.value)}
 row.append(button('回放事件',()=>play(false)),button('导出事件',()=>play(true)),toggle,button('播放集锦',()=>play(false,true)),button('导出集锦',()=>play(true,true)),button('清空片段',()=>{clips.length=0;arm(false);draw(list.length-1);update()}))
 hint.textContent='事件回放按时间重建，隐藏任务正文。开启捕捉后自动截取开枪、顶嘴、交付和争议前后的 3D 画面。集锦包含全楼层，最多保留 5 段，无声，关页即清空。'
 container.append(info,canvas,scrub,row,hint)
 draw(list.length-1);update()
 return ()=>{stopped=true;advance?.();if(rec?.state==='recording')rec.stop();stream?.getTracks().forEach(t=>t.stop())}
}
