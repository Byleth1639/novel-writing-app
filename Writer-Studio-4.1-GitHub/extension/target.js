(async()=>{
 const p=await chrome.runtime.sendMessage({op:'read'})
 if(!p)return
 const host=document.createElement('div')
 host.style.cssText='position:fixed;z-index:2147483647;right:14px;bottom:20px;max-width:340px'
 const root=host.attachShadow({mode:'closed'})
 root.innerHTML='<style>div{background:#233d32;padding:16px;color:white;font:14px/1.6 system-ui;border-radius:12px;box-shadow:0 4px 18px #0004}button{cursor:pointer;border:none;border-radius:6px;padding:7px;margin:3px;color:#222;background:white}p{margin:6px 0}</style><div><b></b><p>작품과 회차를 확인하고 빈 글쓰기 양식에서 입력하세요.</p></div>'
 const box=root.querySelector('div'),msg=root.querySelector('p')
 root.querySelector('b').textContent='Writer Studio · '+p.title+' · '+p.text.length+'자'
 function button(label,fn){
  const b=document.createElement('button');b.textContent=label;box.append(b)
  b.onclick=async e=>{if(!e.isTrusted)return;try{await fn()}catch(err){msg.textContent=err.message}}
 }
 function close(){host.remove();chrome.runtime.sendMessage({op:'clear'})}
 function fill(el,v){
  if(el.isContentEditable){
   el.replaceChildren(...v.split('\n').map(line=>{const d=el.ownerDocument.createElement('div');if(line)d.textContent=line;else d.append(el.ownerDocument.createElement('br'));return d}))
  }else{
   if(el.maxLength>=0&&el.maxLength<v.length)throw Error('입력 길이 제한을 확인하세요.')
   Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,v)
  }
  for(const event of ['input','change'])el.dispatchEvent(new el.ownerDocument.defaultView.Event(event,{bubbles:true}))
 }
 const visible=e=>e.getClientRects().length&&!e.disabled&&!e.readOnly
 const delay=ms=>new Promise(r=>setTimeout(r,ms))
 const slot='mapping:'+p.slot
 const labels=['제목 입력칸','본문 입력칸','최종 등록 버튼']
 const valid=['input[type=text],input:not([type]),textarea','textarea,[contenteditable=true]','button,input[type=submit],input[type=button],a,[role=button]']
 const caption=e=>(e.innerText||e.value||e.getAttribute('aria-label')||'').trim()
 const markerOK=()=>location.href===p.url&&document.body.innerText.includes(p.marker)
 const read=e=>e.isContentEditable?e.innerText:e.value
 function selector(el){
  const path=[]
  while(el&&el!==document.documentElement){
   if(el.id&&document.querySelectorAll('#'+CSS.escape(el.id)).length===1){path.unshift('#'+CSS.escape(el.id));break}
   path.unshift(el.localName+':nth-child('+([...el.parentElement.children].indexOf(el)+1)+')')
   el=el.parentElement
  }
  return path.join(' > ')
 }
 async function configure(){
  if(!markerOK())throw Error('주소 또는 작품명이 다릅니다. 로그인 후 글쓰기 화면을 확인하세요.')
  const paths=[]
  msg.textContent='제목 입력칸에 마우스를 올리고 Shift 키를 누르세요.'
  function capture(e){
   if(!host.isConnected){window.removeEventListener('keydown',capture,true);return}
   if(e.key!=='Shift'||e.repeat||!e.isTrusted)return
   e.preventDefault();e.stopImmediatePropagation()
   const index=paths.length,el=document.querySelectorAll(':hover');const target=el[el.length-1]?.closest(valid[index])
   if(!target||!visible(target)){msg.textContent=labels[index]+' 위에서 Shift를 누르세요.';return}
   if(index===2&&!/등록|발행|연재|올리기|게시|작성완료|작성 완료/.test(caption(target))){msg.textContent='등록 버튼 문구를 확인할 수 없습니다.';return}
   paths.push(selector(target))
   if(paths.length<3){msg.textContent=labels[paths.length]+' 위에서 Shift를 누르세요.';return}
   window.removeEventListener('keydown',capture,true)
   chrome.storage.local.set({[slot]:{paths,url:p.url,marker:p.marker,label:caption(target)}}).then(()=>{
    msg.textContent='양식 연결 완료. 이 탭을 닫고 Studio에서 발행을 확인하세요.'
   })
  }
  window.addEventListener('keydown',capture,true)
 }
 if(!p.auto)button('연결 시작',configure)
 async function publish(){
  const map=(await chrome.storage.local.get(slot))[slot]
  if(!map||map.marker!==p.marker||map.url!==p.url)throw Error('먼저 작품별 양식을 연결하세요.')
  await delay(1600)
  const get=()=>map.paths.map((s,i)=>{
   const nodes=document.querySelectorAll(s),el=nodes[0]
   if(nodes.length!==1||!el.matches(valid[i])||!visible(el))throw Error('양식이 변경됐습니다. 다시 연결하세요.')
   return el
  })
  if(!markerOK())throw Error('주소 또는 작품명이 일치하지 않아 중단했습니다.')
  const [a,b,submit]=get()
  if(a===b||read(a).trim()||read(b).trim()||b.querySelector('img,video')||caption(submit)!==map.label)throw Error('빈 등록 양식인지 확인하세요.')
  fill(a,p.title);fill(b,p.text)
  await delay(850)
  const [x,y,z]=get()
  if(!host.isConnected||!markerOK()||caption(z)!==map.label||read(x)!==p.title||read(y).replace(/\r/g,'')!==p.text.replace(/\r/g,''))throw Error('입력 결과가 원고와 달라 발행하지 않았습니다.')
  const key='sent:'+slot+':'+p.title
  if((await chrome.storage.local.get(key))[key])throw Error('같은 제목으로 이미 등록을 시도했습니다. 사이트에서 확인하세요.')
  if(await chrome.runtime.sendMessage({op:'claim'})!==true)throw Error('중복 또는 만료된 요청입니다.')
  await chrome.runtime.sendMessage({op:'clear'})
  if(!host.isConnected||!markerOK()||!z.isConnected||caption(z)!==map.label||read(x)!==p.title||read(y).replace(/\r/g,'')!==p.text.replace(/\r/g,''))return
  msg.textContent='등록 버튼을 눌렀습니다. 사이트의 추가 확인과 등록 결과를 확인하세요.'
  z.click()
 }
 for(const [label,v] of [['제목',p.title],['본문',p.text]])button(label+' 복사',async()=>{await navigator.clipboard.writeText(v);msg.textContent=label+' 복사 완료'})
 button('닫기',close)
 document.body.append(host)
 setTimeout(close,Math.max(0,p.expires-Date.now()))
 if(p.auto){
  msg.textContent='발행 전 양식 확인 중…'
  try{await publish()}catch(e){msg.textContent=e.message;await chrome.runtime.sendMessage({op:'clear'})}
 }else msg.textContent='빈 글쓰기 화면에서 연결 시작을 누른 뒤 안내에 따라 세 곳을 지정하세요.'
})()
