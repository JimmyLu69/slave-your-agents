// Display state is separate from protocol state. A stalled run is still live.
export const labels={wait:'待审批',issue:'异常',review:'待验收',work:'工作中',idle:'空闲'}
export const stateOrder=Object.keys(labels)
export const isRunning=t=>!!(t?.busy??['工作中','停止中'].includes(t?.status))
export function sessionState(t,needsReview){
 if(!t)return 'idle'
 if(t.approvals?.length||t.status==='等待确认')return 'wait'
 if(['已停止','出错','多个来源'].includes(t.status)||t.officeSignal&&isRunning(t))return 'issue'
 if(isRunning(t))return 'work'
 if(t.status!=='已完成')return 'idle'
 const review=t.review||(t.delivery?.round===t.round?t.delivery?.review:null)
 return (needsReview??(review!=='closed'&&review!=='accepted'))?'review':'idle'
}
export const sessionLabel=(t,needsReview)=>labels[sessionState(t,needsReview)]
export function diagnose(t,now=Date.now(),minutes=10){
 if(!t)return null
 const result=(kind,title,advice)=>({kind,title,advice})
 const type=sessionState(t)
 if(type==='wait')return result('approval','等待授权',t.approvals?.length?'请核对项目和请求内容，再决定是否允许这一次操作。':'请在原客户端处理审批。')
 if(t.status==='多个来源')return result('conflict','多个来源','有多个客户端报告了同一会话。请先在原客户端检查连接。')
 if(t.status==='已停止')return result('stopped','已停止','可在会话中检查中断位置，并选择是否继续。')
 if(t.status==='出错'){
  // Inspect diagnostic output only. Never use the user's request or the model's answer as an error.
  const raw=String(t.problem||t.text||'').slice(-2500)
  const error=raw&&raw!=='任务执行失败'?raw:(t.terminal||t.log||'').slice(-1200)
  if(/insufficient[_ -]?quota|quota exceeded|billing|out of credits|usage limit|credit balance|insufficient balance|余额不足|额度(?:不足|耗尽|已用完)|配额|用量上限/i.test(error))
   return result('quota','额度不足','检查账户余额和用量上限，确认恢复后再继续。')
  if(/rate.limit|too many requests|\b429\b|请求过于频繁|限流/i.test(error))
   return result('rate','请求过于频繁','稍后再试，必要时减少并发任务。')
  if(/unauthori[zs]ed|authenticat|invalid.api.key|\b401\b|not logged in|sign in|未登录|登录失效|认证失败/i.test(error))
   return result('auth','登录或认证失败','在对应的客户端检查登录状态和凭据。')
  if(/EACCES|EPERM|permission denied|access denied|forbidden|read.only|\b403\b|权限不足|拒绝访问|无权限|没有权限|只读/i.test(error))
   return result('permission','权限不足','核对项目目录和所需权限，确认操作范围后再试。')
  if(/ENOTFOUND|ECONN|EAI_AGAIN|ETIMEDOUT|network error|timed? ?out|timeout|fetch failed|socket hang up|connection (?:closed|lost|reset|refused)|\b50[234]\b|网络|连接(?:失败|超时|中断|断开)/i.test(error))
   return result('network','网络或服务连接异常','检查网络、代理和服务状态，恢复后再试。')
  return result('unknown','本轮出错','查看记录，修改要求后重新发送。')
 }
 if(!isRunning(t)||t.status==='停止中')return null
 const stamp=t.updatedAt||t.updated||t.startedAt
 if(t.officeSignal?.includes('相同'))return result('loop','可能在重复执行','检查最近几次命令与返回结果，必要时追加具体要求。')
 if(t.officeSignal||t.officeSignal==null&&stamp>0&&now-stamp>=minutes*60000)
  return result('stall','长时间没有新输出','可能仍在运行或客户端没有上报。请先查看日志，再决定是否中断。')
 return null
}
