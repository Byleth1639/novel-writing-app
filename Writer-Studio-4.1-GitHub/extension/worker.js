chrome.runtime.onMessage.addListener((m,s,reply)=>{
 async function handle(){
  const key='post'+s.tab.id
  if(m.op==='open'){
   if(!['https://novel-writing-app.onrender.com','http://127.0.0.1:8765'].includes(s.origin))return
   const u=new URL(m.url)
   if(!['munpia.com','novelpia.com'].includes(m.domain)||u.protocol!=='https:'||u.username||u.password||!(u.hostname===m.domain||u.hostname.endsWith('.'+m.domain)))return
   const t=await chrome.tabs.create({url:'about:blank'})
   await chrome.storage.session.set({['post'+t.id]:{auto:m.auto,slot:m.slot,marker:m.marker,url:m.url,domain:m.domain,title:m.title,text:m.text,expires:Date.now()+900000}})
   await chrome.tabs.update(t.id,{url:u.href})
   return {ok:true}
  }
  const p=(await chrome.storage.session.get(key))[key]
  if(!p)return
  if(p.expires<Date.now()||m.op==='clear'){await chrome.storage.session.remove(key);return}
  if(new URL(s.url).hostname.split('.').slice(-2).join('.')!==p.domain)return
  if(m.op==='claim'&&p.auto&&s.url===p.url){
   return navigator.locks.request('writer-publish',async()=>{
    const id='sent:mapping:'+p.slot+':'+p.title
    if((await chrome.storage.local.get(id))[id])return false
    await chrome.storage.local.set({[id]:Date.now()})
    return true
   })
  }
  return p
 }
 handle().then(reply,()=>reply(null))
 return true
})
chrome.tabs.onRemoved.addListener(id=>chrome.storage.session.remove('post'+id))
