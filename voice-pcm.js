// Started only by the microphone button. The host stops after 30 seconds.
class VoicePCM extends AudioWorkletProcessor{
 constructor(){
  super()
  this.chunk=new Int16Array(1600)
  this.offset=0
 }
 process(inputs){
  const line=inputs[0]?.[0]
  if(!line)return true
  for(const sample of line){
   this.chunk[this.offset++]=Math.max(-32768,Math.min(32767,sample*32768))
   if(this.offset===this.chunk.length){
    this.port.postMessage(this.chunk)
    this.offset=0
   }
  }
  return true
 }
}
registerProcessor('office-voice',VoicePCM)