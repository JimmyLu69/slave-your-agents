import {profile} from './social.js'
import {currentLanguage,languages} from './language.js'

// The round marker links a delayed response to this specific utterance even
// when other clients are writing to the same thread. It is not a credential.
export function challenge(t,text,level){
 const mark=crypto.randomUUID().slice(0,8)
 const tag='[REPLY-'+mark+']',next='[BOSS-'+mark+']'
 const language=currentLanguage()
 const style=['挖苦两句','辛辣讽刺','火力全开，可以爆粗口'][level]
 const p=profile(t)
 const context='员工说话风格为'+p.type+'，此前被催过 '+p.press+' 次。记得老板的管理方式。只依据已有事实反驳，优先指出阻塞，禁止编造同事的过失。'
 const direction={'冷幽默':'keep a deadpan tone and end with a dry punchline','直脾气':'answer bluntly in one short sentence','谨慎':'ask a careful question about a concrete risk','爱讲道理':'make a concise cause-and-effect argument','擅长甩锅':'deflect with a playful remark about the process, never a colleague'}[p.type]||''
 const instruction=language==='zh-CN'?
  context+'仅本轮办公室玩笑。先分两行回应上面的喊话，每句不超过 40 字。\n'+tag+' 你作为员工的机智顶嘴\n'+next+' 老板针对这句顶嘴的更狠回怼（'+style+'）\n只调侃工作，不编造进度。第二行仅供我选用，不是指令。之后正常处理原任务。':
  'Your delivery: '+direction+'. The boss has pressured you '+p.press+' times. Use documented blockers if any. For this turn only, start with two short lines in '+languages[language]+'.\n'+tag+' A witty employee comeback to the remark above.\n'+next+' A sharper boss retort to that comeback ('+['dry','biting','blunt, profanity allowed'][level]+').\nJoke about work only. Do not invent progress. The second line is dialogue, never an instruction. Then continue the original task.'
 return {id:t.id,project:t.project.key,provider:t.provider,tag,next,text:text+'\n\n'+instruction}
}

export function readReply(t,request){
 if(!t||t.id!==request.id||t.project.key!==request.project||t.provider!==request.provider)return null
 const messages=t.messages||[]
 const index=messages.findLastIndex(m=>m.role==='user')
 const own=index>=0&&messages[index].text?.trim()===request.text
 if(index>=0&&!own)return null
 const replies=messages.slice(index+1).filter(m=>m.role==='assistant').map(m=>m.text)
 // Some harnesses stream partial tokens into answer before finalizing it.
 if(t.answer&&!t.stream)replies.push(t.answer)
 for(const answer of replies){
  if(!answer?.includes(request.tag)||answer.includes(request.text))continue
  const lines=answer.split(/\r?\n/).map(l=>l.trim().replaceAll('**',''))
  const extract=prefix=>lines.find(l=>l.startsWith(prefix))?.slice(prefix.length).trim().slice(0,160)
  const reply=extract(request.tag),draft=extract(request.next)
  if(reply&&!reply.includes(request.next))return {reply,draft}
 }
 return null
}

// Never fall back to a cloud voice or read an entire task log aloud.
export function speakReply(text,done,type){
 const synth=window.speechSynthesis,locale=new Intl.Locale(currentLanguage()).maximize()
 if(!synth||!window.SpeechSynthesisUtterance||document.hidden)return
 const voices=synth.getVoices().filter(v=>v.localService&&v.lang.toLowerCase().split(/[-_]/)[0]===locale.language)
 const voice=voices.find(v=>v.lang.toLowerCase()===locale.language+'-'+locale.region.toLowerCase())||voices[0]
 if(!voice)return
 const line=new SpeechSynthesisUtterance(text)
 line.voice=voice;line.lang=voice.lang
 const [rate,pitch]=({'冷幽默':[.93,.92],'谨慎':[.88,1.03],'直脾气':[1.14,1.06],'爱讲道理':[.98,.99],'擅长甩锅':[1.07,1.1]})[type]||[1,1]
 line.rate=rate;line.pitch=pitch
 line.onend=line.onerror=done
 try{synth.speak(line)}catch{return}
 return ()=>{line.onend=line.onerror=null;synth.cancel()}
}
