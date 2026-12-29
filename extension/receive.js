if(location.origin==='http://127.0.0.1:8743'&&document.title.startsWith('ClaimWell')){
 const show=async()=>{
  const area=document.querySelector('textarea[aria-label="Health claim"]')
  if(!area)return
  const m=await chrome.runtime.sendMessage({type:'claimwell-ready'}).catch(()=>null)
  if(!m||!m.text||area.value)return
  if(!confirm('Place your selected text in the local ClaimWell editor? Remove private details before checking.'))return
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(area,m.text)
  area.dispatchEvent(new Event('input',{bubbles:true}))
  area.focus()
 }
 setTimeout(show,400)
}
