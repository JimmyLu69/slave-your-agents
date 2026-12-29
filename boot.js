import {recordingMode} from './focus.js'
import {initLanguage} from './language.js'
await initLanguage()
if(location.hash==='#office-window')sessionStorage.trayWindow='1'
if(localStorage.officeMode==='manage')location.replace('/manage')
else{
 if(!recordingMode)await import('/welcome.js')
 const {install}=await import('/system.js')
 // Projects are usable while WebGL assets load. Retain the last click until
 // the scene and the initial project snapshot can resolve a real floor.
 let pendingTrip
 const remember=e=>{pendingTrip=e.detail;e.stopImmediatePropagation()}
 window.addEventListener('project-trip',remember)
 window.addEventListener('office-floors-ready',()=>{
  window.removeEventListener('project-trip',remember)
  if(pendingTrip)queueMicrotask(()=>window.dispatchEvent(new CustomEvent('project-trip',{detail:pendingTrip})))
 },{once:true})
 install(true)
 // Display and connection settings remain accessible during scene loading.
 const officeMenu=document.getElementById('officeMore')
 for(const tab of officeMenu.querySelectorAll('.switchRow button')){
  tab.onclick=()=>{
   for(const button of tab.parentElement.children){
    button.setAttribute('aria-pressed',String(button===tab))
    document.getElementById(button.getAttribute('aria-controls')).hidden=button!==tab
   }
   officeMenu.querySelector('.menu').scrollTop=0
  }
 }
 officeMenu.addEventListener('click',e=>{
  if(e.target.closest('button')&&!e.target.closest('.switchRow,#graphics,#frameRate'))officeMenu.open=false
 },true)
 await import('/room.js')
}
