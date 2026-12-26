'use strict';
(()=>{
const fields={
 능력치:'인물:@인물 레벨:#1 체력:#100 마력:#50 힘:#10 방어:#10 민첩:#10 속성 약점 종족:?종족 추가능력치 회차:?회차',
 기술:'이름 선행:?기술 필요등급:#1 최대등급:#5 효과',
 습득:'인물:@인물 기술:@기술 등급:#1 회차:?회차',
 소지품:'인물:@인물 이름 변동:획득|사용|분실 수량:#1 회차:?회차',
 마법:'이름 속성 등급 조건 비용 제약 효과',
 종족:'이름 수명 특성 문화 능력',
 세력:'이름 분류:국가|길드|왕실|조직|기타 상위:?세력 통치자:?인물',
 구성원:'세력:@세력 인물:@인물 직위 서열:#1',
 화폐:'이름 기준가:#1',
 시세:'이름 화폐:@화폐 가격:#1 지역',
 거래:'인물:@인물 화폐:@화폐 구분:수입|지출 금액:#1 내역 회차:?회차',
 달력:'이름 월별일수 주당일수:#7 월별계절',
 기념일:'이름 달력:@달력 연도:#1 월:#1 일:#1 유형:기념일|공휴일|사건 회차:?회차',
 가계:'인물:@인물 관계:부모→자녀|배우자|형제자매|선대→후계자 대상:@인물 계승순위',
 장소:'이름 유형:도시|국가|마을|던전|성|기타 세력:?세력 좌표',
 이동:'인물:@인물 출발:?장소 도착:@장소 시속:#5 회차:@회차',
 영토:'이름 세력:?세력 색상 전쟁명 회차:?회차 좌표'
}
const tabs=Object.keys(fields), maps=tabs.slice(-3)
const specs=k=>(fields[k]+' 메모').split(' ').map(x=>x.split(':'))
const hints={능력치:'같은 인물의 새 기록은 해당 회차부터 적용됩니다.',기술:'기술을 먼저 만든 후 습득에서 인물에게 부여하세요.',화폐:'공통 기준 단위로 입력하세요. 예) 동화 1, 은화 100',달력:'월별 일수와 계절을 각각 쉼표로 구분하세요.',장소:'지도를 클릭해 위치를 찍으세요. 타임라인과 같은 장소명을 쓰면 사건이 연결됩니다.',이동:'첫 위치는 출발지를 비워 두세요. 한 회차 안에서는 등록순입니다.',영토:'경계를 따라 세 점 이상 찍으세요. 같은 이름으로 새 회차를 등록하면 이전 경계를 대체합니다.'}
const doc=document, modal=el(doc.body,'dialog','','atlas')
let record,items,episodes,kind,edit,cut,focus,changed=false,pending=false,form,stage,detail,point,zoom,person,notice
function el(p,t,s='',c=''){
 const n=doc.createElement(t);n.textContent=s;n.className=c;p.append(n);return n
}
function btn(p,s,f,c=''){const b=el(p,'button',s,c);b.type='button';b.onclick=f;return b}
function pick(p,opts,value,fn){
 const n=el(p,'select')
 for(const [id,label] of opts)n.add(new Option(label,id))
 if(value!=null)n.value=value
 n.onchange=()=>fn?.(n.value)
 return n
}
const all=()=>record.value.rows||[]
const of=k=>all().filter(r=>r.kind===k)
const names=k=>k==='회차'?episodes:k==='인물'?items.filter(i=>i.kind==='인물').map(i=>[i.uid,i.name]):of(k).map(r=>[r.id,r.이름])
const label=(k,id)=>names(k).find(i=>i[0]===id)?.[1]||'연결 없음'
const order=id=>!id?0:episodes.findIndex(x=>x[0]===id)+1||Infinity
const historyRows=(rows,at)=>rows.filter(r=>order(r.회차)!==Infinity&&(!at||order(r.회차)<=order(at))).sort((a,b)=>order(a.회차)-order(b.회차))
const visible=k=>historyRows(of(k),cut)
const latest=(rows,key)=>[...new Map(rows.map(r=>[r[key],r])).values()]
const fmt=n=>Number(n.toFixed(2)).toLocaleString('ko-KR')
const dirtyWorld=()=>modal.open&&(pending||changed)
window.worldDirty=dirtyWorld
function leave(){return !pending&&(!changed||confirm('저장하지 않은 입력을 버릴까요?'))}
function close(){if(leave())modal.close()}
modal.oncancel=e=>{e.preventDefault();close()}
function go(k,row=null){if(leave()){kind=k;edit=row;changed=false;render()}}
async function open(k){
 const data=await Promise.all([api('prod-get',{node:root,kind:'fantasy'}),api('entries',{id:root}),api('prod-overview',{project:root})])
 record=data[0];items=data[1].items;episodes=data[2].episodes.map(e=>[String(e.id),e.title])
 kind=k;edit=null;cut=focus=person='';zoom=1;changed=false;render();modal.showModal()
}
window.atlasOpen=runAtlas
function runAtlas(k,id){return run(async()=>{await open(k);if(id)go(k,of(k).find(r=>r.id===id))})()}
bind('fantasyOpen',()=>open('능력치'));bind('atlasOpen',()=>open('장소'))
async function save(value){
 if(pending)return
 pending=true;modal.inert=true
 try{
  record=await api('prod-put',{node:root,kind:'fantasy',revision:record.revision,value})
  changed=false;edit=null;render();notice.textContent='저장 완료'
 }catch(e){alert(e.message)}finally{modal.inert=false;pending=false}
}
function check(rows){
 const by=id=>rows.find(r=>r.id===id)
 for(const r of rows){
  for(const [k,t=''] of specs(r.kind)){
   if((t[0]==='@'||k==='이름')&&!r[k]?.trim())throw Error(k+' 항목을 입력하세요.')
   if(t[0]==='#'&&(!r[k]||!Number.isFinite(+r[k])||+r[k]<0||(+r[k]===0&&!['체력','마력','힘','방어','민첩','가격'].includes(k))))throw Error(k+' 값을 확인하세요.')
  }
  if(r.kind==='가계'&&r.인물===r.대상)throw Error('다른 인물을 선택하세요.')
  for(const key of ['상위','선행']){
   const seen=new Set()
   for(let p=r;p;p=by(p[key])){
    if(seen.has(p.id))throw Error('순환 관계는 등록할 수 없습니다.')
    seen.add(p.id)
   }
  }
  if(r.kind==='달력'){
   const days=r.월별일수.split(',').map(Number)
   if(days.some(x=>!Number.isInteger(x)||x<1)||!Number.isInteger(+r.주당일수)||r.월별계절&&r.월별계절.split(',').length!==days.length)throw Error('월별 일수와 계절 수를 확인하세요.')
  }
  if(r.kind==='기념일'){
   const days=by(r.달력).월별일수.split(',')
   if(![r.연도,r.월,r.일].every(x=>Number.isInteger(+x))||!days[r.월-1]||+r.일>+days[r.월-1])throw Error('달력에 없는 날짜입니다.')
  }
 }
 const stock=new Map(),levels=new Map()
 for(const r of historyRows(rows,'')){
  if(r.kind==='소지품'){
   const k=r.인물+'|'+r.이름,n=(stock.get(k)||0)+(r.변동==='획득'?1:-1)*r.수량
   if(n<0)throw Error(r.이름+' 수량이 부족한 회차가 있습니다.')
   stock.set(k,n)
  }
  if(r.kind==='습득'){
   const t=by(r.기술),key=r.인물+'|'
   if(!t||+r.등급>+t.최대등급||t.선행&&!(levels.get(key+t.선행)>=+t.필요등급))throw Error('선행 기술 또는 최대 등급을 확인하세요.')
   levels.set(key+r.기술,+r.등급)
  }
 }
}
function submit(e){
 e.preventDefault()
 const r={id:edit?.id||crypto.randomUUID(),kind,...Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,v.trim()]))}
 if(kind==='장소'&&of(kind).some(p=>p.id!==r.id&&p.이름===r.이름))return alert('같은 이름의 장소가 있습니다.')
 if(kind==='영토'&&new Set(r.좌표.split(' ')).size<3)return alert('서로 다른 세 점 이상을 찍으세요.')
 const rows=edit?.id?all().map(x=>x.id===r.id?r:x):[...all(),r]
 try{check(rows)}catch(err){return alert(err.message)}
 save({...record.value,rows})
}
function remove(){
 if(all().some(r=>specs(r.kind).some(([k,t])=>t?.slice(1)===kind&&r[k]===edit.id)))return alert('먼저 이 항목을 참조하는 연결을 해제하세요.')
 const rows=all().filter(x=>x.id!==edit.id)
 try{check(rows)}catch(e){return alert(e.message)}
 if(confirm('이 기록을 삭제할까요?'))save({...record.value,rows})
}
function editor(p){
 form=el(p,'form');form.onsubmit=submit;form.oninput=()=>changed=true
 const head=el(form,'div','','aLine')
 el(head,'b',kind+(edit?' 수정':' 추가'))
 if(edit)btn(head,'새 기록',()=>go(kind))
 if(hints[kind])el(form,'small',hints[kind])
 for(const [k,t=''] of specs(kind)){
  const l=el(form,'label',k),v=edit?.[k]??(k==='회차'?cut:k==='인물'?person:'')
  let n
  if(/^[@?]/.test(t)){
   const ref=t.slice(1),opts=names(ref).filter(x=>x[0]!==edit?.id)
   n=pick(l,[['',t[0]==='@'?'필수 선택':'미지정'],...opts],v)
   n.required=t[0]==='@'
   if(!opts.length&&n.required)el(l,'small',ref+' 먼저 등록')
  }else if(t.includes('|'))n=pick(l,t.split('|').map(x=>[x,x]),v||undefined)
  else{
   n=el(l,k==='메모'?'textarea':'input')
   if(t.startsWith('#')){n.type='number';n.min=0;n.step=['금액','가격','시속','기준가'].includes(k)?'any':'1';n.required=true}
   if(k==='색상')n.type='color'
   if(k==='좌표'){point=n;n.readOnly=true}
   n.value=v||(t.startsWith('#')?t.slice(1):({색상:'#c16a35',월별일수:'30,30,30,30',월별계절:'봄,여름,가을,겨울'})[k]||'')
   n.required=n.required||k==='이름'
  }
  n.name=k
 }
 if(point){
  const bar=el(form,'div','','aLine')
  btn(bar,'한 점 취소',()=>points(point.value.split(' ').slice(0,-1).join(' ')))
  btn(bar,'좌표 초기화',()=>points(''))
  form.onchange=draw
 }
 const bar=el(form,'div','','aLine')
 el(bar,'button',edit?'변경 저장':'추가 저장','aPrimary').type='submit'
 if(edit?.id)btn(bar,'삭제',remove)
}
function describe(r){
 return specs(r.kind).filter(([k])=>r[k]&&k!=='좌표'&&k!=='색상').map(([k,t=''])=>k+' '+(/^[@?]/.test(t)?label(t.slice(1),r[k]):r[k])).join('   ·   ')
}
function journey(r){
 const [a,b]=[r.출발,r.도착].map(id=>of('장소').find(x=>x.id===id)?.좌표.split(',').map(Number))
 if(!a||!b)return ''
 const d=Math.hypot(a[0]-b[0],(a[1]-b[1])/(record.value.ratio||1.75))*(record.value.scale||1000)/100
 return fmt(d)+' km · 약 '+fmt(d/r.시속)+'시간'
}
function extra(r){
 if(r.kind==='이동')return journey(r)
 if(r.kind==='기념일'){
  const cal=of('달력').find(x=>x.id===r.달력)
  if(!cal)return ''
  const days=cal.월별일수.split(',').map(Number),sum=a=>a.reduce((n,x)=>n+x,0)
  const index=(r.연도-1)*sum(days)+sum(days.slice(0,r.월-1))+Number(r.일)
  return (cal.월별계절.split(',')[r.월-1]||'')+' · 누적 '+index+'일 · 주 '+((index-1)%cal.주당일수+1)+'일차'
 }
 return ''
}
function overview(p){
 const rows=visible(kind)
 if(!rows.length)return
 const box=el(p,'div','','aSummary')
 if(kind==='능력치'){
  const stats=latest(rows,'인물'),opts=stats.map(x=>[x.id,label('인물',x.인물)])
  el(box,'b','전투력 비교')
  el(box,'small','레벨 × 10 + 체력 ÷ 10 + 마력 ÷ 5 + 힘 × 2 + 방어 + 민첩 · 상대 약점 공격 시 25% 가산')
  const bar=el(box,'div','','aLine'),a=pick(bar,opts,opts[0][0],calc),b=pick(bar,opts,opts[1]?.[0],calc),out=el(bar,'b')
  function calc(){
   const [x,y]=[a,b].map(n=>stats.find(s=>s.id===n.value))
   const score=(s,t)=>(10*s.레벨+s.체력/10+s.마력/5+2*s.힘+Number(s.방어)+Number(s.민첩))*(s.속성&&s.속성===t.약점?1.25:1)
   out.textContent=fmt(score(x,y))+' vs '+fmt(score(y,x))
  }
  calc()
 }else if(['기술','세력','가계'].includes(kind)){
  const family=kind==='가계',key=kind==='기술'?'선행':'상위'
  const edges=rows.map(r=>family?[r.인물,r.대상,r.관계]:[r[key],r.id,''])
  const text=id=>label(family?'인물':kind,id)
  const seen=new Set()
  function branch(p,id,rel=''){
   const n=el(p,'div',(rel?rel+'　':'')+text(id),'aBranch')
   if(seen.has(id))return
   seen.add(id)
   for(const [a,b,r] of edges)if(a===id)branch(n,b,r)
  }
  const ids=[...new Set(edges.flatMap(([a,b])=>[a,b]).filter(Boolean))]
  for(const id of ids.filter(id=>!edges.some(([a,b])=>a&&b===id)).concat(ids))if(!seen.has(id))branch(box,id)
 }else if(['거래','소지품'].includes(kind)){
  const sums=new Map()
  for(const r of rows){
   const key=JSON.stringify([r.인물,r.이름||r.화폐])
   sums.set(key,(sums.get(key)||0)+(r.변동==='획득'||r.구분==='수입'?1:-1)*(r.수량||r.금액))
  }
  el(box,'b',kind==='거래'?'보유 잔액':'현재 소지품')
  for(const [k,n] of sums){
   const [uid,id]=JSON.parse(k)
   el(box,'div',label('인물',uid)+'　'+(kind==='거래'?label('화폐',id):id)+'　'+fmt(n))
  }
 }else if(kind==='화폐'){
  const bar=el(box,'div','','aLine'),input=el(bar,'input');input.type='number';input.value=1
  const a=pick(bar,names(kind),rows[0].id,calc),b=pick(bar,names(kind),rows[1]?.id,calc),out=el(bar,'b')
  function calc(){const rate=n=>rows.find(r=>r.id===n.value).기준가;out.textContent='= '+fmt(input.value*rate(a)/rate(b))}
  input.oninput=calc;calc()
 }else box.remove()
}
function render(){
 modal.replaceChildren();point=null
 const map=maps.includes(kind),top=el(modal,'div','','aLine aTop')
 el(top,'b',map?'세계지도':'판타지 설정')
 if(map?tabs.slice(0,-3).some(k=>window.menuVisible(k)):window.menuVisible('세계지도'))btn(top,map?'판타지 설정 ↗':'세계지도 ↗',()=>go(map?tabs.slice(0,-3).find(k=>window.menuVisible(k)):'장소'))
 notice=el(top,'small','')
 el(top,'span','조회 기준')
 const filter=pick(top,[['','전체 회차'],...episodes],cut,v=>{
  if(!leave()){filter.value=cut;return}
  cut=v;edit=null;changed=false;render()
 })
 btn(top,'닫기 ×',close)
 const nav=el(modal,'div','','aLine aTabs')
 for(const k of (map?maps:tabs.slice(0,-3)).filter(k=>k===kind||window.menuVisible(k)))btn(nav,k,()=>go(k),kind===k?'aPrimary':'')
 const grid=el(modal,'div','','aGrid'),left=el(grid,'div'),right=el(grid,'div')
 editor(left)
 if(map)mapPanel(right);else overview(right)
 const bar=el(right,'div','','aLine'),title=el(bar,'b'),search=el(bar,'input')
 search.placeholder='기록 검색'
 const list=el(right,'div','','aList')
 function refresh(){
  list.replaceChildren()
  const rows=(cut?visible(kind):of(kind)).filter(r=>describe(r).includes(search.value)).reverse()
  title.textContent=kind+'　'+rows.length
  if(!rows.length)el(list,'small','표시할 기록이 없습니다.')
  for(const r of rows){
   const cell=el(list,'div','','aLine')
   btn(cell,describe(r)+(extra(r)?'　↗ '+extra(r):''),()=>go(kind,r),'aItem')
   if(kind==='영토')btn(cell,'경계 복사',()=>{if(leave()){edit={...r,id:null,회차:cut};changed=true;render()}})
  }
 }
 search.oninput=refresh;refresh()
}
function points(v){point.value=v;changed=true;draw()}
async function upload(file){
 if(!file||!leave())return
 pending=true;modal.inert=true
 try{
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>16000000)throw Error('16MB 이하 PNG, JPG, WebP를 선택하세요.')
  const im=await createImageBitmap(file),c=doc.createElement('canvas'),f=Math.min(1,2000/Math.max(im.width,im.height))
  c.width=Math.max(1,Math.round(im.width*f));c.height=Math.max(1,Math.round(im.height*f))
  const ctx=c.getContext('2d');ctx.fillStyle='#eee5cc';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(im,0,0,c.width,c.height);im.close()
  if(!confirm('이 지도를 저장할까요? 기존 지점의 상대 위치는 유지됩니다.'))return
  pending=false;await save({...record.value,rows:all(),image:c.toDataURL('image/jpeg',.84),ratio:c.width/c.height})
 }catch(e){alert(e.message)}finally{pending=false;modal.inert=false}
}
function mapPanel(p){
 const bar=el(p,'div','','aLine'),file=el(bar,'input')
 file.type='file';file.accept='image/png,image/jpeg,image/webp';file.hidden=true
 file.onchange=()=>{upload(file.files[0]);file.value=''}
 btn(bar,'지도 업로드',()=>file.click())
 el(bar,'span','가로 km')
 const scale=el(bar,'input');scale.type='number';scale.value=record.value.scale||1000
 btn(bar,'축척 저장',()=>{if(+scale.value>0&&leave())save({...record.value,rows:all(),scale:+scale.value})})
 pick(bar,[['','모든 경로'],...names('인물')],person,v=>{person=v;draw()})
 for(const z of [-1,1])btn(bar,z>0?'＋':'−',()=>{zoom=Math.min(4,Math.max(1,zoom+z*.5));draw()})
 const wrap=el(p,'div','','aScroll');stage=el(wrap,'div','','aStage')
 if(record.value.image)stage.style.backgroundImage='url("'+record.value.image+'")'
 stage.style.aspectRatio=record.value.ratio||1.75
 stage.onclick=e=>{
  if(!point)return
  const b=stage.getBoundingClientRect(),xy=[(e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height].map(v=>Math.min(100,Math.max(0,v*100)).toFixed(3)).join(',')
  points(kind==='장소'?xy:[point.value,xy].filter(Boolean).join(' '))
 }
 detail=el(p,'div','','aSummary');draw()
}
function draw(){
 stage.replaceChildren();stage.style.width=zoom*100+'%'
 const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg')
 stage.append(svg);svg.setAttribute('viewBox','0 0 100 100');svg.setAttribute('preserveAspectRatio','none')
 function line(coords,color,area=false){
  const n=doc.createElementNS(svg.namespaceURI,area?'polygon':'polyline')
  for(const [k,v] of Object.entries({points:coords,stroke:color,fill:area?color:'none','fill-opacity':.24,'stroke-width':2,'vector-effect':'non-scaling-stroke','stroke-dasharray':area?'none':'6 4'}))n.setAttribute(k,v)
  svg.append(n)
 }
 function pin(xy,s,fn,c){
  const [x,y]=xy.split(','),n=fn?btn(stage,s,fn,c):el(stage,'span',s,c)
  n.style.left=x+'%';n.style.top=y+'%'
 }
 const places=of('장소'),find=id=>places.find(x=>x.id===id)
 const moves=visible('이동').filter(r=>!person||person===r.인물)
 const positions=latest(moves,'인물')
 for(const r of latest(visible('영토'),'이름')){
  if(r.id===edit?.id)continue
  line(r.좌표,/^#[0-9a-f]{6}$/i.test(r.색상)?r.색상:'#997337',true)
  pin(r.좌표.split(' ')[0],r.이름+(r.세력?' · '+label('세력',r.세력):''),null,'aLand')
 }
 for(const m of moves)if(find(m.출발)&&find(m.도착))line(find(m.출발).좌표+' '+find(m.도착).좌표,'#9b411b')
 for(const r of places){
  if(r.id===edit?.id)continue
  const here=positions.filter(x=>x.도착===r.id).map(x=>label('인물',x.인물))
  pin(r.좌표,({'국가':'♛','던전':'◆','성':'♜'}[r.유형]||'●')+' '+r.이름+(here.length?' · '+here.join(', '):''),e=>{
   e.stopPropagation();focus=r.id;draw()
  },'aPin'+(focus===r.id?' chosen':''))
 }
 if(point?.value){
  line(point.value,'#c14219',kind==='영토')
  point.value.split(' ').forEach((xy,i)=>pin(xy,i+1,null,'aVertex'))
 }
 detail.replaceChildren()
 const loc=find(focus)
 if(loc){
  const bar=el(detail,'div','','aLine')
  el(bar,'b',describe(loc));btn(bar,'장소 수정',()=>go('장소',loc))
  for(const m of moves.filter(x=>x.도착===focus||x.출발===focus))el(detail,'div',describe(m)+' '+journey(m))
  for(const e of items.filter(x=>x.kind==='사건'&&x.장소===loc.이름&&(!cut||order(x.회차)<=order(cut))))el(detail,'div','사건 · '+e.name+' '+(e.참여인물||[]).map(id=>label('인물',id)).join(', ')+' '+(e.설명||''))
 }else el(detail,'small','장소 표식을 누르면 관련 사건과 이동 기록이 표시됩니다. 거리는 평면 직선 기준입니다.')
}
})()
