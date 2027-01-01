'use strict';
(()=>{
 const d=document,B=d.body,nav=d.querySelector('nav'),main=d.querySelector('main'),head=d.querySelector('header')
 const make=(p,t,s='',c='')=>{const e=d.createElement(t);e.textContent=s;e.className=c;p.append(e);return e}
 function action(p,s,fn,c=''){
  const b=make(p,'button',s,c);b.type='button'
  b.onclick=async()=>{try{await fn()}catch(e){alert(e.message)}}
  return b
 }
 const row=p=>make(p,'div','','uRow')
 const click=id=>()=>$(id).click()
 const rail=make(main,'div','','rail');main.prepend(rail)
 const menu=make(nav,'div','','uMenu');nav.prepend(menu)
 const library=$('library'),dash=library.firstElementChild
 const book=make(d.createDocumentFragment(),'div','','bookNav')
 library.before(book);book.append(nav.querySelector(':scope > .row'),$('projects'),library)
 const shortcuts=Object.fromEntries([...$('advanced').children,dash].map(b=>[b.textContent,()=>b.click()]))
 const pages=Object.fromEntries([...$('pages').children].map(b=>[b.textContent,b.dataset.page]))
 const groups={
 '홈':['대시보드','최근 작업','집필 목표','서재'],
 '집필':['원고','새 회차','장면 추가','회차 요약','버전 비교','찾아 바꾸기','집중 모드'],
 '세계관':['세계관 백과사전','등장인물','인물별 정보','인물 관계도','세계관','판타지 설정','세계지도'],
 '스토리':['플롯 보드','타임라인','복선','정보 추적','아이디어 보관함','장면 시각화'],
 'AI':['AI 채팅','원고 검색','문장 교정','표현 추천','설정 추출','충돌 감지','말투 분석','독자 시점','복선 분석','오류 탐지','정보 추적 분석','범위 분석'],
 '작품 관리':['집필 통계','자유연재','백업 및 복구','작품별 기능','설정']
 }
 const sections={'인물과 관계':['등장인물','인물별 정보','인물 관계도','가계','구성원'],'세계와 사회':['세계관','세계지도','세력','종족'],'능력과 시스템':['능력치','마법','기술','습득','소지품'],'경제와 시간':['화폐','시세','거래','달력','기념일']}
 const fantasy=Object.values(sections).flat().filter(k=>!(k in pages)&&!['인물별 정보','세계지도'].includes(k))
 const presets={'사용자 지정':[],'정통 판타지':['능력치','습득'],'게임 판타지':[], '현대 판타지':['달력','기념일'],'무협':['마법','종족'],'로맨스':['능력치','마법','기술','습득','소지품','종족','시세'],'일반 소설':fantasy.filter(k=>!['세력','구성원','가계'].includes(k))}
 let layout={revision:0,value:{}},category='집필',owner,seen=[],request=0
 const visible=k=>!(layout.value.off||[]).includes(k)
 window.menuVisible=visible
 const allowed=k=>visible(k)&&(k!=='판타지 설정'||fantasy.some(visible))&&(!['인물별 정보','인물 관계도'].includes(k)||visible('등장인물'))
 const icons=['M3 11 12 3l9 8v10h-6v-7H9v7H3Z','M4 20l5-1L21 7l-4-4L5 15Z M14 6l4 4','M2 12h20M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20M12 2q-9 10 0 20 9-10 0-20','M3 4h7v6H3zM14 14h7v6h-7zM6 10v7h8','M12 2q0 10 10 10-10 0-10 10 0-10-10-10Q12 12 12 2','M3 7h5m5 0h8M3 17h10m5 0h3M8 5h5v4H8zM13 15h5v4h-5z']
 for(const [i,k] of Object.keys(groups).entries()){
  const b=action(rail,'',()=>choose(k));b.dataset.key=k;b.title=k
  const svg=d.createElementNS('http://www.w3.org/2000/svg','svg'),path=d.createElementNS(svg.namespaceURI,'path')
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('class','si');path.setAttribute('d',icons[i]);svg.append(path);b.append(svg);make(b,'span',k)
 }
 function choose(k){
  if(k==='집필'&&!busy)studio.show('')
  category=k;B.classList.remove('hideL','drawerR','focus')
  if(matchMedia('(max-width:740px)').matches)B.classList.add('drawerL')
  paint()
 }
 function paint(){
  for(const b of rail.children){b.hidden=!allowed(b.dataset.key);b.classList.toggle('selected',b.dataset.key===category)}
  menu.replaceChildren();book.hidden=category!=='집필'
  make(menu,'b',category==='AI'?'AI 어시스턴트':category)
  const box=category==='집필'?make(menu,'details'):menu
  if(box!==menu)make(box,'summary','집필 도구')
  for(const k of groups[category].filter(allowed))action(box,k,()=>dispatch(k))
  for(const k of ['assistant','assistLinks','connection'])$(k).hidden=!visible('AI')
  info.hidden=!visible('AI')
  $('autoLocal').disabled=!visible('AI')
  $('quick').hidden=!visible('아이디어 보관함')
  modes.querySelector('[value="퇴고"]').disabled=!visible('AI')
 }
 const modes=make(head,'select');modes.setAttribute('aria-label','작업 모드')
 for(const k of ['집필','기획','세계관','퇴고','집중'])modes.add(new Option(k+' 모드',k))
 const find=action(head,'검색  ⌘K',palette,'kBtn')
 $('assistant').before(modes,find)
 $('focusMode').textContent='집중'
 $('right').textContent='참고 자료'
 $('left').textContent='목록'
 if(localStorage.hideR==null)B.classList.add('hideR')
 const status=$('status');d.querySelector('footer').prepend(status)
 const exit=action(B,'집중 종료',()=>change('집필'),'exitFocus')
 $('focusMode').onclick=()=>change(B.classList.contains('focus')?'집필':'집중')
 modes.onchange=()=>change(modes.value)
 function change(k){
  if(busy)return
  B.classList.remove('focus','drawerL','drawerR')
  localStorage.focus='false'
  if(k==='기획'||k==='세계관'){
   if(k==='세계관')studio.show('세계관')
   choose(k==='기획'?'스토리':'세계관')
   if(k==='세계관')bible()
   else dispatch(groups.스토리.find(x=>allowed(x)&&x in pages)||'원고')
  }else{
   category='집필';paint();studio.show('')
   if(k==='퇴고')writerAI.launch('문장 교정')
   if(k==='집중'){B.classList.add('focus');body.focus()}
  }
  modes.value=k
 }
 window.shellPage=k=>{modes.value=!k?'집필':['인물','관계','세계관','상태'].includes(k)?'세계관':'기획'}
 $('aiBox').addEventListener('close',()=>{if(modes.value==='퇴고')modes.value='집필'})
 window.shellLoad=async id=>{
  if(owner!==id){
   layout=await api('prod-get',{node:id,kind:'layout'});owner=id;category='집필'
   try{seen=JSON.parse(localStorage['recent.'+(d.documentElement.dataset.user||'local')+'.'+id]||'[]')}catch{seen=[]}
  }
  seen=[current.id,...seen.filter(x=>x!==current.id)].slice(0,12)
  localStorage['recent.'+(d.documentElement.dataset.user||'local')+'.'+id]=JSON.stringify(seen)
  if(B.classList.contains('focus'))modes.value='집중'
  paint()
 }
 const panel=make(B,'dialog','','uPanel')
 function sheet(name){
  request++;panel.replaceChildren()
  const line=row(panel);make(line,'h2',name);action(line,'닫기 ×',()=>panel.close())
  if(!panel.open)panel.showModal()
  panel.scrollTop=0
 }
 function dispatch(k){
  if(!k)return
  if(panel.open)panel.close()
  B.classList.remove('drawerL','drawerR')
  if(k in pages){category=k==='원고'?'집필':groups.스토리.includes(k)?'스토리':'세계관';paint();return run(()=>studio.show(pages[k]))()}
  if(fantasy.includes(k))return window.atlasOpen(k)
  if(['복선 분석','정보 추적 분석','오류 탐지'].includes(k))return window.reviewRange(k.replace('정보 추적 분석','정보 추적'))
  if(k==='범위 분석')return window.reviewRange('설정 추출')
  if(groups.AI.includes(k))return writerAI.launch(k)
  const actions={...shortcuts,'서재':click('goHome'),'백업 및 복구':click('archives'),'작품별 기능':settings,'집중 모드':()=>change('집중'),'세계지도':click('atlasOpen'),'판타지 설정':()=>window.atlasOpen(fantasy.find(visible)),'집필 목표':shortcuts['집필 통계'],'세계관 백과사전':bible,'인물별 정보':()=>profile(),'새 회차':run(()=>create('회차')),'장면 추가':run(()=>create('장면')),'찾아 바꾸기':()=>{
   studio.show('');B.classList.remove('hideR');B.classList.add('drawerR');$('query').closest('details').open=true;$('query').focus()
  },'최근 작업':()=>{
   sheet(k)
   for(const id of seen){
    const n=byId.get(id);if(n&&inBook(n))action(panel,n.kind+'　'+n.title,()=>jump(id),'uItem')
   }
  }}
  return actions[k]?.()
 }
 function inBook(n){while(n?.parent)n=byId.get(n.parent);return n?.id===root}
 function jump(id,q=''){
  panel.close()
  return run(async()=>{await openNode(id);const i=body.value.toLowerCase().indexOf(q.toLowerCase());if(q&&i>=0){body.focus();body.setSelectionRange(i,i+q.length);body.scrollTop=Math.max(0,body.scrollHeight*i/body.value.length-body.clientHeight/3)}})()
 }
 function settings(){
  sheet('작품별 기능')
  make(panel,'p','장르에 맞게 시작하고 필요한 메뉴만 남기세요. 숨겨도 데이터는 유지됩니다.')
  const genre=make(panel,'select')
  for(const k of Object.keys(presets))genre.add(new Option(k))
  genre.value=layout.value.genre||'사용자 지정'
  const grid=make(panel,'div','','uTiles'),checks={}
  for(const k of ['AI','등장인물','인물 관계도','세계지도',...groups.스토리,...fantasy,'자유연재']){
   const l=make(grid,'label'),c=make(l,'input');c.type='checkbox';c.checked=visible(k);checks[k]=c;l.append(k)
  }
  genre.onchange=()=>{for(const [k,c] of Object.entries(checks))c.checked=!presets[genre.value].includes(k)}
  const save=action(panel,'구성 저장',async()=>{
   save.disabled=true
   try{
    layout=await api('prod-put',{node:root,kind:'layout',revision:layout.revision,value:{genre:genre.value,off:Object.keys(checks).filter(k=>!checks[k].checked)}})
    panel.close();category='집필';studio.show('');paint()
   }finally{save.disabled=false}
  },'primary')
 }
 window.layoutSettings=settings
 const world=()=>api('prod-world-index',{project:root})
 async function bible(){
  sheet('세계관 백과사전')
  const token=request
  const search=make(panel,'input');search.placeholder='인물, 장소, 마법, 설정 검색';search.type='search'
  const box=make(panel,'div'),rows=await world()
  if(token!==request)return
  function render(){
   box.replaceChildren()
   if(search.value.trim())return matches(box,search.value.trim(),rows)
   for(const [group,keys] of Object.entries(sections)){
    make(box,'h3',group)
    const grid=make(box,'div','','uTiles')
    for(const k of keys.filter(allowed)){
     const n=k in pages||k==='인물별 정보'?studio.items().filter(x=>x.kind===(pages[k]||'인물')).length:rows.filter(r=>r.kind===(k==='세계지도'?'장소':k)).length
     const b=action(grid,k,()=>dispatch(k));make(b,'small',String(n).padStart(2,'0'))
    }
   }
  }
  search.oninput=render;render();search.focus()
 }
 function describe(r,rows){
  const lookup=rows.lookup??=new Map([...studio.items().map(x=>[x.uid,x.name]),...rows.map(x=>[x.id,x.이름||x.kind])])
  return Object.entries(r).filter(([k,v])=>v&&!['kind','id','uid','이미지','좌표','order'].includes(k)).map(([k,v])=>k+' '+[v].flat().map(x=>lookup.get(x)||(k==='회차'?byId.get(+x)?.title:null)||x).join(', ')).join(' · ')
 }
 function record(x){panel.close();studio.edit(x.kind,x)}
 function atlas(r){panel.close();return window.atlasOpen(r.kind,r.id)}
 window.characterSheet=profile
 async function profile(uid){
  const people=studio.items().filter(x=>x.kind==='인물')
  sheet('인물별 정보')
  if(!people.length)return action(panel,'등장인물 등록',()=>{panel.close();studio.edit('인물')},'primary')
  const person=people.find(x=>x.uid===uid)||people[0],select=make(panel,'select')
  for(const p of people)select.add(new Option(p.name,p.uid))
  select.value=person.uid;select.onchange=()=>profile(select.value)
  const bar=row(panel),box=make(panel,'div'),token=request,rows=await world()
  if(request!==token)return
  const linked=x=>Object.values(x).flat().includes(person.uid)
  const tabs={'기본 정보':[],'능력치':['능력치','상태'],'보유 기술':['습득'],'소지품':['소지품'],'인간관계':['관계','가계','구성원'],'이동 기록':['이동'],'등장 회차':[]}
  for(const [tab,kinds] of Object.entries(tabs)){
   if(kinds.length&&!kinds.some(k=>visible(k==='이동'?'세계지도':k)))continue
   const b=action(bar,tab,async()=>{
    for(const child of bar.children)child.classList.toggle('selected',child===b)
    box.replaceChildren()
    if(tab==='기본 정보')return action(box,describe(person,rows),()=>record(person),'uItem')
    if(tab==='등장 회차'){
     const ids=new Set([person.최초등장,...(person.등장회차||[]),...(person.관련원고||[])].map(Number))
     const found=await api('search',{id:root,q:person.name})
     if(!b.classList.contains('selected'))return
     const chapters=new Map()
     for(const id of [...ids,...found.map(h=>h.id)]){
      const ep=episodeOf(id)
      if(ep&&inBook(ep))chapters.set(ep.id,ep)
     }
     make(box,'small','등록된 회차 및 이름이 언급된 회차입니다. 실제 등장은 원문에서 확인하세요.')
     for(const ep of chapters.values())action(box,ep.title,()=>jump(ep.id,person.name),'uItem')
     return
    }
    for(const x of [...studio.items(),...rows].filter(x=>kinds.includes(x.kind)&&linked(x)))action(box,describe(x,rows),()=>x.uid?record(x):atlas(x),'uItem')
    if(!box.children.length)make(box,'p','아직 연결된 기록이 없습니다.')
   })
   if(tab==='기본 정보')b.click()
  }
 }
 function matches(box,q,rows){
  const hit=s=>s.toLocaleLowerCase().includes(q.toLocaleLowerCase())
  for(const x of studio.items()){
   if(!allowed(Object.keys(pages).find(k=>pages[k]===x.kind)))continue
   if(hit(describe(x,rows)))action(box,x.kind+'　'+x.name,()=>x.kind==='인물'?profile(x.uid):record(x),'uItem')
  }
  for(const r of rows){
   if(!visible(r.kind)||(['장소','이동','영토'].includes(r.kind)&&!visible('세계지도')))continue
   const text=describe(r,rows)
   if(hit(r.kind+' '+text))action(box,r.kind+'　'+text.slice(0,110),()=>atlas(r),'uItem')
  }
 }
 async function palette(){
  if(!current||busy||B.classList.contains('atHome')||d.querySelector('dialog[open]'))return
  sheet('통합 검색')
  const input=make(panel,'input');input.type='search';input.placeholder='원고, 인물, 설정 또는 명령 검색';input.focus()
  const results=make(panel,'div')
  const token=request
  let timer,rows=[]
  function refresh(){
   clearTimeout(timer);results.replaceChildren()
   const q=input.value.trim()
   const keys=q?[...Object.entries(groups).filter(([k])=>visible(k)).flatMap(([,v])=>v),...fantasy]:['새 회차','세계관 백과사전','플롯 보드','AI 채팅','백업 및 복구','작품별 기능']
   for(const k of keys.filter(k=>allowed(k)&&k.replaceAll(' ','').includes(q.replaceAll(' ',''))))action(results,'↗　'+k,()=>dispatch(k),'uItem')
   if(!q)return
   matches(results,q,rows)
   const hits=make(results,'div')
   timer=setTimeout(async()=>{
    try{
     await flush()
     for(const h of await api('search',{id:root,q}))action(hits,'원고　'+h.title+'　'+h.excerpt,()=>jump(h.id,q),'uItem')
     if(!hits.children.length)make(hits,'small','일치하는 원고가 없습니다.')
    }catch(e){hits.textContent=e.message}
   },220)
   if(visible('AI'))action(results,'✦ AI에게 질문 작성',async()=>{panel.close();await writerAI.launch('AI 채팅');$('questionAI').value=q;$('questionAI').focus()},'primary')
  }
  input.oninput=refresh
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)results.querySelector('button')?.click()}
  refresh();rows=await world();if(token===request&&panel.open)refresh()
 }
 d.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&B.classList.contains('focus')&&!d.querySelector('dialog[open]'))change('집필')
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&!B.classList.contains('atHome')){e.preventDefault();palette()}
 })
 const info=make(d.querySelector('aside'),'details','','fold')
 make(info,'summary','AI 도구');info.append($('connection'),$('assistLinks'))
 $('quick').after(info)
 const history=make($('tools'),'details','','fold');make(history,'summary','이전 버전')
 history.append($('snapshot').parentElement,$('history').previousElementSibling,$('history'))
 const old=$('library')
 for(const e of [dash,$('pages'),$('atlasOpen'),$('fantasyOpen'),$('advanced').parentElement,old.querySelector('hr'),$('archives')])e.hidden=true
 const ref=make($('aiBox'),'div','','reviewText')
 $('aiBox').prepend(ref)
 window.proofMode=k=>{
  const review=k==='문장 교정'
  $('aiBox').classList.toggle('proofing',review)
  ref.textContent=review?title.value+'\n\n'+body.value:''
 }
})()
