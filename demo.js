// Fictional sessions only. This module isn't served by the local office.
const projects=[{key:'suite-01',name:'Atlas'},{key:'suite-02',name:'Orbit'}]
const recall=new Map()
window.addEventListener('demo-recall',e=>recall.set(e.detail,performance.now()+35000))
export function roster(){
 const tasks=Array.from({length:12},(_,i)=>{
  const project=projects[i<8?0:1],provider=['Codex','Claude','Antigravity','DeepSeek'][i%4]
  const num=String(i+1).padStart(2,'0'),id='staff-'+num
  const working=recall.get(id)>performance.now()||(i+Math.floor(performance.now()/43000))%4!==1
  return {id,name:provider+' · '+num,manual:true,provider,key:project.key,project:project.name,busy:working,
   status:working?'工作中':'已完成',title:'',text:'',approvals:[]}
 })
 return {tasks,projects}
}
const repo='https://github.com/JimmyLu69/slave-your-agents'
const bar=document.createElement('section')
bar.id='previewControls'
bar.innerHTML='<button id="demoInfo" type="button">体验版 · 操作指南</button><a href="'+repo+'" target="_blank" rel="noopener noreferrer">GitHub ↗</a>'
const intro=document.createElement('div')
intro.id='demoIntro'
intro.innerHTML='<section><span>MANHATTAN　/　68 F</span><h1>Slave Your Agents</h1><p>走进办公室，看看不同的 Agent 如何一起工作。</p><div class="demoKeys"><b>W A S D</b> 移动　 <b>M</b> 楼层导航　 <b>E</b> 互动<br><b>G</b> 召集会议　 <b>V</b> 切换视角　 <b>Tab</b> 员工</div><p class="demoNote">网页版使用 12 位演示员工，不读取电脑或账号。指挥真实会话，请安装本地版。建议使用电脑与键鼠。</p><div><button id="demoPlay" disabled>正在载入办公室…</button><a href="'+repo+'/releases/latest" target="_blank" rel="noopener noreferrer">下载本地版 ↗</a></div></section>'
document.body.append(bar,intro)
const play=document.getElementById('demoPlay')
const slow=setTimeout(()=>{if(play.disabled)play.textContent='正在载入模型与场景…'},12000)
const retry=setTimeout(()=>{if(play.disabled){play.disabled=false;play.textContent='加载超时，点此重试';play.onclick=()=>location.reload()}},140000)
const enter=()=>{intro.hidden=true}
play.onclick=enter
document.getElementById('demoInfo').onclick=()=>{document.exitPointerLock?.();intro.hidden=false}
window.addEventListener('office-floors-ready',()=>{clearTimeout(slow);clearTimeout(retry);play.disabled=false;play.onclick=enter;play.textContent='进入办公室'},{once:true})
window.addEventListener('keydown',e=>{if(!intro.hidden){e.stopImmediatePropagation();if(e.key==='Enter'&&!play.disabled)play.click()}},true)
for(const type of ['mousedown','pointerdown','click'])window.addEventListener(type,e=>{
 if(!intro.hidden&&!intro.contains(e.target)&&!bar.contains(e.target))e.stopImmediatePropagation()
},true)
