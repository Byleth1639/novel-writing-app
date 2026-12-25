'use strict'
const $ = id => document.getElementById(id)
const body = $('body'), title = $('title'), dialog = document.querySelector('dialog')
let current, nodes, root, dirty=false, first=true, timer, saving, busy=false

async function api(name, data={}) {
  const response=await fetch('/'+name,{method:'POST',headers:{'X-Studio':'1'},
    body:data instanceof File ? data : JSON.stringify(data)})
  if(!response.ok) throw Error(response.status===403?'서버가 브라우저 요청을 거부했습니다':await response.text())
  return ['export','archive-download'].includes(name) ? response.blob() : response.json()
}

function count(){
  const n=s=>Array.from(s).length.toLocaleString()
  $('count').textContent=n(body.value)+'자　·　공백 제외 '+n(body.value.replace(/\s/g,''))+'자'
}
let childNodesByParent=new Map(), byId=new Map()
function episodeOf(id){
  for(let n=byId.get(+id);n;n=byId.get(n.parent))if(n.kind==='회차')return n
}
function indexTree(){
  childNodesByParent=new Map()
  byId=new Map()
  for(const n of nodes){
    byId.set(n.id,n)
    if(!childNodesByParent.has(n.parent))childNodesByParent.set(n.parent,[])
    childNodesByParent.get(n.parent).push(n)
  }
}
let lastInput=0,activeTime=0,writing=false
function edited(e){
  if(e?.target===body){
    const now=Date.now()
    activeTime+=now-lastInput<30000?(now-lastInput)/1000:1
    lastInput=now
    writing=true
  }
  dirty=true
  count()
  $('status').textContent='저장 대기'
  clearTimeout(timer)
  timer=setTimeout(()=>flush().catch(report),450)
}
function report(error){
  $('status').textContent=dirty?'저장 실패 · 내용을 복사하세요':'작업 실패'
  $('status').textContent+=' · '+error.message.slice(0,120)
}
async function flush(){
  clearTimeout(timer)
  while(saving) await saving
  while(dirty){
    dirty=false
    saving=(async()=>{
      try{
        const seconds=activeTime,typed=writing
        activeTime=0
        writing=false
        try{
          current=await api('save',{...current,title:title.value,body:body.value,backup:first,seconds,writing:typed})
        }catch(e){activeTime+=seconds;writing=writing||typed;throw e}
        const changed=first
        first=false
        const node=byId.get(current.id)
        if(node.title!==current.title){node.title=current.title;draw()}
        studio.context()
        $('status').textContent=dirty?'저장 대기':'✓ 저장됨'
        if(changed) await versions()
        if(!dirty)writerAI.saved()
      }catch(e){ dirty=true; throw e }
      finally{saving=null}
    })()
    await saving
  }
}
function run(fn){
  return async()=>{
    if(busy)return
    busy=true
    body.readOnly=title.readOnly=true
    try{await flush(); await fn()}
    catch(e){report(e)}
    finally{busy=false;body.readOnly=title.readOnly=false}
  }
}
function bind(id,fn){$(id).onclick=run(fn)}
function button(parent,label,fn){
  const b=document.createElement('button')
  b.textContent=label
  b.onclick=run(fn)
  $(parent).append(b)
  return b
}
function draw(){
  $('projects').replaceChildren(...nodes.filter(n=>!n.parent).map(n=>new Option(n.title,n.id)))
  $('tree').replaceChildren()
  if(!current)return
  const path=[]
  for(let n=current;n;n=nodes.find(v=>v.id===n.parent)) path.unshift(n)
  root=path[0].id
  $('projects').value=root
  $('projects').hidden=false
  $('path').textContent=path.map(n=>n.title).join('　/　')
  function branch(n,depth){
    const b=button('tree',n.kind+'　'+n.title,()=>openNode(n.id))
    b.style.paddingLeft=8+depth*14+'px'
    b.classList.toggle('selected',n.id===current.id)
    ;(childNodesByParent.get(n.id)||[]).forEach(v=>branch(v,depth+1))
  }
  branch(path[0],0)
}
async function openNode(id,keepResults=false){
  nodes=await api('tree')
  indexTree()
  id=nodes.find(n=>n.id===id)?.id || nodes[0]?.id
  current=id ? await api('read',{id}) : null
  localStorage.last=id||''
  $('projects').hidden=!current
  $('empty').hidden=!!current
  for(const name of ['library','workspace','tools']) $(name).hidden=!current
  if(!keepResults)$('results').replaceChildren()
  draw()
  lastInput=0
  writerAI.reset()
  $('status').textContent=current?'✓ 저장됨':document.documentElement.dataset.cloud?'Atlas 연결됨':'로컬 연결됨'
  if(!current){await studio.load();$('path').textContent='';return}
  title.value=current.title
  body.value=current.body
  body.setSelectionRange(0,0)
  body.scrollTop=0
  editorHistory.reset()
  first=true
  count()
  await studio.load()
  await versions()
}
function ask(message,label,value=null){
  const box=$('ask'), input=$('name')
  $('question').textContent=message
  $('accept').textContent=label
  input.hidden=value===null
  input.required=!input.hidden
  input.value=value??''
  input.pattern='.*\\S.*'
  box.returnValue=''
  $('cancel').onclick=()=>box.close('cancel')
  box.showModal()
  if(!input.hidden){input.focus(); input.select()}
  return new Promise(resolve=>{
    box.onclose=()=>resolve(box.returnValue==='ok' ? (value===null?true:input.value.trim()) : null)
  })
}
async function create(kind){
  const name=await ask(kind==='프로젝트'?'새 작품 제목':kind+' 이름','만들기',kind==='프로젝트'?'제목 없는 작품':'새 '+kind)
  if(name?.trim()) await openNode(await api('new',{kind,title:name,id:kind==='프로젝트'?null:current.id}))
}
bind('project',()=>create('프로젝트'))
$('start').onclick=$('project').onclick
$('projects').onchange=run(()=>openNode(+$('projects').value))
bind('add',()=>create($('kind').value))
bind('remove',async()=>{
  if(await ask('「'+current.title+'」 및 모든 하위 항목과 버전(작품 삭제 시 전체 설정 포함)을 영구 삭제할까요?','영구 삭제')){
    await api('delete',current)
    await openNode(current.parent)
  }
})
// Keep editor undo scoped to one document, including programmatic edits.
const editorHistory=(()=>{
  let stack=[],pos=0,last=0,group=''
  const capture=()=>({text:body.value,start:body.selectionStart,end:body.selectionEnd,scroll:body.scrollTop})
  function reset(){stack=[capture()];pos=0;last=0;group=''}
  function record(type){
    const time=Date.now(),state=capture()
    if(stack[pos]?.text===state.text)return
    stack.length=pos+1
    if(pos&&type&&group===type&&time-last<750&&['insertText','deleteContentBackward','insertCompositionText'].includes(type)){
      stack[pos]=state
    }else{
      stack.push(state)
      pos++
      if(stack.length>Math.max(3,Math.min(100,Math.floor(4000000/Math.max(1,state.text.length))))){stack.shift();pos--}
    }
    last=time
    group=type
  }
  function move(delta){
    const state=stack[pos+delta]
    if(!state||busy)return
    pos+=delta
    last=0
    body.value=state.text
    body.focus()
    body.setSelectionRange(state.start,state.end)
    body.scrollTop=state.scroll
    edited()
  }
  function replace(a,b,text){
    stack[pos]=capture()
    body.setRangeText(text,a,b,'end')
    record('')
    edited()
  }
  body.onbeforeinput=e=>{
    if(e.inputType==='historyUndo'||e.inputType==='historyRedo'){
      e.preventDefault()
      move(e.inputType==='historyUndo'?-1:1)
    }
  }
  body.onkeydown=e=>{
    if((e.metaKey||e.ctrlKey)&&['z','y'].includes(e.key.toLowerCase())&&!e.isComposing){
      e.preventDefault()
      move(e.shiftKey||e.key.toLowerCase()==='y'?1:-1)
    }
  }
  body.oninput=e=>{record(e.inputType);edited(e)}
  $('undo').onclick=()=>move(-1)
  $('redo').onclick=()=>move(1)
  return {reset,replace}
})()
title.oninput=edited
window.onbeforeunload=e=>{if(dirty||saving||document.querySelector('#record[open][data-modified=yes]')||production.unsaved()){e.preventDefault();e.returnValue=''}}
document.onvisibilitychange=()=>{if(document.hidden)flush().catch(report)}
async function versions(){
  const list=await api('versions',current)
  $('history').replaceChildren()
  for(const v of list) button('history',new Date(v.saved.replace(' ','T')+'Z').toLocaleString()+' · '+v.title,async()=>{
    await production.compare(list,v.id)
  })
}
$('close').onclick=()=>dialog.close()
bind('snapshot',async()=>{await api('snapshot',current);await versions()})

const term=()=>$('query').value
function matches(q){
  if(!q)return []
  const literal=q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
  return [...body.value.matchAll(new RegExp(literal,'giu'))]
}
function findNext(){
  const found=matches(term())
  if(!found.length){$('status').textContent='본문에 일치하는 내용이 없습니다.';return}
  const next=found.find(m=>m.index>=body.selectionEnd)||found[0]
  body.focus()
  body.setSelectionRange(next.index,next.index+next[0].length)
  body.blur()
  body.focus()
  $('status').textContent=(found.indexOf(next)+1)+' / '+found.length+'회 일치'
}
$('next').onclick=findNext
$('query').oninput=()=>$('results').replaceChildren()
$('query').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('search').click()}
bind('search',async()=>{
  const q=term()
  if(!q)return
  const hits=await api('search',{id:root,q})
  if(q!==term())return
  $('results').textContent=hits.length+'개 항목'
  for(const h of hits)button('results',h.title+' · '+h.excerpt,async()=>{
    await openNode(h.id,true)
    if(matches(q).length){body.readOnly=false;findNext()}
    else title.select()
  })
})
for(const id of ['replace','all']) $(id).onclick=async()=>{
  const q=term(),r=$('replacement').value
  if(!q||busy)return
  const hits=matches(q)
  if(id==='all'){
    if(!hits.length)return findNext()
    if(!await ask('현재 글의 '+hits.length+'곳을 바꿀까요? 영어 대소문자는 구분하지 않습니다.','모두 바꾸기'))return
    let end=0,next=''
    for(const m of hits){next+=body.value.slice(end,m.index)+r;end=m.index+m[0].length}
    editorHistory.replace(0,body.value.length,next+body.value.slice(end))
  }else{
    const hit=hits.find(m=>m.index===body.selectionStart&&m.index+m[0].length===body.selectionEnd)
    if(!hit)return findNext()
    editorHistory.replace(body.selectionStart,body.selectionEnd,r)
  }
  body.focus()
}
bind('bookReplace',async()=>{
  const req={project:root,q:term(),replacement:$('replacement').value}
  const preview=await api('replace-preview',req)
  if(!preview.length){$('results').textContent='바뀌는 본문이 없습니다.';return}
  const box=$('batch')
  $('changeSummary').textContent='「'+req.q+'」 → '+(req.replacement?'「'+req.replacement+'」':'삭제')+' · '+preview.length+'개 항목, '+preview.reduce((n,x)=>n+x.count,0)+'곳. 작품과 폴더의 본문도 포함합니다. 제목과 설정은 유지합니다.'
  $('changeList').replaceChildren()
  for(const item of preview){
    const line=document.createElement('p')
    line.textContent=item.title+' · '+item.count+'곳 · '+item.excerpt
    $('changeList').append(line)
  }
  box.returnValue=''
  box.showModal()
  await new Promise(resolve=>box.onclose=resolve)
  if(box.returnValue!=='apply')return
  await api('replace-apply',{...req,preview})
  await openNode(current.id)
  $('status').textContent=preview.length+'개 항목 변경 완료'
})
$('load').onclick=()=>$('file').click()
$('file').onchange=run(async()=>{
  const f=$('file').files[0]
  $('file').value=''
  if(!f)return
  const text=/\.docx$/i.test(f.name)?await api('import',f):await f.text()
  await openNode(await api('new',{id:current.id,title:f.name.replace(/\.[^.]+$/,''),kind:'회차',body:text.replace(/\r\n?/g,'\n')}))
  writerAI.saved()
})
bind('download',async()=>{
  const ext=$('format').value.toLowerCase()
  const a=document.createElement('a')
  a.href=URL.createObjectURL(ext==='docx'?await api('export',current):new Blob([current.body],{type:'text/plain;charset=utf-8'}))
  a.download=current.title+'.'+ext
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
})
for(const n of [14,16,18,20,22,24,28,32])$('size').add(new Option(n+'px'))
for(const n of [1.4,1.6,1.8,2,2.2,2.5])$('line').add(new Option('↕ '+n,n))
for(const [id,prop,def] of [['font','fontFamily','serif'],['size','fontSize','18px'],['line','lineHeight','2']]){
  $(id).value=localStorage[id]||def
  $(id).onchange=()=>body.style[prop]=localStorage[id]=$(id).value
  $(id).onchange()
}
for(const [id,cls] of Object.entries({theme:'dark',left:'hideL',right:'hideR',focusMode:'focus'})){
  if(localStorage[cls]==='true')document.body.classList.add(cls)
  $(id).onclick=()=>{
    if(matchMedia('(max-width:740px)').matches&&['left','right'].includes(id)){
      document.body.classList.remove('focus',cls,id==='left'?'drawerR':'drawerL')
      document.body.classList.toggle(id==='left'?'drawerL':'drawerR')
      return
    }
    localStorage[cls]=document.body.classList.toggle(cls)
  }
}
document.querySelectorAll('.grip').forEach((el,i)=>{
  const prop=i?'--r':'--l'
  if(localStorage[prop])document.body.style.setProperty(prop,localStorage[prop])
  el.onpointerdown=e=>{
    el.setPointerCapture(e.pointerId)
    el.onpointermove=ev=>document.body.style.setProperty(i?'--r':'--l',
      Math.max(180,Math.min(innerWidth*.32,i?innerWidth-ev.clientX:ev.clientX))+'px')
  }
  el.onlostpointercapture=()=>{el.onpointermove=null;localStorage[prop]=document.body.style.getPropertyValue(prop)}
})
window.addEventListener('DOMContentLoaded',run(()=>openNode(+localStorage.last)))

document.addEventListener('click',e=>{
  if(e.target.closest('header'))return
  if(e.target.closest('article,nav button,aside button'))document.body.classList.remove('drawerL','drawerR')
})
document.addEventListener('keydown',e=>{
  if(e.key==='Escape')document.body.classList.remove('drawerL','drawerR')
})
