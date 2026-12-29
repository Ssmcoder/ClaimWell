const pending=new Map()
chrome.runtime.onInstalled.addListener(()=>chrome.contextMenus.create({id:'check',title:'Review selection in ClaimWell',contexts:['selection']}))
chrome.contextMenus.onClicked.addListener(async info=>{
 if(info.menuItemId!=='check'||!info.selectionText||info.selectionText.length>16000)return
 const tab=await chrome.tabs.create({url:'http://127.0.0.1:8743/#check'})
 pending.set(tab.id,{text:info.selectionText,until:Date.now()+15000})
 setTimeout(()=>pending.delete(tab.id),15000)
})
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
 if(sender.url!=='http://127.0.0.1:8743/#check'||m.type!=='claimwell-ready'||sender.frameId!==0)return
 const id=sender.tab?.id,item=pending.get(id)
 pending.delete(id)
 if(item&&item.until>Date.now())reply({text:item.text})
})
