// Render only the current session's buffers, never the workspace or another
// conversation. The tail follows real command output and patch deltas.
export function monitorRows(source,columns,rows){
 const clean=source.slice(-3600).replace(/\x1b\[[0-9;?]*[a-zA-Z]/g,'').replace(/\r\n/g,'\n').replace(/\r/g,'\n').trimEnd()
 const list=[]
 for(const line of clean.split('\n').slice(-rows)){
  let part='',used=0
  for(const c of line.replace(/\t/g,'  ')){
   const width=c.charCodeAt(0)>255?2:1
   if(used+width>columns){list.push(part);part='';used=0}
   part+=c;used+=width
  }
  list.push(part)
 }
 return list.slice(-rows)
}
export function drawFeed(g,kind,source){
 if(!source)return false
 const w=g.canvas.width,h=g.canvas.height
 const large=w>=800,sz=large?21:15,count=large?15:10
 const rows=monitorRows(source,large?70:51,count)
 const result=kind==='terminal'?source.match(/(?:^|\n)exit (-?\d+)\s*$/):null
 const tests=kind==='terminal'&&/(?:\bnpm (?:run )?test\b|--test\b|pytest|vitest|jest|(?:\d+ tests? )?(?:passed|failed)\b)/i.test(source)
 g.save();g.scale(w/800,h/450)
 g.fillStyle='#15181e';g.fillRect(0,0,800,450)
 g.fillStyle='#252a34';g.fillRect(0,0,800,57)
 g.font='600 22px Consolas,monospace';g.fillStyle='#e7ebef'
 g.fillText(kind==='patch'?'±  DIFF':tests?'>_  TEST':'>_  TERMINAL',24,37)
 g.fillStyle='#b9c9dc';g.textAlign='right'
 if(result){g.fillStyle=result[1]==='0'?'#9dd1fa':'#ffb195';g.fillText('EXIT '+result[1],772,38)}
 else if(kind==='patch'){
  const file=source.split('\n').findLast(l=>/^[^@+ -].*\.\w{1,8}$/.test(l))
  if(file)g.fillText(file,772,37,486)
 }
 g.textAlign='left'
 const dy=365/count
 g.font=(large?sz:22)+'px Consolas,monospace'
 for(const [i,line] of rows.entries()){
  const y=88+i*dy,add=kind==='patch'&&line.startsWith('+'),del=kind==='patch'&&line.startsWith('-')
  if(add||del||line.startsWith('$ ')){
   g.fillStyle=del?'#432b2c':add?'#21394e':'#232b38';g.fillRect(0,y-dy*.72,800,dy)
  }
  g.fillStyle=del||/^(?:FAIL|Error|exit [1-9])/.test(line)?'#ffb596':
   add||line.startsWith('$ ')||/pass|^exit 0/i.test(line)?'#9ed4ff':line.startsWith('@@')?'#c5b8ec':'#e0e2e7'
  g.fillText(line,23,y,750)
 }
 g.restore()
 return true
}
export function privateFeed(g,provider,status){
 const w=g.canvas.width,h=g.canvas.height
 g.save();g.fillStyle='#20242b';g.fillRect(0,0,w,h);g.textAlign='center'
 g.fillStyle='#f4f5f6';g.font='600 '+Math.round(h*.14)+'px system-ui'
 g.fillText(provider||'Office',w*.5,h*.48,w*.85)
 g.fillStyle='#b1becc';g.font=Math.round(h*.092)+'px system-ui'
 g.fillText(status||'',w*.5,h*.68,w*.9)
 g.restore()
 return true
}
