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
 '홈':['대시보드','최근 작업','서재'],
 '집필':['원고','새 회차','장면 추가','회차 요약','버전 비교','찾아 바꾸기','집중 모드'],
 '세계관':['세계관 백과사전','등장인물','인물별 정보','인물 관계도','세계관','세부 설정','세계지도'],
 '스토리':['장르 노트','플롯 보드','타임라인','복선','정보 추적','아이디어 보관함','장면 시각화'],
 'AI':['AI 채팅','원고 검색','문장 교정','표현 추천','설정 추출','충돌 감지','말투 분석','독자 시점','복선 분석','오류 탐지','정보 추적 분석','범위 분석'],
 '작품 관리':['집필 통계·목표','자유연재','백업 및 복구','작품별 기능','설정']
 }
 const sections={'인물과 관계':['등장인물','인물별 정보','인물 관계도','가계','구성원'],'세계와 사회':['세계관','세계지도','세력','종족'],'능력과 시스템':['능력치','마법','기술','습득','소지품'],'경제와 시간':['화폐','시세','거래','달력','기념일']}
 const fantasy=Object.values(sections).flat().filter(k=>!(k in pages)&&!['인물별 정보','세계지도'].includes(k))
 // Each category supplies an editable outline in the existing world record.
 const genres={
 '일반 소설':['주제/핵심 질문/대립하는 가치/결말의 답','인물 변화/결핍/선택/대가','공간/분위기/상징/변화'],
 '로맨스':['감정선/두 사람/감정의 계기/전후 변화','관계 전환/이전 관계/결정적 행동/새 관계','오해와 화해/숨긴 진실/오해한 이유/해소 장면','설렘 장면/거리감/대사/여운'],
 '로맨스 판타지':['혼약/당사자/계약 조건/파기 대가','가문/작위/상속 순위/동맹','사교계/행사/소문/평판 변화','운명/원래 결말/바뀐 선택/감정 변화'],
 '추리·미스터리':['사건/발생 시각/현장/실제 전말','용의자/동기/기회/숨긴 사실','알리바이/주장한 동선/실제 동선/검증 근거','단서/발견자/겉보기 의미/진짜 의미/공개 회차','반전/독자의 예상/앞서 심은 근거/해답'],
 '스릴러':['위협/표적/수단/제한 시간','추격/추적자/도주 경로/위기','긴장 변화/불안 요소/폭발 지점/숨 돌릴 장면'],
 '범죄·느와르':['조직/지휘 체계/이권/내부 갈등','거래/교환 조건/숨은 의도/배신','수사망/추적 대상/증거/빈틈'],
 '공포·오컬트':['괴이/출현 조건/징후/약점','금기/규칙/위반 결과/예외','공포 연출/감각 단서/기대/실제 위협','의식/절차/대가/실패 결과'],
 'SF':['기술/작동 원리/한계/사회적 영향','행성/환경/자원/거주 조건','문명/통치 방식/가치관/갈등','우주 항해/출발지와 목적지/소요 시간/위험'],
 '디스토피아':['통제 체계/권력자/감시 수단/처벌','계급/특권/금지 사항/이동 조건','저항/목표/연락 방식/발각 위험'],
 '재난·생존':['재난/원인/확산 경로/안전 조건','생존 물자/보유량/일일 소모/고갈 시점','피난처/수용 인원/취약점/탈출로'],
 '역사·시대극':['사료/시대/출처/확인된 사실/창작 부분','풍속/신분/의복과 언어/주의할 고증','역사 사건/실제 연표/등장인물의 개입/여파'],
 '대체역사':['분기점/실제 역사/변경 사건/연쇄 효과','외교/국가별 이해/협상 조건/결과','개혁/제도/저항 세력/장기 변화'],
 '무협':['문파/계보/문규/적대 세력','무공/초식/내공 조건/상성','경지/돌파 조건/한계/부작용','은원/당사자/발단/청산 조건'],
 '정통 판타지':['마법 체계/근원/시전 조건/대가','종족 문화/기원/수명/관습','왕국/통치자/자원/분쟁','유물/유래/효과/제약'],
 '현대 판타지':['각성/계기/등급/능력 제한','길드/소속 인물/계약/경쟁 관계','던전/입장 조건/공략/보상'],
 '게임 판타지':['퀘스트/목표/실패 조건/보상','스킬/해금 조건/효과/재사용 시간','아이템/등급/획득처/옵션','레벨/경험치/성장 수치/해금 요소'],
 '회귀·빙의·환생':['원래 생애/사건/후회/기억 범위','바뀐 미래/개입 시점/예상/실제 결과','정체/원래 인물/들킬 단서/아는 사람'],
 '일상·힐링':['일과/시간대/습관/작은 변화','단골 장소/풍경/사람들/추억','회복/상처/위로의 계기/나아진 점'],
 '청춘·학원':['학교생활/학년과 반/시간표/학교 규칙','교우 관계/무리/갈등/화해','성장/목표/실패/배운 점','학교 행사/일정/참여자/전환점'],
 '가족·드라마':['가족사/세대/공동 기억/엇갈린 기억','비밀/아는 사람/감춘 이유/폭로 이후','갈등/각자의 요구/양보/관계 변화'],
 '스포츠':['선수/포지션/기록/약점','경기/상대/전술/점수와 승부처','훈련/목표/훈련량/성과와 부상'],
 '연예계':['활동 일정/프로젝트/역할/성과','팬덤/반응/여론 변화/계기','기획사/계약/이해관계/갈등'],
 '직장·기업':['조직도/부서/보고 관계/실권자','프로젝트/목표/마감/장애물','협상/이해관계/제안/결론'],
 '의학':['증례/증상/검사 결과/경과','의료진/전문 분야/담당 역할/갈등','고증/장면/확인할 내용/참고 자료'],
 '법정':['사건 쟁점/사실관계/양측 주장/판단','증거/출처/입증할 사실/반박','증인/증언/모순/반대신문'],
 '전쟁·밀리터리':['부대/지휘관/병력/장비','작전/목표/지형/계획/실제 결과','보급/경로/소요량/차질'],
 '코미디':['농담/사전 설정/기대/반전','반복 개그/첫 등장/변주/회수','소동/발단/오해의 확대/수습'],
 '순문학':['모티프/이미지/반복 위치/의미 변화','화자/거리감/신뢰도/문체','주제 의식/질문/대비 장면/여백'],
 '동화·아동':['독자 연령/어휘 수준/문장 길이/주의할 표현','모험/목표/도움/극복','상상 친구/특징/약속/전하고 싶은 마음'],
 '에세이·회고록':['기억/시기와 장소/감각/지금의 해석','소재/관찰/개인적 경험/통찰','사실 확인/출처/확인 여부/익명 처리'],
 '사용자 지정':['자유 기록/핵심 내용/관련 자료/남은 질문']
 }
 // Common writing, search, notes and publishing tools remain available.
 const toolsByGenre={
  '게임 판타지':'세계지도|세력|구성원|기술|습득|능력치|소지품|마법|종족|화폐|시세|거래|장면 시각화|복선|정보 추적',
  '일반 소설':'복선',
  '로맨스':'기념일|달력',
  '로맨스 판타지':'가계|세력|구성원|마법|달력|기념일|세계지도|복선|정보 추적',
  '추리·미스터리':'복선|정보 추적|장면 시각화',
  '스릴러':'복선|정보 추적|장면 시각화',
  '범죄·느와르':'세력|구성원|복선|정보 추적|장면 시각화',
  '공포·오컬트':'복선|정보 추적|장면 시각화',
  'SF':'세계지도|기술|종족|세력|구성원|장면 시각화|복선|정보 추적',
  '디스토피아':'세계지도|세력|구성원|정보 추적|복선',
  '재난·생존':'세계지도|소지품|장면 시각화|정보 추적',
  '역사·시대극':'세계지도|가계|세력|구성원|달력|기념일|복선',
  '대체역사':'세계지도|가계|세력|구성원|달력|기념일|화폐|시세|거래|정보 추적|장면 시각화|복선',
  '무협':'세계지도|가계|세력|구성원|기술|습득|소지품|능력치|장면 시각화|복선|정보 추적',
  '정통 판타지':'세계지도|가계|세력|구성원|기술|소지품|마법|종족|달력|기념일|화폐|시세|거래|장면 시각화|복선|정보 추적',
  '현대 판타지':'세계지도|세력|구성원|기술|습득|능력치|소지품|마법|종족|화폐|시세|거래|장면 시각화|복선|정보 추적',
  '회귀·빙의·환생':'복선|정보 추적|달력|기념일',
  '일상·힐링':'달력|기념일',
  '청춘·학원':'달력|기념일|세력|구성원',
  '가족·드라마':'가계|기념일|달력|복선',
  '스포츠':'세력|구성원|기술|장면 시각화',
  '연예계':'세력|구성원|달력|기념일',
  '직장·기업':'세력|구성원|정보 추적|화폐|거래',
  '의학':'정보 추적',
  '법정':'정보 추적|복선',
  '전쟁·밀리터리':'세력|구성원|세계지도|소지품|장면 시각화|정보 추적',
  '코미디':'복선',
  '순문학':'복선',
  '동화·아동':'세계지도|장면 시각화',
  '에세이·회고록':''
 }
 const optional=['등장인물','인물 관계도','세계지도',...groups.스토리.slice(1),...fantasy]
 function recommended(names){
  const active=new Set(['아이디어 보관함','타임라인'])
  for(const g of names){
   if(g==='사용자 지정')return []
   if(g!=='에세이·회고록')for(const k of ['등장인물','인물 관계도','플롯 보드'])active.add(k)
   for(const k of toolsByGenre[g].split('|'))if(k)active.add(k)
  }
  return optional.filter(k=>!active.has(k))
 }
 function chosen(){
  const list=layout.value.genres||[layout.value.genre]
  const valid=list.filter(g=>Object.hasOwn(genres,g))
  return valid.length?valid:['사용자 지정']
 }
 function chooser(parent,initial,onChange){
  const names=[...initial]
  const summary=make(parent,'p')
  summary.setAttribute('aria-live','polite')
  const grid=make(parent,'div','','genreGrid')
  for(const g of Object.keys(genres)){
   const b=action(grid,g,()=>{
    const i=names.indexOf(g)
    if(i<0)names.push(g)
    else names.splice(i,1)
    refresh()
   })
   b.dataset.genre=g
  }
  function refresh(){
   for(const b of grid.children)b.setAttribute('aria-pressed',String(names.includes(b.dataset.genre)))
   summary.textContent=names.length?'대표 · '+names.join('  +  '):'장르를 하나 이상 선택하세요. 여러 개를 선택할 수 있어요.'
   onChange(names)
  }
  refresh()
  return names
 }
 window.newBookDetails=()=>{
  const box=make(B,'dialog','','uPanel genreDialog')
  const form=make(box,'form')
  make(form,'h2','새 작품 만들기')
  const title=make(form,'input')
  title.placeholder='작품 제목';title.required=true;title.pattern='.*\\S.*';title.setAttribute('aria-label','새 작품 제목')
  make(form,'h3','장르 선택 · 복수 선택 가능')
  const area=make(form,'section')
  const preview=make(form,'p','','genrePreview')
  const buttons=row(form)
  action(buttons,'취소',()=>box.close())
  const submit=make(buttons,'button','만들기','primary')
  submit.type='submit'
  const names=chooser(area,[],list=>{
   submit.disabled=!list.length
   const off=recommended(list)
   preview.textContent=list.length?'추천 기능　'+optional.filter(k=>!off.includes(k)).join(' · '):'처음 선택한 장르가 대표 장르가 됩니다. 사용자 지정은 모든 기능으로 시작합니다.'
  })
  return new Promise(resolve=>{
   form.onsubmit=e=>{e.preventDefault();if(names.length)box.close('ok')}
   box.onclose=()=>{
    box.remove()
    resolve(box.returnValue==='ok'?{title:title.value.trim(),value:{genre:names[0],genres:names,off:recommended(names)}}:null)
   }
   box.showModal();title.focus()
  })
 }
 function genreNotes(selected,filter='',query=''){
  const active=chosen(),primary=active[0]
  selected=selected||primary
  sheet('장르 노트')
  const controls=row(panel),picker=make(controls,'select')
  picker.setAttribute('aria-label','노트 장르')
  const notes=studio.items().filter(x=>x.kind==='세계관')
  const entries=g=>notes.filter(x=>x.분류?.startsWith(g+' · '))
  for(const g of [...active,...Object.keys(genres).filter(g=>!active.includes(g)&&(!layout.value.genres||active.includes('사용자 지정')||entries(g).length))]){
   const n=entries(g).length
   picker.add(new Option(g+(g===primary?' (대표)':active.includes(g)?' (선택)':'')+(n?'  '+n:''),g))
  }
  picker.value=selected
  picker.onchange=()=>genreNotes(picker.value)
  action(controls,'장르 설정',()=>settings(true))

  const items=entries(selected),grid=make(panel,'div','','uTiles')
  const prefix=selected+' · '
  const templates=new Map(genres[selected].map(v=>{const [k,...fields]=v.split('/');return [k,fields]}))
  for(const x of items){
   const k=x.분류.slice(prefix.length)
   if(!templates.has(k))templates.set(k,[])
  }
  function open(k,x){
   const back=root
   panel.close()
   studio.edit('세계관',x||{},{분류:prefix+k,설명:(templates.get(k)||[]).map(s=>'【'+WSLocale.t(s)+'】\n').join('\n')})
   $('formTitle').textContent=prefix+k+(x?' 수정':' 추가')
   $('record').addEventListener('close',()=>{if(root===back)genreNotes(selected,filter,query)},{once:true})
  }
  for(const [k,fields] of templates){
   const b=action(grid,'＋ '+k,()=>open(k))
   if(fields.length)b.title=fields.join(' · ')
  }
  action(panel,'＋ 직접 분류 만들기',()=>{
   const k=prompt('새 분류 이름')?.trim()
   if(k)open(k)
  })
  make(panel,'h3','저장한 노트 · '+items.length)
  const category=make(panel,'select')
  category.setAttribute('aria-label','노트 분류')
  category.add(new Option('전체 분류',''))
  for(const k of templates.keys())category.add(new Option(k,k))
  category.value=templates.has(filter)?filter:''
  const search=make(panel,'input')
  search.type='search';search.placeholder='제목, 설명, 태그 검색';search.value=query
  const list=make(panel,'div')
  function render(){
   filter=category.value;query=search.value
   list.replaceChildren()
   for(const x of items){
    const k=x.분류.slice(prefix.length)
    if(filter&&filter!==k||![x.name,x.설명,x.태그].join(' ').toLowerCase().includes(query.trim().toLowerCase()))continue
    action(list,k+'　'+x.name,()=>open(k,x),'uItem')
   }
   if(!list.childElementCount)make(list,'p',items.length?'조건에 맞는 노트가 없습니다.':'위에서 양식을 선택해 첫 노트를 작성하세요.')
  }
  search.oninput=category.onchange=render;render()
 }
 let layout={revision:0,value:{}},category='집필',owner,seen=[],request=0
 const visible=k=>!(layout.value.off||[]).includes(k)
 window.menuVisible=visible
 const related={'복선 분석':'복선','정보 추적 분석':'정보 추적','말투 분석':'등장인물'}
 const allowed=k=>visible(k)&&(!related[k]||visible(related[k]))&&(k!=='세부 설정'||fantasy.some(visible))&&(!['인물별 정보','인물 관계도'].includes(k)||visible('등장인물'))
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
  const folds={
   AI:{'설정과 인물':['설정 추출','충돌 감지','말투 분석'],'원고 분석':['독자 시점','복선 분석','오류 탐지','정보 추적 분석']},
   세계관:{'인물과 관계':['인물별 정보','인물 관계도'],'추가 설정':['세부 설정','세계지도']},
   스토리:{'복선과 정보':['복선','정보 추적']},
   '작품 관리':{'관리 도구':['백업 및 복구','설정']}
  }[category]||{}
  const extra=Object.values(folds).flat()
  for(const k of groups[category].filter(k=>allowed(k)&&!extra.includes(k)))action(box,k,()=>dispatch(k))
  for(const [name,keys] of Object.entries(folds)){
   const items=keys.filter(allowed)
   if(!items.length)continue
   const section=make(box,'details','','navGroup')
   make(section,'summary',name)
   for(const k of items)action(section,k,()=>dispatch(k))
  }
  for(const k of ['assistant','assistLinks','connection','chatDock'])$(k).hidden=!visible('AI')
  info.hidden=!visible('AI')
  for(const b of $('assistLinks').children)b.hidden=!allowed(b.dataset.tool||b.textContent)
  $('autoLocal').disabled=!visible('AI')
  $('publishShortcut').hidden=!visible('자유연재')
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
  const actions={...shortcuts,'장르 노트':()=>genreNotes(),'서재':click('goHome'),'백업 및 복구':click('archives'),'작품별 기능':settings,'집중 모드':()=>change('집중'),'세계지도':click('atlasOpen'),'세부 설정':()=>window.atlasOpen(fantasy.find(visible)),'집필 통계·목표':shortcuts['집필 통계'],'세계관 백과사전':bible,'인물별 정보':()=>profile(),'새 회차':run(()=>create('회차')),'장면 추가':run(()=>create('장면')),'찾아 바꾸기':()=>{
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
 function settings(returnToNotes=false){
  sheet('작품별 기능')
  make(panel,'small','기능을 숨겨도 자료는 유지됩니다.')
  const area=make(panel,'section')
  const advanced=make(panel,'details','','menuSettings')
  make(advanced,'summary','표시할 기능 직접 선택')
  make(advanced,'p','장르를 바꾸면 추천 구성이 적용됩니다.')
  const grid=make(advanced,'div','','uTiles'),checks={}
  for(const k of ['AI',...optional,'자유연재']){
   const l=make(grid,'label'),c=make(l,'input');c.type='checkbox';c.checked=visible(k);checks[k]=c;l.append(k)
  }
  let ready=false
  const names=chooser(area,chosen(),list=>{
   if(!ready)return
   save.disabled=!list.length
   const off=recommended(list)
   for(const k of optional)checks[k].checked=!off.includes(k)
  })
  ready=true
  const save=action(panel,'구성 저장',async()=>{
   save.disabled=true
   try{
    layout=await api('prod-put',{node:root,kind:'layout',revision:layout.revision,value:{genre:names[0],genres:[...names],off:Object.keys(checks).filter(k=>!checks[k].checked)}})
    panel.close();category='집필';studio.show('');paint()
    if(returnToNotes===true)genreNotes()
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
    if(!keys.some(allowed))continue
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
   const keys=q?[...Object.entries(groups).filter(([k])=>visible(k)).flatMap(([,v])=>v),...fantasy]:['새 회차','장르 노트','세계관 백과사전','플롯 보드','AI 채팅','백업 및 복구','작품별 기능']
   for(const k of [...new Set(keys)].filter(k=>allowed(k)&&(hit(WSLocale.t(k))||(k==='집필 통계·목표'?'집필통계집필목표':k.replaceAll(' ','')).includes(q.replaceAll(' ','')))))action(results,'↗　'+k,()=>dispatch(k),'uItem')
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

const studioThemes=['Paper','Snow','Midnight','Charcoal','Forest','Sepia']
function setStudioTheme(name){
 if(!studioThemes.includes(name))name='Paper'
 const dark=['Midnight','Charcoal','Forest'].includes(name)
 document.body.dataset.palette=name
 document.body.classList.toggle('dark',dark)
 localStorage.dark=dark
 localStorage.studioTheme=name
 for(const b of document.querySelectorAll('[data-swatch]'))b.setAttribute('aria-pressed',String(b.dataset.swatch===name))
}
;(()=>{
 const palette=document.createElement('div')
 palette.id='palette';palette.className='floating';palette.popover='auto'
 document.body.append(palette)
 const tones=['#ede9dd','#fff','#212d46','#38393c','#254438','#e1c396']
 studioThemes.forEach((name,i)=>{
  const b=document.createElement('button')
  b.dataset.swatch=name;b.textContent=name;b.style.setProperty('--tone',tones[i])
  b.onclick=()=>{setStudioTheme(name);palette.hidePopover()}
  palette.append(b)
 })
 setStudioTheme(localStorage.studioTheme||(localStorage.dark==='true'?'Charcoal':'Paper'))
 function position(panel,anchor){
  const r=anchor.getBoundingClientRect()
  panel.style.top=Math.min(r.bottom+8,innerHeight-panel.offsetHeight-10)+'px'
  panel.style.left=Math.max(8,r.right-panel.offsetWidth)+'px'
 }
 for(const id of ['theme','homeTheme']){
  $(id).onclick=null
  $(id).popoverTargetElement=palette
  $(id).addEventListener('click',()=>requestAnimationFrame(()=>position(palette,$(id))))
 }
 const actions=$('actions')
 actions.append($('remove'))
 actions.addEventListener('toggle',()=>position(actions,$('moreActions')))
 actions.addEventListener('click',e=>{if(e.target.closest('button'))actions.hidePopover()})
 const expand=document.createElement('button')
 expand.title='패널 크기 전환';expand.setAttribute('aria-label',expand.title)
 expand.innerHTML='<svg class="si" viewBox="0 0 24 24"><path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6"/></svg>'
 expand.onclick=()=>expand.setAttribute('aria-pressed',String($('aiBox').classList.toggle('wideAI')))
 $('aiClose').before(expand)
 new MutationObserver(()=>{
  if($('status').textContent.startsWith('✓')&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
   $('status').animate([{opacity:.4,transform:'translateY(3px)'},{opacity:1,transform:'none'}],280)
 }).observe($('status'),{childList:true})
})()
