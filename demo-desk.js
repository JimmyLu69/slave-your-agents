// Kept outside the local asset list. No network, persistence, or command execution.
export const staffCount=12
const projects=[{key:'suite-01',name:'Atlas'},{key:'suite-02',name:'Orbit'}]
const examples=['项目进度','员工列表','项目配色']
const staff=Array.from({length:staffCount},(_,i)=>{
 const project=projects[i<8?0:1],provider=['Codex','Claude','Antigravity','DeepSeek'][i%4]
 const num=String(i+1).padStart(2,'0')
 return {id:'staff-'+num,name:provider+' · '+num,manual:true,provider,key:project.key,project:project.name,
  job:i%3,phase:i%4===1?'review':'work',round:1,started:0,end:0}
})
export function roster(){
 return {projects,tasks:staff.map(t=>({
  ...t,busy:t.phase==='work',demoReview:t.phase==='review',review:t.phase==='done'?'accepted':null,
  status:t.phase==='work'?'工作中':'已完成',title:examples[t.job],text:'',approvals:[]
 }))}
}
const $=id=>document.getElementById(id)
function node(tag,text,cls){
 const n=document.createElement(tag)
 if(text!=null)n.textContent=text
 if(cls)n.className=cls
 return n
}
function action(label,fn,cls){
 const b=node('button',label,cls);b.type='button';b.onclick=fn;return b
}
function preview(t){
 const paper=node('section',null,'sampleResult')
 paper.append(node('strong',t.project+'   /   '+String(t.round).padStart(2,'0')))
 const chart=node('div',null,'sample'+t.job)
 const v=t.round+t.job+staff.indexOf(t)
 for(let i=0;i<(t.job===1?3:7);i++){
  const item=node('span',t.job===1?staff[(v+i)%staff.length].name:'')
  if(t.job===0)item.style.height=25+((i*21+v*17)%71)+'%'
  if(t.job===2)item.style.background='hsl('+((v*41+i*9)%360)+' 32% '+(22+i*10)+'%)'
  chart.append(item)
 }
 paper.append(chart)
 return paper
}
export function bindDemo(){
 const dialog=node('dialog'),team=node('section'),panel=node('article'),title=node('strong','模拟工作台')
 dialog.id='safeRoster';team.id='safeTeam';panel.id='sampleTask';dialog.className='demoBoard'
 title.id='sampleTitle';dialog.setAttribute('aria-labelledby',title.id)
 const head=node('div'),body=node('main'),pending=node('input'),filter=node('label')
 pending.type='checkbox';pending.id='demoOnlyPending'
 filter.append(pending,'待验收')
 head.append(title,filter,action('关闭',()=>dialog.close()))
 body.append(team,panel)
 dialog.append(head,body);document.body.append(dialog)
 let active
 const chosen=()=>staff.filter(t=>!pending.checked||t.phase==='review')
 $('demoPlay').addEventListener('click',()=>{
  const now=performance.now()
  staff.forEach((t,i)=>{if(t.phase==='work'){t.started=now;t.end=now+45000+i*11000}})
 },{once:true})
 const publish=()=>window.dispatchEvent(new Event('demo-change'))
 function change(t,phase,job=t.job,ms=0){
  t.phase=phase;t.job=job
  t.started=performance.now();t.end=ms?t.started+ms:0
  if(ms)t.round++
  if(dialog.open)draw()
  publish()
 }
 function run(t,job,ms){
  pending.checked=false;active=t
  change(t,'work',job,ms)
 }
 function draw(){
  const list=chosen()
  if(!list.includes(active))active=list[0]
  team.replaceChildren()
  for(const t of list){
   const b=action('',()=>{active=t;draw();team.querySelector('[aria-current=true]')?.focus({preventScroll:true})})
   b.dataset.agent=t.id
   b.setAttribute('aria-current',String(t===active))
   b.append(node('strong',t.name),node('small',t.project+' · '+({work:'工作中',review:'待验收',done:'已验收'})[t.phase]))
   team.append(b)
  }
  panel.replaceChildren()
  if(!active){
   panel.append(node('h2','暂无待处理事项'),action('全部',()=>{pending.checked=false;draw()}))
   return
  }
  const t=active
  panel.append(node('small',t.project+'  /  '+t.name),node('h2',examples[t.job]))
  if(t.phase==='work'){
   const progress=node('progress');progress.max=100
   progress.value=t.end?100*(performance.now()-t.started)/(t.end-t.started):42
   progress.setAttribute('aria-label','工作中')
   panel.append(node('p','工作中'),progress,action('继续干活',()=>run(t,t.job,1500),'demoPrimary'))
  }else{
   panel.append(preview(t))
   if(t.phase==='review')panel.append(action('接受',()=>change(t,'done'),'demoPrimary'),action('返工',()=>run(t,t.job,4300)))
   else panel.append(node('p','已验收'))
  }
  const form=node('form'),select=node('select')
  select.id='demoJob';select.setAttribute('aria-label','派单')
  examples.forEach((text,i)=>select.add(new Option(text,i)))
  select.value=String((t.job+1)%examples.length)
  const send=node('button','派单','demoPrimary');send.id='demoDispatch'
  form.append(select,send)
  form.onsubmit=e=>{e.preventDefault();run(t,Number(select.value),7200)}
  panel.append(form,node('small','12 位模拟员工，任务只在本页运行。'))
 }
 pending.onchange=draw
 window.addEventListener('demo-open',({detail})=>{
  pending.checked=detail.pending
  active=staff.find(t=>t.id===detail.id)||chosen()[0]
  draw()
  if(!dialog.open)dialog.showModal()
  team.querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})
 })
 window.addEventListener('demo-recall',({detail})=>{
  const t=staff.find(x=>x.id===detail)
  if(t)change(t,'work',t.job,9000)
 })
 // Updates only the relevant progress bar. Never reset a different employee's form.
 setInterval(()=>{
  const now=performance.now()
  let done=false,refresh=false
  for(const t of staff){
   if(!t.end)continue
   if(now>=t.end){
    t.end=0;t.phase='review';done=true
    if(t===active||pending.checked)refresh=true
    else{
     const label=team.querySelector('[data-agent="'+t.id+'"] small')
     if(label)label.textContent=t.project+' · 待验收'
    }
   }else if(dialog.open&&t===active){
    const bar=panel.querySelector('progress')
    if(bar)bar.value=100*(now-t.started)/(t.end-t.started)
   }
  }
  if(refresh&&dialog.open)draw()
  if(done)publish()
 },180)
}
