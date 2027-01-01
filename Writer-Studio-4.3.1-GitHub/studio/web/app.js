'use strict'
if(document.documentElement.dataset.user&&location.search.startsWith('?signed='))history.replaceState(null,'','/')
const $ = id => document.getElementById(id)
const body = $('body'), title = $('title'), dialog = document.querySelector('dialog')
let current, nodes, root, dirty=false, first=true, timer, saving, busy=false

async function api(name, data={}) {
  if(name.startsWith('ai-') && document.documentElement.lang==='en') data={...data,language:'en'}
  const response=await fetch('/'+name,{method:'POST',headers:{'X-Studio':'1','X-Account':document.documentElement.dataset.user||''},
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
  if(document.body.classList.contains('planning')&&!document.body.classList.contains('atHome'))alert(error.message)
  if(document.body.classList.contains('atHome'))$('bookList').textContent='불러오기 실패 · '+error.message.slice(0,160)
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
  if(!current){await studio.load();$('path').textContent='';await shelf.show();return}
  title.value=current.title
  body.value=current.body
  body.setSelectionRange(0,0)
  body.scrollTop=0
  editorHistory.reset()
  first=true
  count()
  await studio.load()
  await versions()
  shelf.enter(root,current.id);await window.shellLoad(root)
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
async function create(kind,seed){
  if(kind==='프로젝트'){
    const book=await window.newBookDetails(seed)
    if(!book)return
    const node=await api('new',{kind,title:book.title,id:null})
    try{
      await api('prod-put',{node,kind:'layout',revision:0,value:book.value})
    }catch(e){
      await openNode(node)
      window.layoutSettings()
      alert('작품이 생성됐지만 장르 저장에 실패했습니다. 작품별 기능에서 다시 선택해 주세요. '+e.message)
      return
    }
    await openNode(node)
    if(book.opening&&current?.id===node&&!body.value){
      body.value=book.opening
      body.dispatchEvent(new Event('input'))
      await flush()
      body.focus()
    }
    return
  }
  const name=await ask(kind+' 이름','만들기',WSLocale.t('새 '+kind))
  if(name?.trim())await openNode(await api('new',{kind,title:name,id:current.id}))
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
window.onbeforeunload=e=>{if(dirty||saving||document.querySelector('#record[open][data-modified=yes]')||window.worldDirty?.()||production.unsaved()){e.preventDefault();e.returnValue=''}}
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
const fontGroups={
 '바탕 · 명조':{'고운바탕':'Gowun Batang','나눔명조':'Nanum Myeongjo','본명조':'Noto Serif KR','송명':'Song Myung','함렛':'Hahmlet'},
 '고딕 · 돋움':{'고운돋움':'Gowun Dodum','나눔고딕':'Nanum Gothic','본고딕':'Noto Sans KR','나눔고딕코딩':'Nanum Gothic Coding','해바라기':'Sunflower'},
 '손글씨':{'나눔펜':'Nanum Pen Script','나눔손글씨 붓':'Nanum Brush Script','개구쟁이':'Gaegu','하이멜로디':'Hi Melody','연성':'Yeon Sung','싱글데이':'Single Day'},
 '개성 있는 글씨':{'도현':'Do Hyeon','주아':'Jua','검은고딕':'Black Han Sans','구기':'Gugi','기랑해랑':'Kirang Haerang','스타일리시':'Stylish'}
}
const baseFonts=document.createElement('optgroup')
baseFonts.label='기기 기본'
baseFonts.append(...$('font').children)
$('font').append(baseFonts)
for(const [label,faces] of Object.entries(fontGroups)){
  const group=document.createElement('optgroup')
  group.label=label
  for(const [name,family] of Object.entries(faces)){
    const option=new Option(name,'"WS '+family+'", '+(label==='바탕 · 명조'?'serif':'sans-serif'))
    option.dataset.family=family
    group.append(option)
  }
  $('font').append(group)
}
for(let n=12;n<=36;n++)$('size').add(new Option(n+'px'))
for(let n=12;n<=30;n++)$('line').add(new Option('↕ '+n/10,n/10))
const editorPrefs=[
 ['font','fontFamily','serif'],['size','fontSize','18px'],['line','lineHeight','2'],
 ['tracking','letterSpacing','0em'],['pageWidth','width','820px']
]
function editorStyle(){
  const paper=body.closest('.paper')
  for(const [id,prop] of editorPrefs){
    const value=$(id).value
    if(id==='pageWidth')paper.style.width='min(100%, '+value+')'
    else body.style[prop]=value
    localStorage[id]=value
  }
}
for(const [id,,def] of editorPrefs){
  $(id).value=localStorage[id]||def
  if(!$(id).value)$(id).value=def
  $(id).onchange=editorStyle
}
editorStyle()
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
window.addEventListener('DOMContentLoaded',run(()=>shelf.show()))

document.addEventListener('click',e=>{
  if(e.target.closest('header'))return
  if(e.target.closest('article,nav button,aside button'))document.body.classList.remove('drawerL','drawerR')
})
document.addEventListener('keydown',e=>{
  if(e.key==='Escape')document.body.classList.remove('drawerL','drawerR')
})

// The library only requests titles and counts. Manuscript text stays in the editor.
const shelf=(()=>{
  let books=[],ready=false,featured
  const key=id=>'studio.visit.'+(document.documentElement.dataset.user||'local')+'.'+id
  const visit=id=>{
    try{return JSON.parse(localStorage.getItem(key(id)))||{}}catch{return {}}
  }
  const format=n=>n.toLocaleString('ko-KR')
  const stats=b=>[b.episodes+'회차',b.scenes?b.scenes+'장면':'',format(b.chars)+'자'].filter(Boolean).join('   ·   ')
  const action=fn=>run(async()=>{await fn()})
  function enter(id,node){
    localStorage.setItem(key(id),JSON.stringify({node,at:Date.now()}))
    document.body.classList.remove('atHome','drawerL','drawerR')
    window.scrollTo(0,0)
  }
  async function open(b){
    if(!b){await create('프로젝트');return}
    const tree=await api('tree')
    const lookup=new Map(tree.map(n=>[n.id,n]))
    const saved=visit(b.id).node
    let n=lookup.get(saved)
    while(n?.parent)n=lookup.get(n.parent)
    if(!lookup.has(b.id)){await show();return}
    await openNode(n?.id===b.id?saved:b.id)
  }
  function render(){
    const term=$('bookSearch').value.trim().toLocaleLowerCase()
    const sort=$('bookSort').value
    const shown=books.filter(b=>b.title.toLocaleLowerCase().includes(term))
    if(sort==='title')shown.sort((a,b)=>a.title.localeCompare(b.title,'ko',{numeric:true}))
    if(sort==='length')shown.sort((a,b)=>b.chars-a.chars)
    const list=$('bookList')
    shelfArt.reset()
    list.replaceChildren()
    $('shelfCount').textContent=String(shown.length).padStart(2,'0')
    for(const b of shown){
      const item=document.createElement('button')
      item.className='bookLine'
      item.innerHTML='<i class="binding" aria-hidden="true"></i><span class="bookName"></span><span class="bookInfo"></span><span class="lastRead"></span><svg class="si"><use href="#arrowIcon"/></svg>'
      const cover=item.querySelector('.binding')
      shelfArt.cover(cover,b)
      const title=document.createElement('strong')
      title.translate=false
      title.textContent=b.title
      cover.append(title)
      const name=item.querySelector('.bookName')
      name.textContent=b.title
      if(b.genre){
        const tag=document.createElement('small')
        tag.className='bookGenre';tag.textContent=b.genre
        item.querySelector('.bookInfo').prepend(tag)
      }
      item.querySelector('.bookInfo').append(stats(b))
      const at=visit(b.id).at
      item.querySelector('.lastRead').textContent=at?new Date(at).toLocaleDateString('ko-KR',{year:'numeric',month:'2-digit',day:'2-digit'})+' 열람':'첫 열람 전'
      item.onclick=action(()=>open(b))
      const tile=document.createElement('div')
      tile.className='bookTile'
      const edit=document.createElement('button')
      edit.className='coverEdit'
      edit.textContent='표지 편집'
      edit.onclick=()=>shelfArt.edit(b,render)
      tile.append(item,edit)
      list.append(tile)
    }
    if(shown.length&&!term){
      const add=document.createElement('button')
      add.className='bookAdd'
      add.textContent='새 작품'
      add.onclick=$('newBook').onclick
      list.append(add)
    }
    if(!shown.length){
      const b=document.createElement('button')
      b.className='blankBook'
      b.textContent=term?'일치하는 작품이 없습니다.  검색 지우기 ×':'＋ 첫 작품 만들기'
      b.onclick=term?()=>{$('bookSearch').value='';render()}:$('newBook').onclick
      list.append(b)
    }
  }
  async function show(){
    $('ideaGrid').dispatchEvent(new Event('shelfopen'))
    document.body.classList.add('atHome')
    document.body.classList.remove('drawerL','drawerR')
    window.scrollTo(0,0)
    const now=new Date()
    $('weekDay').textContent=now.toLocaleDateString('en-US',{weekday:'long'}).toUpperCase()
    $('today').textContent=now.toLocaleDateString('ko-KR',{year:'numeric',month:'2-digit',day:'2-digit'})
    if(!ready){landscape();ready=true}
    $('bookList').innerHTML='<i class="loadingBooks" aria-hidden="true"></i>'
    books=await api('prod-shelf',{genres:true,covers:true})
    books.sort((a,b)=>(visit(b.id).at||0)-(visit(a.id).at||0))
    featured=books[0]
    $('spotLabel').textContent=featured?(visit(featured.id).at?'최근 열람한 작품':'서재에서 꺼낸 작품'):'새 원고'
    $('spotTitle').textContent=featured?.title||'첫 이야기를 시작하세요'
    $('spotTitle').title=featured?.title||''
    $('spotDetails').textContent=featured?stats(featured):'작품 제목을 정하고 첫 문장을 써 보세요.'
    $('resumeBook').querySelector('span').textContent=featured?'이어 쓰기':'새 작품 만들기'
    $('resumeBook').disabled=false
    $('bookSearch').value=''
    render()
  }
  function view(mode){
    $('bookList').classList.toggle('gallery',mode==='gallery')
    for(const b of document.querySelectorAll('[data-view]'))b.setAttribute('aria-pressed',String(b.dataset.view===mode))
    localStorage.shelfView=mode
  }
  for(const b of document.querySelectorAll('[data-view]'))b.onclick=()=>view(b.dataset.view)
  view(localStorage.shelfView==='list'?'list':'gallery')
  $('goHome').onclick=action(show)
  $('newBook').onclick=action(()=>create('프로젝트'))
  $('openDesk').onclick=$('resumeBook').onclick=action(()=>open(featured))
  $('homeBackups').onclick=()=>$('archives').click()
  $('homeTheme').onclick=()=>$('theme').click()
  $('bookSort').onchange=$('bookSearch').oninput=render
  $('goUp').onclick=()=>window.scrollTo({top:0,behavior:'smooth'})
  return {show,enter}
})()

// Keep the original landscape underneath the other prints during fades.
function landscape(){
  const first=$('valley'),hero=first.parentElement
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const labels=['산과 등대','숲','바다','은하수']
  const nav=document.createElement('div')
  nav.className='scenery';nav.setAttribute('role','group')
  nav.setAttribute('aria-label','서재 배경')
  hero.append(nav)
  let index=0,timer,paused=reduced.matches,visible=false
  function control(label,fn){
    const b=document.createElement('button')
    b.type='button';b.title=label;b.setAttribute('aria-label',label)
    b.onclick=fn;nav.append(b);return b
  }
  const scenes=labels.map((label,i)=>{
    const canvas=i?first.cloneNode(false):first
    if(i){canvas.removeAttribute('id');first.before(canvas)}
    canvas.className='shelfScene'
    const button=control(label+' 보기',()=>{show(i);schedule()})
    return {canvas,button,drawn:false}
  })
  const play=control('자동 전환',()=>{paused=!paused;schedule()})
  function draw(i){
    const scene=scenes[i]
    if(scene.drawn)return
    paintLandscape(scene.canvas,i)
    scene.drawn=true
  }
  function show(next){
    draw(next)
    index=next
    nav.dataset.position="0"+(index+1)+" / 04"
    scenes.forEach(({canvas,button},i)=>{
      canvas.classList.toggle('currentScene',i===index)
      button.setAttribute('aria-pressed',String(i===index))
    })
  }
  function schedule(){
    clearInterval(timer)
    play.textContent=paused?'▶':'Ⅱ'
    play.title=paused?'자동 전환 시작':'자동 전환 일시정지'
    play.setAttribute('aria-label',play.title)
    if(visible&&!document.hidden&&!paused){
      timer=setInterval(()=>show((index+1)%scenes.length),6000)
    }
  }
  show(0);schedule()
  const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;schedule()})
  observer.observe(hero)
  document.addEventListener('visibilitychange',schedule)
  reduced.addEventListener('change',()=>{paused=reduced.matches;schedule()})
}

function paintLandscape(canvas,scene){
  const ctx=canvas.getContext('2d',{alpha:false})
  const W=canvas.width,H=canvas.height
  let seed=1109
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const jitter=n=>(rand()-.5)*n
  const fill=(color,x,y,w,h)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h)}
  function polygon(color,points){
    ctx.beginPath()
    for(const [x,y] of points)ctx.lineTo(x,y)
    ctx.closePath();ctx.fillStyle=color;ctx.fill()
  }
  function wash(y,end,colors){
    const g=ctx.createLinearGradient(0,y,0,end)
    colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c))
    return g
  }
  function pine(x,y,h,col){
    const lean=jitter(.044)*h
    fill(col,x-h*.007,y-h,h*.014,h)
    for(let j=0;j<14;j++){
      const z=(j+1)/16,yy=y-h+h*z,xx=x+lean*(1-z)
      const w=h*(.07+.08*rand())*Math.pow(z,.75)
      for(const dir of [-1,1]){
        const branch=[[xx,yy-h*.12]]
        for(let k=1;k<=6;k++){
          branch.push([xx+dir*w*k/6,yy+h*(k*.015+rand()*.043)])
          branch.push([xx+dir*w*(k-.7)/6,yy+h*(k*.015-.032)])
        }
        branch.push([xx,yy+h*.12])
        polygon(col,branch)
      }
    }
  }
  function ridge(anchors,rough,c1,c2,bottom,forest=0){
    const points=[]
    function segment(x,y,b,v){
      if(b-x<=2){points.push([x,y]);return}
      const mid=(x+b)/2,m=(y+v)/2+jitter(rough*Math.pow(b-x,.65))
      segment(x,y,mid,m);segment(mid,m,b,v)
    }
    for(let i=1;i<anchors.length;i++)segment(...anchors[i-1],...anchors[i])
    points.push(anchors.at(-1))
    polygon(wash(Math.min(...anchors.map(a=>a[1])),bottom,[c1,c2]),[...points,[W,bottom],[0,bottom]])
    for(const [x,y] of points){
      if(y>=bottom-2)continue
      const d=Math.min(rand()*105,bottom-y)
      polygon(rand()<.5?'#fff4d614':'#1a211d14',[[x,y],[x+rand()*4,y+3],[x-d*.45,y+d]])
      if(forest&&rand()<.32)pine(x,y+3,forest*(.15+rand()**3),c1)
    }
  }
  function disc(x,y,r,c){
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=c;ctx.fill()
  }
  function glow(x,y,r,c){
    const light=ctx.createRadialGradient(x,y,0,x,y,r)
    light.addColorStop(0,c);light.addColorStop(1,'transparent')
    fill(light,x-r,y-r,2*r,2*r)
  }
  function forest(){
    fill(wash(0,H,['#aac1ac','#f5e7b9','#849e80']),0,0,W,H)
    glow(1550,210,380,'#fff5cc')
    disc(1550,209,88,'#fff6d6')
    for(let j=0;j<5;j++){
      const color=['#afbb94','#859e80','#527965','#2b574b','#163c34'][j]
      const level=336+j*64
      for(let x=0;x<W;x+=12+rand()*34){
        const slope=Math.min(1,Math.abs(x-1510)/560)
        const y=level-95*slope+12*Math.sin(x/140)
        pine(x,y,(32+rand()*124+j*48)*(slope+.22),color)
      }
      fill(wash(level-130,level+80,['#e7efcb00','#e7efcb77','#c9dbb2a0','#c9dbb200']),0,level-130,W,210)
    }
    for(let i=0;i<18;i++){
      const dx=jitter(500)
      polygon('#ffffd91a',[[1560+dx,0],[1200+dx*1.55,H],[1060+dx*1.55,H]])
    }
    ridge([[0,240],[850,320],[1150,505],[1470,558],[1660,535],[1960,408],[W,380]],.85,'#254d3e','#112c27',690,24)
    // A winding path through the clearing.
    ctx.fillStyle=wash(550,660,['#e1d19d','#c9b37d','#99794f'])
    ctx.fill(new Path2D('M1490 550 C1465 557 1370 567 1410 589 C1448 609 1558 609 1390 666 L1615 666 C1650 602 1468 598 1458 580 C1450 569 1514 563 1542 552 Q1513 546 1490 550Z'))
    for(const [x,y,h] of [[905,520,670],[1100,570,560],[1230,580,410],[1780,575,475],[1910,515,640],[2050,530,720],[1666,555,202]])pine(x,y,h,'#12322a')
    ridge([[0,410],[850,480],[1230,585],[1430,675],[1660,655],[1830,538],[W,442]],1,'#102b24','#0e211c',700,36)
    for(let i=0;i<115;i++){
      const x=880+rand()*1160,y=350+rand()*295
      disc(x,y,rand()*2.4,'#ffeb93cc')
      if(i%5===0)glow(x,y,14,'#ffdb7955')
    }
  }
  function ocean(){
    fill(wash(0,370,['#729daf','#f4c49d','#ffdfb2']),0,0,W,H)
    disc(1500,248,98,'#fff1c6')
    for(let i=0;i<90;i++){
      const x=rand()*W,y=rand()*275
      polygon('#ffeed455',[[x,y],[x+rand()*160,y-6],[x+200+rand()*230,y+1]])
    }
    ridge([[0,310],[960,281],[1170,320],[1330,352],[1620,370],[1860,322],[2010,263],[W,244]],.76,'#696f7b','#d3abab',365)
    fill(wash(356,H,['#95b0ae','#397586','#133950']),0,356,W,H-356)
    for(let i=0;i<6000;i++){
      const x=rand()*W,y=rand()*305,w=(1+y/85)*rand()*29
      const color=Math.abs(x-1490)<rand()*(75+y*.56)?'#ffe2afca':rand()<.46?'#d2eee858':'#0a354c4d'
      polygon(color,[[x,y+356],[x+w*.46,y+354-y*.005],[x+w,y+356]])
    }
    const ink='#263744'
    polygon(ink,[[1620,468],[1756,462],[1730,483],[1640,485]])
    fill(ink,1682,290,4,181)
    polygon('#fff3d2',[[1676,295],[1676,455],[1612,455],[1633,415]])
    polygon('#c95836',[[1690,317],[1750,450],[1690,454]])
    for(let i=0;i<85;i++)fill(i%2?ink:'#f1b386aa',1680+jitter(84),485+rand()*70,rand()*33,1.6)
    ctx.save();ctx.beginPath();ctx.rect(0,0,1390,H);ctx.clip()
    ridge([[0,200],[750,235],[922,347],[1060,368],[1120,461],[1270,495],[1320,546],[1390,565]],1.5,'#214655','#183344',565)
    ctx.restore()
    ridge([[0,370],[940,460],[1010,558],[1220,604],[1350,701],[1750,685],[2010,565],[W,446]],1.4,'#132d37','#101f27',730)
    for(let i=0;i<7;i++){
      const x=1150+i*34,y=174+Math.abs(i-3)*13+jitter(24)
      polygon(ink,[[x-17,y-7],[x,y],[x+18,y-9],[x,y+5]])
    }
  }
  function galaxy(){
    fill(wash(0,H,['#0d1836','#273c67','#8c7090','#f2b296']),0,0,W,H)
    ctx.globalCompositeOperation='screen'
    const scatter=()=>rand()+rand()+rand()-1.5
    for(let i=0;i<3400;i++){
      const x=870+rand()*1200,y=300-(x-1480)*.72+scatter()*175
      glow(x,y,6+rand()*60,i%3?'#95b5ff08':'#ffbaad0b')
    }
    for(let i=0;i<15500;i++){
      const x=rand()*W,y=i%3?300-(x-1480)*.72+scatter()*215:rand()*H
      const r=.2+rand()**6*1.2
      disc(x,y,r,i%5?'#e0eaff9c':'#ffdfaab8')
      if(i%210===0){
        glow(x,y,16,'#ffdda577')
        polygon('#fff6da',[[x,y-8],[x+1,y-1],[x+6,y],[x+1,y+1],[x,y+8],[x-1,y+1],[x-6,y],[x-1,y-1]])
      }
    }
    ctx.globalCompositeOperation='source-over'
    for(let i=0;i<130;i++){
      const x=900+rand()*1150
      glow(x,316-(x-1480)*.72+24*Math.sin(x/66)+scatter()*40,30+rand()*40,'#241c411c')
    }
    // Keep the moon in the mobile crop, clear of the main star band.
    glow(1740,225,187,'#fff1ce53')
    glow(1740,225,105,'#ffedcb8c')
    disc(1740,225,63,wash(162,288,['#fffef0','#fff1cf','#efdcb9']))
    ctx.save()
    ctx.clip()
    for(const [x,y,r] of [[1714,209,19],[1737,224,10],[1759,198,16],[1711,244,14],[1745,263,7],[1783,230,8]]){
      disc(x,y,r,'#b4a18c22')
      glow(x-4,y,r*1.7,'#c1ab9125')
    }
    ctx.restore()
    ridge([[0,230],[950,386],[1190,263],[1340,390],[1550,483],[1740,349],[1830,395],[1990,277],[W,345]],1.55,'#393d63','#a48091',520)
    ridge([[0,180],[950,268],[1260,419],[1510,505],[1670,462],[1920,351],[W,305]],1.25,'#202740','#443b56',529,18)
    fill(wash(522,H,['#a08195','#373453','#181d39']),0,522,W,H-522)
    for(let i=0;i<1800;i++)fill('#fff1c55e',rand()*W,522+rand()*138,rand()*24,1)
    ridge([[0,120],[920,400],[1200,551],[1510,700],[1740,591],[1890,507],[W,407]],.9,'#0f182a','#080e1b',730,58)
    for(const x of [890,1000,1120,1880,1970,2040,2130])pine(x,550,170+rand()*220,'#0d1527')
  }
  function valley(){
    const sun=1518
    fill(wash(0,470,['#efdfbf','#f8e8c9','#e4ccae']),0,0,W,H)
    ctx.beginPath();ctx.arc(sun,215,151,0,Math.PI*2);ctx.fillStyle='#e35528';ctx.fill()
    for(let i=0;i<100;i++){
      const x=rand()*W,y=45+rand()*300,w=20+rand()*250
      polygon('rgba(255,244,215,.24)',[[x,y],[x+w*.65,y-rand()*4],[x+w,y+1]])
    }
    ridge([[0,50],[850,140],[1080,248],[1310,165],[1450,270],[1560,294],[1770,164],[1900,216],[2100,115],[W,130]],1.4,'#ab9f89','#f3e3c7',460)
    ridge([[0,50],[890,305],[1100,233],[1360,332],[1440,353],[1570,308],[1810,272],[2060,148],[W,110]],1.5,'#756f60','#e1d2b8',460)
    ridge([[0,28],[570,126],[860,192],[1190,372],[1430,415],[1680,358],[1920,255],[W,213]],1.2,'#454841','#bfb69c',466,15)
    fill(wash(460,H,['#eddaba','#aca58e','#77796c']),0,460,W,200)
    for(let i=0;i<3200;i++){
      const x=rand()*W,y=460+rand()*202
      fill(Math.abs(x-sun)<rand()*(y-420)*.83?'#eed3a4bb':rand()<.5?'#292e3020':'#fff6cb60',x,y,rand()*44,rand()*1.8)
    }
    ridge([[0,80],[480,160],[800,255],[1050,370],[1230,434],[1320,458],[1420,464],[W,464]],1.15,'#343833','#767565',465,32)
    const ink='#292e2a'
    ridge([[0,496],[1500,496],[1670,470],[1810,395],[1950,390],[W,234]],1.3,ink,'#525449',496,30)
    // The beacon on the eastern headland.
    const x=1790,y=424
    polygon(ink,[[x-17,y],[x-10,y-115],[x+10,y-115],[x+18,y]])
    fill(ink,x-16,y-116,32,6);fill(ink,x-10,y-137,20,23)
    fill('#ffe2a1',x-7,y-134,14,15);fill(ink,x-1,y-134,2,15)
    polygon(ink,[[x-16,y-137],[x,y-150],[x+16,y-137]])
    fill(ink,x-1,y-163,2,20)
    fill('#d6bd84',x-5,y-90,4,10)
    for(let i=0;i<75;i++)fill('#383a34a0',1800+jitter(42),496+rand()*82,rand()*16,1.3)
    ridge([[0,12],[320,54],[680,240],[930,403],[1100,511],[1300,548],[1390,564],[W,564]],1,'#202520','#383d34',565,60)
    const dark='#161b18'
    ridge([[0,40],[250,128],[710,430],[980,560],[1470,700],[1670,675],[1950,515],[W,405]],1.1,dark,'#101411',710,76)
    for(const [px,py,ph] of [[890,562,294],[771,493,269],[964,605,212],[1090,636,155],[1940,569,206],[2030,572,347],[2110,510,460],[1840,633,130]])pine(px,py,ph,dark)
    for(let i=0;i<9;i++){
      const x=1125+i*30+jitter(21),y=100+Math.abs(i-4)*11+jitter(40),w=8+rand()*10
      ctx.beginPath();ctx.moveTo(x-w,y-5);ctx.quadraticCurveTo(x-3,y-5,x,y);ctx.quadraticCurveTo(x+6,y-8,x+w,y-7);ctx.quadraticCurveTo(x+4,y-4,x,y+3);ctx.fillStyle='#262724';ctx.fill()
    }
  }
  const render=[valley,forest,ocean,galaxy]
  render[scene]()
  const shade=ctx.createLinearGradient(0,0,1220,0)
  shade.addColorStop(0,'#101512');shade.addColorStop(.4,'#171c19e0');shade.addColorStop(1,'#21251f00')
  fill(shade,0,0,W,H)
  const img=ctx.getImageData(0,0,W,H),data=img.data
  for(let i=0;i<data.length;i+=4){
    const v=jitter(26)
    data[i]+=v;data[i+1]+=v;data[i+2]+=v
  }
  ctx.putImageData(img,0,0)
}

window.addEventListener('pageshow',e=>{if(e.persisted&&document.documentElement.dataset.cloud)location.reload()})

;(()=>{
 const prompts=[
  ["정통 판타지", "숲이 빌려준 문", "백 년에 한 번 숲에 문이 열린다. 올해는 문 너머에서 누군가 내 방을 두드린다."],
  ["추리·미스터리", "마지막 열차의 창가", "막차의 빈 좌석을 찍었다. 사진 속 유리창에는 실종된 언니가 내 옆에 앉아 있었다."],
  ["SF", "두 번째 일출", "달이 둘인 행성에서 첫 일출을 보았다. 두 번째 해가 뜨자 지구에서 보낸 내 조난 신호가 도착했다."],
  ["로맨스", "수요일의 우산", "비 오는 수요일마다 정류장에 우산이 한 자루 놓여 있다. 오늘은 손잡이에 영화표 두 장이 묶여 있었다."],
  ["일상·힐링", "바다 앞 우체국", "폐업을 앞둔 섬 우체국에 주소 없는 편지 백 통이 왔다. 섬 주민은 꼭 백 명이다."],
  ["공포·오컬트", "불이 켜진 집", "산속 폐가를 지날 때마다 불 켜진 창이 하나씩 늘었다. 오늘은 집에 없는 삼 층에서 불이 켜졌다."],
  ["일반 소설", "수취인 불명", "이혼 서류가 반송된 날, 그가 사는 골목 전체가 사라졌다는 걸 알았다."],
  ["일반 소설", "대타", "남의 동창회에 대신 나가는 일이 직업이 될 줄은 몰랐다."],
  ["일반 소설", "빈칸", "아버지의 이력서에서 나와 함께 살았던 십 년만 비어 있었다."],
  ["일반 소설", "대기 번호", "내 앞에 마흔 명이나 있었는데 직원은 내 이름부터 불렀다."],
  ["일반 소설", "세 번째 이사", "이삿짐을 다 풀고 나니 우리 것이 아닌 식탁이 하나 남았다."],
  ["일반 소설", "분실물 경매", "경매에 나온 가방에서 내가 열 살 때 쓴 가출 계획표가 나왔다."],
  ["로맨스", "옆집의 피아노", "벽 너머에서 내가 틀린 마디만 골라 다시 쳐 주는 사람이 있다."],
  ["로맨스", "교정 기호", "그의 고백에 빨간 펜으로 쉼표를 하나 찍고 돌려주었다."],
  ["로맨스", "합승", "폭설로 마지막 택시를 같이 탄 사람은 내일 나와 맞선을 볼 상대였다."],
  ["로맨스", "환승 시간", "헤어진 지 오 년, 공항에는 딱 여섯 시간의 연착이 남아 있었다."],
  ["로맨스", "반납일", "도서관 책 속 쪽지에 답장을 쓴 지 벌써 겨울이 세 번 지났다."],
  ["로맨스", "신랑의 친구", "부케를 받으러 갔다가 십 년 전 빌려준 목도리를 발견했다."],
  ["로맨스", "예약석", "매년 결혼기념일에 혼자 오던 손님이 올해는 내 퇴근 시간을 물었다."],
  ["로맨스", "대관 취소", "같은 옥상을 빌린 두 사람 모두 오늘 고백할 작정이었다."],
  ["로맨스", "첫차", "새벽 다섯 시마다 같이 버스를 기다리던 그가 오늘은 자전거 두 대를 끌고 왔다."],
  ["로맨스 판타지", "약혼의 가격", "약혼을 깨려면 왕자와 나 중 한 명이 진심으로 사랑에 빠져야 했다."],
  ["로맨스 판타지", "가면의 주인", "무도회가 끝나자 공작의 가면만 내게 청혼했다."],
  ["로맨스 판타지", "궁정 조향사", "황제의 마음을 돌리려 만든 향수를 근위대장이 뒤집어썼다."],
  ["로맨스 판타지", "서약의 잉크", "혼인 서약서에 거짓말을 쓰면 상대의 손등에 진심이 떠오른다."],
  ["로맨스 판타지", "겨울 궁전", "내가 웃으면 눈이 녹는다는 이유로 북부 대공은 매일 희극을 썼다."],
  ["로맨스 판타지", "용의 중매", "용에게 바친 신부가 돌아왔다. 내 맞선 상대를 데리고서."],
  ["추리·미스터리", "열쇠 수리공", "살인 현장의 자물쇠는 내가 어제 안에서만 열리게 고친 것이었다."],
  ["추리·미스터리", "박수 소리", "녹음된 박수 속에 분명 모스 부호가 섞여 있었다."],
  ["추리·미스터리", "세 번째 잔", "홀로 죽은 남자의 싱크대에는 똑같은 입술 자국이 찍힌 잔이 세 개였다."],
  ["추리·미스터리", "무명 화가", "도난당한 그림의 뒷면을 그린 그림이 미술관에 배달됐다."],
  ["추리·미스터리", "수영장", "수영장 바닥에서 발견된 수첩은 한 장도 젖지 않았다."],
  ["추리·미스터리", "열두 시 뉴스", "정오 뉴스의 목격자는 오후 두 시에 일어날 사고를 설명하고 있었다."],
  ["추리·미스터리", "사라진 한 표", "투표함을 열자 후보 세 명 모두 자기 이름을 지우고 있었다."],
  ["추리·미스터리", "밀랍 인형", "전시실 인형의 지문이 십 년 전 미제 사건의 증거와 일치했다."],
  ["추리·미스터리", "뒤집힌 지도", "실종자가 마지막으로 보낸 지도는 강줄기만 거꾸로였다."],
  ["스릴러", "정차 금지", "신호에 걸릴 때마다 뒷좌석의 전화기가 울렸다."],
  ["스릴러", "생방송", "생방송 자막에 내 집 현관 비밀번호가 한 자리씩 떴다."],
  ["스릴러", "해빙", "얼어붙은 호수 한가운데서 내 차의 비상등이 깜빡였다."],
  ["스릴러", "비상 계단", "계단을 한 층 내려갈 때마다 누군가 위에서 문을 잠갔다."],
  ["스릴러", "착신 전환", "납치범의 전화가 내 사무실 내선으로 연결됐다."],
  ["스릴러", "손목시계", "경호 대상의 시계가 거꾸로 가기 시작했다."],
  ["범죄·느와르", "장부의 끝", "보스가 죽자 조직은 장례비부터 내게 청구했다."],
  ["범죄·느와르", "야간 세탁", "핏자국보다 지우기 힘든 건 안주머니에 수놓인 경찰의 이름이었다."],
  ["범죄·느와르", "막판 거래", "가짜 돈을 넘겼는데 상대는 진짜보다 더 기뻐했다."],
  ["범죄·느와르", "항구의 왕", "밀수선이 항구에 닿자 선원들이 전부 경찰에 자수했다."],
  ["범죄·느와르", "오래된 빚", "내 목에 걸린 현상금을 받으러 어머니가 왔다."],
  ["범죄·느와르", "잔돈", "금고를 턴 자들은 동전 한 닢만 챙겼다."],
  ["공포·오컬트", "수면 녹음", "내가 코를 골 때마다 침대 밑에서 누군가 따라 웃었다."],
  ["공포·오컬트", "금지된 층", "엘리베이터가 멈추자 안내 방송이 내 나이를 한 살씩 깎았다."],
  ["공포·오컬트", "손님용 이불", "아무도 묵지 않은 방의 이불을 개면 안에서 온기가 샜다."],
  ["공포·오컬트", "산신제", "올해 제사상에는 내가 좋아하는 음식만 올랐다."],
  ["공포·오컬트", "벽지 아래", "벽지를 뜯자 방 안을 들여다보는 내 뒤통수가 그려져 있었다."],
  ["공포·오컬트", "공실", "빈집에 전기를 끊자 옆집 아이가 숨을 멈췄다."],
  ["공포·오컬트", "반려 식물", "화분에 물을 주자 흙 속에서 이가 돋았다."],
  ["공포·오컬트", "합창단", "지휘자가 죽은 뒤에도 우리 목소리는 그의 손을 따라갔다."],
  ["공포·오컬트", "모래 발자국", "해변의 발자국은 모두 바다에서 나와 내 텐트로 들어갔다."],
  ["SF", "빛의 유언", "태양이 남긴 마지막 메시지를 해독할 시간은 팔 분이었다."],
  ["SF", "기억 임대", "남에게 빌려준 유년기에 내가 모르는 동생이 생겼다."],
  ["SF", "항해 일지", "승무원 전원이 잠든 사이 우주선은 새 선장을 뽑았다."],
  ["SF", "산소세", "화성에서 첫 나무를 키운 죄로 탈세 혐의를 받았다."],
  ["SF", "주파수", "외계 문명의 첫 교신은 우리 동네 버스 안내 방송이었다."],
  ["SF", "고장 난 중력", "매일 오후 세 시마다 도시에서 가장 슬픈 사람만 떠오른다."],
  ["SF", "생체 시계", "동면에서 깬 나는 나를 낳은 어머니보다 서른 살이 많았다."],
  ["SF", "궤도 청소부", "우주 쓰레기 더미에서 아직 작동하는 초인종을 주웠다."],
  ["SF", "복제의 밤", "복제 인간 노조가 원본의 휴식권을 요구하며 파업했다."],
  ["디스토피아", "침묵 배급", "가난한 사람은 잠들 때도 광고를 들어야 했다."],
  ["디스토피아", "마지막 성씨", "오늘부터 성을 쓰는 사람은 모두 가족을 숨긴 죄로 잡혀간다."],
  ["디스토피아", "시민 점수", "길 잃은 아이를 도와줬더니 시민 등급이 세 단계 떨어졌다."],
  ["디스토피아", "허가된 꿈", "정부가 허락한 꿈 열두 편에 처음으로 바다가 나왔다."],
  ["디스토피아", "회색 정원", "색채 단속반에 들어간 첫날 어머니가 장미를 심었다."],
  ["디스토피아", "지정 생일", "우리 구역에서 생일을 맞을 수 있는 사람은 하루에 한 명뿐이었다."],
  ["재난·생존", "섬이 된 옥상", "물이 옥상까지 차오르자 우리는 물탱크 뚜껑을 배로 썼다."],
  ["재난·생존", "남은 전력", "병원에 남은 전기로는 수술실과 무전기 중 하나만 살릴 수 있었다."],
  ["재난·생존", "사라진 겨울", "석 달째 내리지 않는 눈을 찾으러 북쪽으로 걸었다."],
  ["재난·생존", "붉은 비", "빗물이 붉어지기 직전 동물원 문이 모두 열렸다."],
  ["재난·생존", "열세 번째 침낭", "눈사태에서 살아남은 열두 명이 열세 번째 침낭을 놓고 싸웠다."],
  ["재난·생존", "지하 상가", "붕괴 사흘째, 막힌 환풍구에서 갓 구운 빵 냄새가 났다."],
  ["역사·시대극", "사관의 먹", "임금이 내게 어제의 기록을 읽어 달라 청했다."],
  ["역사·시대극", "궁녀의 신", "왕비의 꽃신을 수선하다 밑창에서 밀서를 찾았다."],
  ["역사·시대극", "장터의 글방", "장날마다 노비들이 한 글자씩 사 갔다."],
  ["역사·시대극", "왕의 초상", "어명을 받은 화공은 왕의 흉터를 그려야 할지 망설였다."],
  ["역사·시대극", "봉수대", "왜적이 보이기도 전에 산 너머 봉화가 올랐다."],
  ["역사·시대극", "역관", "사신이 내 고향 사투리로 살려 달라고 속삭였다."],
  ["대체역사", "조선의 전차", "한양에 전차가 달린 날 가마꾼들이 파업했다."],
  ["대체역사", "바뀐 승전보", "교과서에서 패한 장군이 내 눈앞에서 이기고 있었다."],
  ["대체역사", "로마의 방송국", "황제는 결투 대신 라디오 토론을 명했다."],
  ["대체역사", "증기 거북선", "거북선의 연료를 구하러 광산으로 징집됐다."],
  ["대체역사", "신대륙의 사절", "유럽의 첫 손님은 대서양을 건너온 잉카 사절단이었다."],
  ["대체역사", "고려의 하늘", "몽골 기병의 머리 위로 고려의 비행선이 떠올랐다."],
  ["무협", "왼손 검객", "사부는 검 대신 젓가락으로 내 왼손을 시험했다."],
  ["무협", "객잔의 규칙", "이 객잔에서는 원수끼리 한 상을 써야 했다."],
  ["무협", "빈 비급", "천하제일의 비급에는 내 패배만 적혀 있었다."],
  ["무협", "독왕의 제자", "독왕의 마지막 제자는 미각을 잃은 요리사였다."],
  ["무협", "문파의 빚", "장문인이 된 첫날 빚쟁이 문파가 대문을 떼 갔다."],
  ["무협", "눈 위의 보법", "눈밭에는 발자국 하나 없이 칼집 자국만 남았다."],
  ["정통 판타지", "왕관의 무게", "왕이 거짓말할 때마다 왕관은 돌 하나만큼 무거워졌다."],
  ["정통 판타지", "마지막 용어", "용의 말을 아는 마지막 통역사가 용에게 망명을 청했다."],
  ["정통 판타지", "별을 짓는 대장장이", "아버지는 해마다 별 하나를 벼려 밤하늘에 박았다."],
  ["정통 판타지", "마법의 유통기한", "왕국을 지키던 마법이 내일 정오에 만료된다."],
  ["정통 판타지", "기사의 그림자", "전사한 기사의 그림자가 새 주인을 구하러 왔다."],
  ["정통 판타지", "바람의 항구", "하늘 배가 닻을 내리자 산이 뿌리째 들렸다."],
  ["정통 판타지", "잠든 성벽", "성벽이 잠꼬대로 적군의 이름을 불렀다."],
  ["정통 판타지", "요정의 세금", "수확철이 되자 요정들이 곡식 대신 웃음을 걷어 갔다."],
  ["정통 판타지", "겨울을 파는 상인", "사막의 왕은 겨울 한 병에 나라를 걸었다."],
  ["현대 판타지", "퇴근길 균열", "지하철 환승 통로가 마계로 이어진 지 사흘째다."],
  ["현대 판타지", "도깨비 전당포", "월세를 내려고 내 행운을 전당포에 맡겼다."],
  ["현대 판타지", "신입 산신", "내가 배정받은 산은 어제 공사로 사라졌다."],
  ["현대 판타지", "귀신 배달", "죽은 사람만 주문할 수 있는 앱에 첫 리뷰가 달렸다."],
  ["현대 판타지", "편의점 성역", "야간 근무를 시작하면 편의점 밖 시간이 멈춘다."],
  ["현대 판타지", "마녀의 민원", "구청에 빗자루 주차 위반 신고가 들어왔다."],
  ["게임 판타지", "마을 주민 7", "용사가 접속을 끊자 내 대사창에 선택지가 생겼다."],
  ["게임 판타지", "마지막 저장", "저장할 때마다 현실의 하루가 지워진다."],
  ["게임 판타지", "레벨 영", "레벨을 낮출수록 숨겨진 도시가 선명해졌다."],
  ["게임 판타지", "보스의 휴가", "최종 보스가 휴가를 떠나 내가 대타로 고용됐다."],
  ["게임 판타지", "회복의 대가", "내가 치유한 상처는 길드장의 몸에 나타났다."],
  ["게임 판타지", "튜토리얼 졸업식", "튜토리얼을 끝낸 사람에게만 게임의 진짜 가격이 보였다."],
  ["회귀·빙의·환생", "내일의 유서", "회귀할 때마다 유서에 새로운 이름이 들어갔다."],
  ["회귀·빙의·환생", "주연의 개", "소설 속으로 들어왔는데 주인공이 내게 공을 던졌다."],
  ["회귀·빙의·환생", "두 번째 장례", "눈을 뜨니 전생의 내 장례식에서 조문객을 맞고 있었다."],
  ["회귀·빙의·환생", "기억의 가격표", "환생 창구에서 단 하나의 기억만 무료라고 했다."],
  ["회귀·빙의·환생", "회귀자 가족", "열 번째 생이 되자 동생이 먼저 오늘 날짜를 물었다."],
  ["회귀·빙의·환생", "악역의 일기", "빙의한 몸의 주인이 일기로 내게 말을 걸었다."],
  ["일상·힐링", "느린 빵집", "우리 빵집은 손님이 고민을 다 얘기해야 빵이 나온다."],
  ["일상·힐링", "고양이 당번", "퇴사 다음 날 골목 고양이들이 내게 출근했다."],
  ["일상·힐링", "분실물 정원", "주인 없는 화분을 하나씩 모았더니 옥상이 정원이 됐다."],
  ["일상·힐링", "낡은 의자", "할머니가 남긴 의자를 고치러 갔다가 목공을 배웠다."],
  ["일상·힐링", "골목 영화관", "옆집 벽에 영화를 비추자 창문마다 간식이 나왔다."],
  ["일상·힐링", "혼자 먹는 저녁", "혼밥 모임의 첫 규칙은 서로 아는 척하지 않기였다."],
  ["일상·힐링", "작은 세탁소", "아버지는 손님의 주머니에서 나온 동전을 모아 풍경을 만들었다."],
  ["일상·힐링", "봄의 대필", "벚꽃이 필 때마다 동네 어르신들의 연애편지를 대신 쓴다."],
  ["일상·힐링", "마지막 버스 기사", "은퇴를 앞둔 기사는 단골 승객의 이름을 외우기 시작했다."],
  ["청춘·학원", "교실의 라디오", "점심 방송에 내 일기가 사연으로 올라왔다."],
  ["청춘·학원", "전학생의 자리", "전학생은 우리 반 모두의 별명을 알고 있었다."],
  ["청춘·학원", "졸업 사진", "졸업 사진을 찍는 날 우리는 교복을 서로 바꿔 입었다."],
  ["청춘·학원", "폐부 위기", "부원이 나뿐인 연극부에 전교생이 오디션을 신청했다."],
  ["청춘·학원", "옥상 약속", "꼴찌 둘이 옥상에서 서로의 과외 선생이 되기로 했다."],
  ["청춘·학원", "여름 방학 과제", "담임은 여름 동안 한 번쯤 제대로 실패하고 오라고 했다."],
  ["가족·드라마", "둘째의 사진", "가족 앨범에서 나만 모르는 형이 웃고 있었다."],
  ["가족·드라마", "어머니의 졸업식", "어머니와 나는 같은 날 같은 대학을 졸업한다."],
  ["가족·드라마", "유산 분배", "남매 셋에게 남겨진 유산은 낡은 여관 열쇠 하나였다."],
  ["가족·드라마", "아버지의 반찬", "기억을 잃은 아버지는 내 알레르기만 기억했다."],
  ["가족·드라마", "명절 파업", "올해 설에는 할머니가 먼저 집을 나갔다."],
  ["가족·드라마", "열 번째 생일", "딸의 생일날 헤어진 두 가족이 한 식탁에 앉았다."],
  ["스포츠", "벤치의 에이스", "결승전 아침 감독은 내게 상대 팀 유니폼을 건넸다."],
  ["스포츠", "마지막 주자", "이어달리기 마지막 주자인 내게 바통 대신 편지가 왔다."],
  ["스포츠", "무승부", "두 팀 모두 지고 싶어 하는 경기에 심판으로 섰다."],
  ["스포츠", "왼발의 약속", "은퇴한 골키퍼가 내 왼발 슛만은 막아 보겠다고 돌아왔다."],
  ["스포츠", "수영장의 겨울", "폐장을 막으려면 우리 동네에서 국가대표가 한 명 나와야 했다."],
  ["스포츠", "기록 밖의 선수", "결승선을 먼저 넘은 아이는 참가 명단에 없었다."],
  ["연예계", "대역의 박수", "주연이 돌아왔는데 관객은 내 이름을 불렀다."],
  ["연예계", "마지막 연습생", "데뷔조에서 떨어진 다섯 명이 녹음한 곡이 차트에 올랐다."],
  ["연예계", "무명의 가사", "길에서 흥얼거린 노래가 내일 발매될 신곡이라고 했다."],
  ["연예계", "카메라 밖", "관찰 예능의 유일한 대본은 가족에게만 배포됐다."],
  ["연예계", "해체 콘서트", "해체 공연에서 처음으로 팬이 한 명 생겼다."],
  ["연예계", "매니저의 하루", "잠적한 배우가 매니저인 내 이름으로 오디션에 지원했다."],
  ["직장·기업", "사라진 부서", "월요일 출근하니 우리 팀 자리만 화분으로 바뀌어 있었다."],
  ["직장·기업", "사장 면접", "신입 사원인 내가 차기 대표의 면접관이 됐다."],
  ["직장·기업", "퇴사 경매", "사직서를 낼 때마다 다른 부서에서 입찰가를 올렸다."],
  ["직장·기업", "비밀 회의", "회의록을 쓰다 보니 내가 해고될 순서였다."],
  ["직장·기업", "불량품", "공장이 버린 불량품이 정품보다 잘 팔렸다."],
  ["직장·기업", "점심시간 주주", "구내식당 아주머니가 회사의 최대 주주였다."],
  ["의학", "이름 없는 병동", "인턴 첫날, 도면에 없는 병동에서 호출이 왔다."],
  ["의학", "두 번째 소견", "환자가 내민 소견서에는 은퇴한 내 스승의 서명이 있었다."],
  ["의학", "소리의 색", "청력을 되찾은 아이가 처음 들은 소리를 파란색으로 그렸다."],
  ["의학", "당직표", "섬의 유일한 의사가 환자가 된 날 태풍이 왔다."],
  ["의학", "가운의 이름", "중환자실에서 깨어난 아버지는 나를 의사로만 알아봤다."],
  ["의학", "마지막 왕진", "폐원 전 마지막 왕진을 신청한 사람은 내 첫 환자였다."],
  ["법정", "증인의 침묵", "유일한 목격자가 증언 대신 법정 스케치를 시작했다."],
  ["법정", "피고인석의 아들", "피고인석의 아들이 내게 처음으로 존댓말을 썼다."],
  ["법정", "증거물 8호", "증거로 제출된 녹음에서 내 웃음소리가 들렸다."],
  ["법정", "배심원의 편지", "평결 직전 배심원 전원이 똑같은 질문을 적어 냈다."],
  ["법정", "상속인", "유언장에 적힌 유일한 상속인은 아직 태어나지 않았다."],
  ["법정", "국선 변호인", "내 첫 의뢰인은 나를 법대에 보내 준 사람이었다."],
  ["전쟁·밀리터리", "백기", "양쪽 참호에서 동시에 백기가 올라왔다."],
  ["전쟁·밀리터리", "휴전 방송", "휴전 소식을 전한 목소리는 포로가 된 내 동료였다."],
  ["전쟁·밀리터리", "귀향 열차", "귀향 열차에 오른 병사들은 서로 다른 나라의 군복을 입고 있었다."],
  ["전쟁·밀리터리", "군악대", "포성이 멎자 강 건너에서 우리 부대의 행진곡이 들렸다."],
  ["전쟁·밀리터리", "사진병", "종군 사진사의 마지막 필름에는 적군의 결혼식이 담겨 있었다."],
  ["전쟁·밀리터리", "지도 밖 마을", "전쟁이 끝난 지 모르는 마을에 내가 도착했다."],
  ["코미디", "퇴마 실패", "귀신을 쫓으러 온 무당이 월세를 듣고 입주를 결정했다."],
  ["코미디", "회장 선거", "동호회를 탈퇴하려고 보낸 문자가 만장일치로 당선됐다."],
  ["코미디", "스파이의 취미", "잠복근무 중 배운 뜨개질로 전국 대회에 나가게 됐다."],
  ["코미디", "대리 사과", "사과 대행 첫 의뢰인은 내게 사과해야 하는 전 남친이었다."],
  ["코미디", "용사의 면접", "세상을 구하려면 관련 경력 삼 년이 필요하단다."],
  ["코미디", "강아지의 통역사", "개가 처음 통역해 달라고 한 말은 내 욕이었다."],
  ["순문학", "소금의 무게", "아버지는 바다를 떠나며 소금을 한 줌 주머니에 넣었다."],
  ["순문학", "철거 안내문", "우리 집이 사라질 날짜가 내 생일보다 큰 글씨로 적혔다."],
  ["순문학", "낮의 달", "사랑이 끝난 날에도 낮달은 좀처럼 지지 않았다."],
  ["순문학", "비어 있는 말", "어머니가 잊어버린 단어들을 나는 영수증 뒤에 적었다."],
  ["순문학", "접힌 자리", "오래된 편지는 늘 같은 문장에서 찢어졌다."],
  ["순문학", "먼지의 계절", "빈방에 햇빛이 들자 우리가 두고 간 것들이 떠다녔다."],
  ["동화·아동", "구름 목장", "막내 구름이 울타리를 넘어 내 우산 속으로 숨었다."],
  ["동화·아동", "잃어버린 꼬리", "여우는 잠든 사이 꼬리가 혼자 여행을 떠난 걸 알았다."],
  ["동화·아동", "잠꾸러기 해님", "해님이 늦잠을 자서 수탉이 사다리를 빌리러 왔다."],
  ["동화·아동", "연필 나라", "몽당연필은 짧아질수록 더 큰 세상을 그렸다."],
  ["동화·아동", "달팽이 우체부", "달팽이는 봄에 쓴 편지를 겨울이 오기 전에 전해야 했다."],
  ["동화·아동", "별의 치과", "별 하나가 너무 반짝여서 이를 닦을 수가 없었다."],
  ["에세이·회고록", "처음 번 돈", "첫 월급으로 산 물건이 아직도 내 책상에 있다."],
  ["에세이·회고록", "돌아가는 길", "나는 가끔 집에 빨리 도착하지 않으려고 두 정거장 먼저 내린다."],
  ["에세이·회고록", "한 끼의 기억", "낯선 도시에서 먹은 국 한 그릇이 나를 어린 시절로 데려갔다."],
  ["에세이·회고록", "서툰 작별", "버리지 못한 물건을 늘어놓으니 내가 살아온 집이 보였다."],
  ["에세이·회고록", "내 이름의 소리", "처음으로 내 이름을 좋아하게 된 날의 목소리를 기억한다."],
  ["에세이·회고록", "혼자 떠난 날", "혼자 여행을 떠나고서야 내가 누구의 보폭에 맞춰 왔는지 알았다."]
 ]
 const grid=$('ideaGrid'),section=$('ideas')
 const filter=$('ideaGenre')
 for(const genre of ["일반 소설", "로맨스", "로맨스 판타지", "추리·미스터리", "스릴러", "범죄·느와르", "공포·오컬트", "SF", "디스토피아", "재난·생존", "역사·시대극", "대체역사", "무협", "정통 판타지", "현대 판타지", "게임 판타지", "회귀·빙의·환생", "일상·힐링", "청춘·학원", "가족·드라마", "스포츠", "연예계", "직장·기업", "의학", "법정", "전쟁·밀리터리", "코미디", "순문학", "동화·아동", "에세이·회고록"])filter.add(new Option(genre,genre))
 const historyKey='ws.lastIdeas'
 let last=[]
 try{last=JSON.parse(localStorage.getItem(historyKey)||'[]')}catch{}
 const artGroups=[['정통 판타지','현대 판타지','게임 판타지','무협','동화·아동'],['추리·미스터리','스릴러','범죄·느와르','직장·기업','법정'],['SF','디스토피아','대체역사','회귀·빙의·환생'],['로맨스','로맨스 판타지','청춘·학원','연예계','코미디'],['일상·힐링','에세이·회고록','일반 소설','가족·드라마','순문학','스포츠','의학'],['공포·오컬트','재난·생존','전쟁·밀리터리','역사·시대극']]
 function drawBatch(){
  const pool=prompts.filter(([g,k])=>(!filter.value||g===filter.value)&&!last.includes(k))
  for(let i=pool.length-1;i>0;i--){
   const j=Math.floor(Math.random()*(i+1))
   ;[pool[i],pool[j]]=[pool[j],pool[i]]
  }
  const result=[],used=new Set()
  for(const row of pool){
   if(!filter.value&&used.has(row[0]))continue
   result.push(row);used.add(row[0])
   if(result.length===3)break
  }
  last=result.map(row=>row[1])
  try{localStorage.setItem(historyKey,JSON.stringify(last))}catch{}
  return result
 }
 function print(canvas,i){
  canvas.width=800;canvas.height=510
  const c=canvas.getContext('2d')
  let seed=762+i
  const rand=()=>((seed=seed*16807%2147483647)/2147483647)
  const rect=(color,x,y,w,h)=>{c.fillStyle=color;c.fillRect(x,y,w,h)}
  const disc=(color,x,y,r)=>{c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill()}
  const shape=(color,d)=>{c.fillStyle=color;c.fill(new Path2D(d))}
  const grad=(a,b,y=0,end=510)=>{const g=c.createLinearGradient(0,y,0,end);g.addColorStop(0,a);g.addColorStop(1,b);return g}
  const [top,low,ink]=[['#123738','#c5d69a','#0c2627'],['#372c4b','#ff925b','#191c30'],['#151838','#b8789f','#1c1832'],['#687391','#fec6b4','#303149'],['#529bb1','#fff2cd','#174556'],['#162437','#809499','#091524'],
   ['#443354','#eb9667','#242135'],['#26152c','#fa9252','#151124'],['#162846','#ef9383','#14162c'],
   ['#cb7486','#f9c695','#482843'],['#4c99ae','#fee49c','#163845'],['#251930','#ae4c4f','#1c1625'],
   ['#63878c','#fbd782','#392932'],['#503039','#d5a167','#271c25'],['#081d39','#43adbb','#091e32'],
   ['#52172b','#ebb267','#260b22'],['#427979','#d6b283','#302d32'],['#b39b88','#ecd8a6','#211b25'],
   ['#d3c6ae','#e8cf9c','#1f373a'],['#382c47','#ffc891','#221b30'],['#101630','#584780','#27203f'],
   ['#af6070','#f5a680','#382744'],['#5f99a0','#ffe8ac','#30483b'],['#392d49','#bd695b','#161527']][i]
  rect(grad(top,low),0,0,800,510)
  const ridge=(y,col,amp=35)=>{
   c.beginPath();c.moveTo(0,510)
   for(let x=0;x<=805;x+=4)c.lineTo(x,y+amp*Math.sin(x*.011+i)+Math.sin(x*.028)*8+rand()*6)
   c.lineTo(805,510);c.fillStyle=col;c.fill()
  }
  function pine(x,y,h,col){
   rect(col,x-h*.012,y-h,h*.024,h)
   for(let j=0;j<24;j++){
    const z=y-h+h*j/30,w=h*(.02+j*.005)*(.6+rand()*.6)
    shape(col,'M'+x+' '+z+'l'+w+' '+h*.13+'l-'+w+' -'+h*.03+'l-'+w+' '+h*.03+'Z')
   }
  }
  // New panoramic illustrations share a paper grain and a limited ink palette.
  const paper='#fff0cd',gold='#ffc36d',red='#d44737'
  const line=(color,d,w=2)=>{c.strokeStyle=color;c.lineWidth=w;c.stroke(new Path2D(d))}
  const stars=()=>{for(let n=0;n<240;n++)disc(paper,rand()*800,rand()*325,rand()*1.7)}
  const birds=(x,y)=>{for(let j=0;j<5;j++)line(ink,'M'+(x+j*34)+' '+(y+rand()*39)+'q8 -2 13 6q5 -11 15 -9',2)}
  function city(y){
   for(let j=0;j<3;j++)for(let x=-10;x<810;){
    const h=y+100*j+rand()*138,w=23+rand()*62
    c.globalAlpha=.45+.25*j;rect(ink,x,h,w,510-h);c.globalAlpha=1
    for(let u=x+7;u<x+w-6;u+=12)for(let v=h+12;v<485;v+=18)if(rand()<.21)rect(rand()<.5?gold:paper,u,v,5,8)
    x+=w+2
   }
  }
  function sea(y){
   rect(grad(low,ink,y,510),0,y,800,510-y)
   for(let n=0;n<900;n++)rect('#fff5cd55',rand()*800,y+rand()*(510-y),rand()*46,1+rand())
  }
  function petals(x,y,color){
   c.save();c.translate(x,y)
   for(let j=0;j<6;j++){c.rotate(Math.PI/3);disc(color,13,0,10)}
   disc(gold,0,0,7);c.restore()
  }
  if(i===6){ // Citadel
   stars();disc(paper,421,185,127);ridge(303,'#616689');ridge(389,ink)
   for(const [x,y,w] of [[255,240,52],[308,180,72],[380,126,62],[444,220,85],[512,171,44]]){
    rect(ink,x,y,w,415-y)
    shape(ink,'M'+(x-8)+' '+y+'l'+(w/2+8)+' -78l'+(w/2+8)+' 78z')
    for(let j=x+12;j<x+w-6;j+=18)rect(gold,j,y+23,5,18)
   }
   shape(gold,'M381 398V338a22 22 0 0 1 44 0v60L540 510H277Z')
   for(let n=0;n<32;n++)pine(n%2?rand()*236:580+rand()*220,510,rand()*264,ink)
  }else if(i===7){ // The boulevard
   disc('#ef6144',390,208,133);city(136)
   shape(ink,'M0 510V337H800V510Z')
   shape('#ab5145','M329 337H440L756 510H30Z')
   for(let n=0;n<340;n++)rect('#ffb57a6b',rand()*800,345+rand()*165,rand()*127,2)
   for(const x of [214,578]){rect(ink,x,42,9,397);rect(ink,x-15,78,39,155);rect(red,x-11,84,31,143);for(let y=96;y<215;y+=30)rect(gold,x-4,y,17,18)}
   disc(ink,391,262,15);shape(ink,'M374 280Q391 269 408 280L417 362H366Z');rect(ink,377,353,10,47);rect(ink,397,353,10,47)
  }else if(i===8){ // Radio telescope
   stars();disc('#ffc994',570,110,54)
   for(let j=0;j<4;j++)line('#ffe4cb66','M505 '+(119+j*21)+'Q459 '+(96+j*15)+' 456 '+(44+j*17),3)
   ridge(355,'#545477');ridge(422,ink)
   shape(ink,'M245 111Q269 399 531 295Z')
   line(ink,'M245 111L455 94L531 295M455 94L359 237M314 456L369 279L431 456M302 375L427 375',9)
   disc(ink,455,94,10);disc(red,455,94,5)
  }else if(i===9){ // Blossom lane
   disc(paper,456,184,98);ridge(315,'#997f93');ridge(369,'#594a61')
   shape('#f4bd99','M410 342Q540 372 247 510H631Q447 409 410 342')
   for(const x of [43,165,670,775]){
    line(ink,'M'+x+' 510q-36 -275 80 -510',32)
    line(ink,'M'+x+' 253q15 -75 -118 -165',15)
   }
   for(let j=0;j<400;j++){let x=rand()*800;petals(x,rand()*(45+Math.abs(x-410)*.51),['#a64d65','#df8492','#f9b4ae'][j%3])}
   for(let j=0;j<120;j++)disc('#ffdccb',rand()*800,rand()*510,rand()*4)
  }else if(i===10){ // Lighthouse
   disc(paper,283,154,81);birds(430,65);sea(296)
   shape(ink,'M0 465Q222 404 328 334L461 317L800 472V510H0Z')
   shape(paper,'M381 138H429L450 337H360Z')
   shape(red,'M375 207H436L442 255H368Z')
   rect(ink,363,132,84,12);rect(ink,377,88,55,44);rect(gold,385,94,38,36)
   shape(ink,'M361 88L404 49L448 88Z');rect(ink,397,293,16,41)
  }else if(i===11){ // Long stairs
   disc('#eead79',400,172,94)
   for(let j=0;j<14;j++){let w=55+j*j*2;rect(ink,400-w,266+j*19,w*2,20);rect('#cf8869',400-w,266+j*19,w*2,2)}
   for(const x of [0,100,199,547,642,749]){rect(ink,x,0,56,510);rect('#79566a',x+46,0,8,510)}
   disc(ink,407,182,13);shape(ink,'M398 195L416 195L435 267H379Z')
  }else if(i===12){ // Airship
   disc(paper,285,172,127);ridge(361,'#9d6659');ridge(460,ink)
   for(let j=0;j<26;j++)rect('#fff8dc80',rand()*800,rand()*378,64+rand()*170,3)
   shape(ink,'M622 186L706 131V261L622 216Q351 313 192 200Q339 64 622 186')
   line(gold,'M195 201Q359 131 624 197M195 201Q369 273 624 203M195 201H624M344 242L362 289H461L484 236',3)
   rect(ink,344,269,134,28);for(let x=356;x<470;x+=18)rect(gold,x,277,10,8)
  }else if(i===13){ // Library
   shape(paper,'M243 510V224a157 157 0 1 1 314 0V510Z')
   for(const x of [0,580])for(let y=0;y<510;y+=89){
    rect(ink,x,y,220,89)
    for(let u=x+4;u<x+208;u+=18){let h=38+rand()*45;rect(['#b56346','#986443','#536864','#976140'][Math.floor(rand()*4)],u,y+82-h,15,h);rect(gold,u,y+87-h,15,2)}
   }
   rect(ink,396,61,8,300);rect(ink,243,226,314,8)
   rect(ink,0,411,800,99);shape('#d9a568','M245 353Q323 325 400 375Q477 330 555 353L528 412H273Z')
   line(ink,'M400 374V412',3)
  }else if(i===14){ // Ring gate
   stars();ridge(344,'#477587');ridge(397,ink)
   for(let j=0;j<5;j++){c.beginPath();c.arc(400,235,158-j*10,0,2*Math.PI);c.strokeStyle=j===0?paper:'#95f4ed80';c.lineWidth=j===0?8:2;c.stroke()}
   disc('#e2ffef',400,239,39)
   shape('#86cfcb','M378 390L422 390L574 510H207Z')
  }else if(i===15){ // Theatre
   shape('#ffe6ac','M370 0H430L613 432H170Z')
   for(let j=0;j<9;j++)for(const x of [0,800]){
    const d=x?-1:1
    shape(j%2?'#731927':'#a92f34','M'+x+' 0h'+d*(323-27*j)+'Q'+(x+d*117)+' 255 '+(x+d*(188-17*j))+' 510H'+x+'Z')
   }
   rect(ink,0,411,800,99);disc(ink,403,239,25);shape(ink,'M382 266H424L468 411H338Z')
   for(let j=0;j<20;j++)disc('#150f1c',j*48,500-rand()*18,33)
  }else if(i===16){ // Teacup
   rect('#5d4134',0,359,800,151)
   for(let x=0;x<800;x+=212)rect(ink,x,0,11,359)
   rect(ink,0,117,800,10)
   for(let j=0;j<400;j++)rect('#fff4df66',rand()*800,rand()*355,2,19)
   line(paper,'M468 260Q615 217 554 310Q531 339 468 340',18)
   shape(paper,'M286 230H505Q508 392 395 392Q290 392 286 230')
   line('#fffdf2ae','M367 201C310 146 423 130 374 65M422 180Q381 142 449 92',6)
   rect(paper,238,389,319,9)
  }else if(i===17){ // Flying crows
   disc('#d45040',405,235,167);ridge(402,ink)
   shape(ink,'M157 105Q303 99 415 238Q511 127 696 157L552 190L598 201L469 231L428 281L479 343L367 315L390 267L228 198L301 197Z')
   birds(155,284);birds(488,63)
  }else if(i===18){ // Pagoda
   disc('#f16f45',454,157,99);ridge(295,'#687778');ridge(355,'#3d5554')
   for(let j=0;j<4;j++){
    const y=133+j*62,w=70+25*j
    rect(ink,400-w*.52,y,w*1.04,73)
    for(let x=375;x<440;x+=19)rect(gold,x,y+12,7,22)
    shape(ink,'M400 '+(y-56)+'q'+w*.7+' 66 '+w+' 38q-8 28 -'+w+' 28q-'+w+' 0 -'+w+' -28q'+w*.3+' 28 '+w+' -38')
   }
   ridge(382,ink,18);birds(563,75)
  }else if(i===19){ // Rainy alley
   rect('#ffbd72',279,0,234,510);city(218)
   for(const x of [0,528]){rect(ink,x,0,275,510);for(let j=0;j<21;j++)rect('#a45841',x+rand()*204,rand()*360,55,5)}
   for(let j=0;j<5;j++)line(ink,'M239 '+(35+j*26)+'Q372 '+(119+j*26)+' 577 '+(52+j*14),4)
   rect(ink,0,390,800,120);shape('#c45941','M365 390H425L517 510H241Z');disc(ink,398,334,14);rect(ink,381,348,33,65)
   for(let j=0;j<330;j++)rect('#fff4df44',rand()*800,rand()*510,1,30)
  }else if(i===20){ // Orbiting station
   stars();disc('#d88659',165,514,301);disc('#6f3b56',106,563,312)
   c.save();c.translate(440,213);c.rotate(-.44)
   for(let j=0;j<5;j++){c.beginPath();c.ellipse(0,0,217-j*6,94-j*4,0,0,Math.PI*2);c.strokeStyle=j%2?gold:ink;c.lineWidth=5;c.stroke()}
   rect(paper,-13,-145,26,294);rect(ink,-255,-10,510,20);disc(paper,0,0,45);disc(ink,0,0,32);disc(gold,0,0,14);c.restore()
  }else if(i===21){ // Carousel wheel
   disc('#ffd39a',205,233,102)
   for(let j=0;j<20;j++){
    const a=j*Math.PI/10,x=432+171*Math.cos(a),y=220+171*Math.sin(a)
    line(ink,'M432 220L'+x+' '+y,2);rect(ink,x-14,y,28,26);rect(paper,x-10,y+4,20,12)
   }
   c.beginPath();c.arc(432,220,171,0,Math.PI*2);c.strokeStyle=ink;c.lineWidth=5;c.stroke()
   line(ink,'M319 476L432 220L537 476',14);disc(ink,432,220,21);ridge(462,ink)
  }else if(i===22){ // Field
   disc(paper,354,128,68);birds(502,67);ridge(264,'#466456');ridge(337,'#cc9943')
   for(let j=0;j<580;j++){
    const x=rand()*800,y=353+rand()*180
    line(ink,'M'+x+' '+y+'l12 62',2)
    disc([paper,gold,red,'#952f29'][j%4],x,y,rand()*10+2)
   }
   shape(paper,'M580 216H678V273H580Z');shape(red,'M562 217L626 169L696 217Z');rect(ink,622,233,20,40)
  }else if(i===23){ // Ghost ship
   disc('#ffbe92',374,172,122);sea(350)
   shape(ink,'M192 322L617 304L552 365H286Z')
   for(const [x,y] of [[299,118],[419,43],[537,157]]){
    rect(ink,x,y,7,286-y+45)
    shape(ink,'M'+x+' '+y+'q-11 92 -101 '+(278-y)+'h95Z')
    line(ink,'M'+x+' '+y+'L603 316',3)
   }
   for(let j=0;j<20;j++)rect('#18183577',170+rand()*192,362+j*5,rand()*320,3)
  }else if(i===0||i===5){
   disc('#fff2cb',i?550:400,152,i?78:105)
   ridge(280,'#31505888')
   for(let j=0;j<130;j++)pine(rand()*800,360,80+rand()*170,'#213e4099')
   ridge(365,ink,16)
   if(!i){
    shape('#e6b35e','M355 359L446 359 615 510H174Z')
    shape(ink,'M330 365V226a70 70 0 0 1 140 0V365Z')
    shape(grad('#fffbd1','#fabb59',170,360),'M348 359V229a52 52 0 0 1 104 0V359Z')
    shape('#753e29','M349 359V227Q350 181 395 178V337Z')
    disc('#fffac3',385,268,4)
    for(let j=0;j<110;j++)disc('#ffe69b',rand()*800,rand()*425,rand()*2.6)
   }else{
    shape(ink,'M288 370V245H260L383 134 458 202V150H486V225L611 277H586V380Z')
    for(const x of [332,396,485])for(const y of [253,309])rect(x===396&&y===253?'#ffc879':'#293847',x,y,25,36)
    rect(ink,407,253,3,36);rect(ink,396,268,25,3)
    for(let j=0;j<6;j++)shape(ink,'M'+(215+j*36)+' '+(80+rand()*66)+'q12 -2 18 7q6 -12 18 -11q-12 4 -17 17Z')
   }
   for(let j=0;j<19;j++)pine(j%2?rand()*245:800-rand()*215,530,260+rand()*390,ink)
  }else if(i===2){
   for(let j=0;j<650;j++)disc('#fff7deaa',rand()*800,rand()*380,rand()*1.6)
   disc(grad('#ffd4a5','#b25678',38,299),540,172,129)
   disc('#fff2d4',191,105,32)
   c.save();c.translate(540,172);c.rotate(-.36)
   for(let j=0;j<24;j++){c.beginPath();c.ellipse(0,0,200+rand()*63,22+rand()*17,0,0,Math.PI);c.strokeStyle='#ffdeb58a';c.stroke()}
   c.restore();ridge(352,'#633d68',48);ridge(390,ink,34)
   rect('#e4cebc',266,319,22,37);disc('#fff5cc',277,312,12);rect(ink,277,308,13,9)
   for(const x of [267,280])rect('#c79999',x,353,7,29)
   shape(ink,'M0 366L310 374 412 510H0Z')
  }else if(i===4){
   disc('#fff3c9',522,153,81)
   rect(grad('#5299a4',ink,246),0,246,800,270)
   for(let j=0;j<950;j++)rect('#fff2bf55',rand()*800,246+rand()*264,rand()*48,rand()*2)
   shape(ink,'M0 294L290 285 472 373 506 440 721 510H0Z')
   rect('#fff3d5',144,202,183,95);shape('#ba452d','M110 209L207 144H301L361 209Z')
   rect('#a83d2a',213,236,38,61)
   for(const x of [163,272])rect(ink,x,232,28,33)
   rect(ink,397,330,10,76);rect('#da4b31',375,274,57,65);disc('#da4b31',403,276,28);rect(ink,384,275,38,6)
   shape('#fff5d0','M643 311H687V245ZM693 265V311H723Z')
  }else{
   disc('#ffdeac',i===1?538:258,202,93)
   for(let j=0;j<43;j++){
    const x=j*20,y=202+rand()*110
    rect('#383650aa',x,y,32,180)
    for(let k=0;k<6;k++)rect('#ffba74bb',x+4,y+k*17+6,8,5)
   }
   rect(ink,0,345,800,165)
   if(i===1){
    for(const x of [0,192,385,578,771]){
     rect(ink,x,151,185,197);rect(grad('#ffdc95','#d95c47',190,283),x+14,185,155,82)
     rect(ink,x+90,185,6,82);rect('#a8433e',x,287,185,14)
    }
    disc(ink,492,221,20);disc(ink,492,266,35)
    for(const y of [362,389,458])rect('#986262',0,y,800,3)
    rect(ink,155,0,15,421);rect(ink,103,77,120,21);rect('#ffdb92',104,96,117,7)
   }else{
    for(let j=0;j<450;j++)rect('#daa6a155',rand()*800,358+rand()*151,rand()*56,2)
    rect(ink,173,87,11,300);rect(ink,130,77,102,20);rect('#fff4bb',142,97,78,16)
    for(const x of [390,476]){
     disc(ink,x,245,21);rect(ink,x-22,262,45,98)
     for(const dx of [-18,9])rect(ink,x+dx,357,11,70)
    }
    rect('#f3b7a9',433,123,4,175)
    shape('#e3423c','M265 216Q310 120 435 130Q566 124 605 216Q564 194 520 216Q479 194 435 216Q396 194 350 216Q305 194 265 216Z')
    for(let j=0;j<850;j++)rect('#fff8e447',rand()*800,rand()*510,1,rand()*21)
   }
  }
  const pixels=c.getImageData(0,0,800,510)
  for(let j=0;j<pixels.data.length;j+=4){
   const noise=(rand()-.5)*24
   for(let k=0;k<3;k++)pixels.data[j+k]+=noise
  }
  c.putImageData(pixels,0,0)
 }
 // Scenes are rendered only when visible. Books keep their identity across sorts.
 const collections=[
  [0,6,12,18,14,23,13,9,10,22,8,5],
  [1,7,19,13,11,17,5,16,23,8,15,10],
  [2,8,14,20,12,7,19,11,6,17,1,23],
  [3,9,15,21,16,22,1,4,6,13,18,10],
  [4,10,16,22,13,9,21,3,18,1,12,8],
  [5,11,17,23,19,18,7,8,0,14,6,12]
 ]
 function poolFor(g){
  const idx=artGroups.findIndex(list=>list.includes(g))
  return idx<0?Array.from({length:24},(_,j)=>j):collections[idx]
 }
 const hash=text=>Array.from(text).reduce((a,x)=>(Math.imul(a,31)+x.codePointAt(0))>>>0,0)
 const editions=['dusk','linen','arch','poster','portrait','dawn','stamp']
 const inks=['#193c37','#4b2239','#1e2845','#803c29','#285269','#442c25','#36324d','#313c20','#723544']
 const cache=new Map()
 function illustration(i){
  if(!cache.has(i)){
   const sheet=document.createElement('canvas')
   print(sheet,i)
   cache.set(i,sheet.toDataURL('image/jpeg',.91))
  }
  return cache.get(i)
 }
 const coverWatch=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries){
   if(!isIntersecting||!target.isConnected)continue
   target.src=illustration(Number(target.dataset.scene))
   coverWatch.unobserve(target)
  }
 },{rootMargin:'180px'})
 function defaults(book){
  const pool=poolFor(book.genre),n=Number(book.id)+hash(book.genre||'')
  return {scene:pool[(n*5)%pool.length],edition:editions[n%editions.length],image:''}
 }
 function paintCover(cover,book,chosen,preview=false){
  const n=Number(book.id)+hash(book.genre||'')
  const custom=!!chosen?.edition
  const {scene,edition,image}=custom?chosen:defaults(book)
  const img=document.createElement('img')
  img.alt='';img.decoding='async'
  img.dataset.scene=scene
  cover.dataset.edition=edition
  const length=Array.from(book.title||'').length
  cover.style.setProperty('--type-scale',length>28?'.58':length>16?'.71':length>10?'.84':'1')
  cover.style.setProperty('--cloth',inks[(n*7)%inks.length])
  cover.style.setProperty('--tint',custom?'0deg':((n*17)%55-27)+'deg')
  cover.replaceChildren(img)
  if(image)img.src=image
  else if(preview)img.src=illustration(scene)
  else coverWatch.observe(img)
 }
 async function prepareCover(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10*1024*1024)
   throw Error('JPG, PNG, WebP 파일을 10MB 이하로 선택하세요.')
  const source=await createImageBitmap(file).catch(()=>null)
  if(!source)throw Error('이미지를 읽을 수 없습니다.')
  try{
   const canvas=document.createElement('canvas')
   for(const max of [1200,960,720,512]){
    const scale=Math.min(1,max/Math.max(source.width,source.height))
    canvas.width=Math.max(1,Math.round(source.width*scale))
    canvas.height=Math.max(1,Math.round(source.height*scale))
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='#fffefa';ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(source,0,0,canvas.width,canvas.height)
    const data=canvas.toDataURL('image/jpeg',.86)
    if(data.length<=330000)return data
   }
   throw Error('더 작은 이미지를 선택하세요.')
  }finally{source.close()}
 }
 function edit(book,render){
  const modal=document.createElement('dialog')
  modal.className='coverEditor'
  modal.setAttribute('aria-labelledby','coverHeading')
  modal.innerHTML='<h2 id="coverHeading">표지 편집</h2><div class="coverSplit"><div class="gallery" id="coverPreview"><i class="binding"></i></div><div class="coverOptions"><b id="layoutHeading">레이아웃</b><div class="gallery" id="layoutPicker" role="group" aria-labelledby="layoutHeading"></div><div class="coverSource"><b>기본 그림</b><button class="uploadCover">이미지 업로드</button><input type="file" accept="image/png,image/jpeg,image/webp" hidden></div><div class="coverChoices"></div><small>JPG, PNG, WebP · 최대 10MB</small></div></div><p role="status"></p><div class="coverButtons"><button class="resetCover">자동 표지로 복원</button><button class="cancelCover">취소</button><button class="primary">저장</button></div>'
  const q=s=>modal.querySelector(s)
  const preview=q('.binding'),layout=q('#layoutPicker'),file=q('input'),status=q('[role=status]'),save=q('.primary')
  const names=['저녁 편지','미색 표지','달빛 명조','손글씨 표지','세로쓰기','왼쪽 여백','한가운데']
  editions.forEach((id,j)=>{
   const button=document.createElement('button')
   button.dataset.layout=id
   button.innerHTML='<i class="binding" aria-hidden="true"></i><span></span>'
   button.lastElementChild.textContent=names[j]
   button.onclick=()=>{draft={...setting(),edition:id};refresh()}
   layout.append(button)
  })
  let draft={...book.cover?.value},saving=false,loadId=0
  const setting=()=>draft.edition?draft:defaults(book)
  function refresh(){
   const selected=setting()
   function showSample(target,choice){
    paintCover(target,book,choice,true)
    const label=document.createElement('strong')
    label.translate=false;label.textContent=book.title;target.append(label)
   }
   showSample(preview,draft)
   for(const button of layout.children){
    const edition=button.dataset.layout
    button.setAttribute('aria-pressed',String(edition===selected.edition))
    showSample(button.firstElementChild,{...selected,edition})
   }
   for(const [i,b] of Array.from(q('.coverChoices').children).entries())
    b.setAttribute('aria-pressed',String(!selected.image&&selected.scene===i))
   q('.uploadCover').setAttribute('aria-pressed',String(!!selected.image))
  }
  function choose(value){
   loadId++;draft=value;status.textContent='';save.disabled=false;refresh()
  }
  const tiles=q('.coverChoices')
  for(let i=0;i<24;i++){
   const b=document.createElement('button'),img=new Image()
   img.alt=String(i+1).padStart(2,'0')
   b.append(img)
   b.onclick=()=>choose({...setting(),scene:i,image:''})
   tiles.append(b)
  }
  q('.uploadCover').onclick=()=>file.click()
  file.onchange=async()=>{
   const input=file.files[0]
   if(!input)return
   file.value=''
   const ticket=++loadId
   save.disabled=true
   status.textContent='이미지 준비 중…'
   try{
    const image=await prepareCover(input)
    if(ticket===loadId)choose({...setting(),image})
   }catch(e){if(ticket===loadId){status.textContent=e.message;save.disabled=false}}
  }
  q('.resetCover').onclick=()=>choose({})
  q('.cancelCover').onclick=()=>modal.close()
  modal.oncancel=e=>{if(saving)e.preventDefault()}
  modal.onclose=()=>{loadId++;modal.remove()}
  save.onclick=async()=>{
   if(saving)return
   saving=true
   const controls=modal.querySelectorAll('button,input,select')
   controls.forEach(b=>b.disabled=true)
   status.textContent='저장 중…'
   try{
    book.cover=await api('prod-put',{node:book.id,kind:'cover',revision:book.cover?.revision||0,value:draft})
    modal.close();render()
   }catch(e){
    status.textContent=e.message
    controls.forEach(b=>b.disabled=false)
   }finally{saving=false}
  }
  document.body.append(modal)
  refresh();modal.showModal()
  let next=0
  function drawTiles(){
   if(!modal.open)return
   for(let count=0;count<3&&next<24;count++,next++)
    tiles.children[next].firstChild.src=illustration(next)
   if(next<24)requestAnimationFrame(drawTiles)
  }
  requestAnimationFrame(drawTiles)
 }
 window.shelfArt={
  reset(){coverWatch.disconnect()},
  cover(cover,book){paintCover(cover,book,book.cover?.value)},
  edit
 }
 const motifs=[
  /숲|산신|나무|정원/,/열차|지하철|막차/,/행성|화성|일출/,/우산|폭설|택시/,
  /우체국|편지/,/폐가|빈집|공실/,/왕국|왕관|공작|황제|궁전/,/도시|신호|운전|차량/,
  /외계|주파수|무전|방송|신호/,/벚꽃|봄|화분|장미/,/섬|바다|항구|해변/,
  /계단|층|엘리베이터/,/비행선|하늘 배|구름/,/도서관|책|일기|문서|서류|장부/,
  /회귀|차원|마계|균열/,/무대|공연|극장|연극|팬|가수|데뷔|연습생/,/식탁|식당|저녁|빵집|국 |카페/,
  /새 |공포|예언|제사/,/조선|왕비|왕의|사관|임금|문파|검객|장문인/,/골목|야간|범인|경찰|살인/,
  /우주|궤도|동면|승무원/,/축제|놀이|동창회|영화표/,/꽃|여름|사계절|수확/,/밀수선|배를|해적|항해/
 ]
 const deckKey='ws.artCycle.'+(document.documentElement.dataset.user||'local')
 const allScenes=Array.from({length:24},(_,i)=>i)
 let usedArt=[]
 function display(){
  watch.disconnect()
  grid.replaceChildren()
  try{
   const saved=JSON.parse(localStorage.getItem(deckKey)||'[]')
   if(Array.isArray(saved)&&saved.length<=24&&saved.length%3===0&&
      new Set(saved).size===saved.length&&saved.every(x=>allScenes.includes(x)))usedArt=saved
  }catch{}
  // Three cards per draw. Only reset the deck once all 24 have appeared.
  const avoid=usedArt.length===24?usedArt.slice(-3):[]
  if(avoid.length)usedArt=[]
  for(const [genre,name,opening] of drawBatch()){
   const available=id=>!usedArt.includes(id)&&!avoid.includes(id)
   const preferred=poolFor(genre).filter(available)
   const options=preferred.length?preferred:allScenes.filter(available)
   const motif=motifs.findIndex((pattern,id)=>available(id)&&pattern.test(name+' '+opening))
   const i=motif<0?options[Math.floor(Math.random()*options.length)]:motif
   usedArt.push(i)
   const card=document.createElement('button')
   card.className='ideaCard'
   card.innerHTML='<div><canvas aria-hidden="true"></canvas></div><small></small><b></b><p></p><span>이 소재로 쓰기</span>'
   for(const [tag,value] of [['small',genre],['b',name],['p',opening]])card.querySelector(tag).textContent=value
   const art=card.querySelector('canvas')
   art.dataset.scene=i
   watch.observe(art)
   card.onclick=run(()=>create('프로젝트',{genre,title:WSLocale.t(name),opening:WSLocale.t(opening)}))
   grid.append(card)
  }
  try{localStorage.setItem(deckKey,JSON.stringify(usedArt))}catch{}
 }
 $('nextIdeas').onclick=filter.onchange=display
 const watch=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries)if(isIntersecting&&target.isConnected){
   print(target,Number(target.dataset.scene))
   watch.unobserve(target)
  }
 },{rootMargin:'200px'})
 grid.addEventListener('shelfopen',display)
})()
