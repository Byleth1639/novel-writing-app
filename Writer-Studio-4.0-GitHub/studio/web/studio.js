'use strict'
const studio=(()=>{
  const pages={인물:'등장인물',세계관:'세계관',관계:'인물 관계도',사건:'타임라인',플롯:'플롯 보드',복선:'복선',정보:'정보 추적',아이디어:'아이디어 보관함'}
  const statuses=['작성 예정','작성 중','작성 완료']
  const common={별칭:'',설명:'memo',태그:'',이미지:'image',관련인물:'*인물',관련설정:'*세계관',관련사건:'*사건',최초등장:'@회차',관련원고:'*원고'}
  const condition={위치:'',신체상태:'',감정:'',생존:['생존','사망','불명'],소지품:'',능력:'',성장과정:'memo'}
  const schemas={
    인물:{...common,나이:'',외모:'',성격:'',말투:'',가치관:'',목표:'',과거:'memo',약점:'',소속:'',인간관계:'memo',등장회차:'*회차',...condition},
    상태:{인물:'@인물',회차:'@회차',...condition,설명:'memo'},
    세계관:{분류:'+국가|도시 및 마을|지리 및 장소|종족|조직 및 세력|종교|역사|마법 체계|능력 및 기술|무기 및 아이템|세계관 법칙',...common},
    관계:{출발:'@인물',대상:'@인물',방향:['상호','일방'],시작:'@회차',종료:'@회차',설명:'memo'},
    사건:{발생시각:'number',지속시간:'number',공개순서:'number',회차:'@회차',유형:['일반','회상','시간 이동','동시 사건','시점 전환'],시점:'@인물',장소:'',참여인물:'*인물',설명:'memo'},
    플롯:{상태:statuses,유형:['장면','사건','회차','미래 계획','스토리 아크'],줄거리:['메인','서브'],아크:'',색상:'color',태그:'',회차:'@회차',관련인물:'*인물',관련설정:'*세계관',관련사건:'*사건',연결카드:'*플롯',설명:'memo'},
    복선:{상태:['계획','배치 완료','부분 회수','회수 완료','폐기'],중요도:['보통','높음','낮음'],배치:'@회차',회수예정:'@회차',실제회수:'@회차',관련인물:'*인물',관련사건:'*사건',설명:'memo'},
    정보:{관점:['등장인물','작가','독자'],인물:'@인물',인지:['알고 있음','모름','잘못 알고 있음','의심','비밀'],획득회차:'@회차',획득시점:'',전달자:'@인물',관련사건:'*사건',설명:'memo'},
    아이디어:{사용:['미사용','사용함'],분류:'',태그:'',회차:'@회차',관련인물:'*인물',관련설정:'*세계관',설명:'memo'}
  }
  const names={관계:'관계 유형',정보:'사실',상태:'변화 요약',아이디어:'아이디어',복선:'복선 내용'}
  const hints={관계:'같은 시간에 유효한 관계만 보려면 회차를 선택하세요. 인물을 누르면 상세 정보가 열립니다.',사건:'발생시각과 지속시간은 작품 내 같은 단위로 입력하세요. 예를 들어 첫날 정오는 12, 다음 날 정오는 36입니다.',플롯:'카드를 끌어 순서를 바꾸거나 다른 열에 놓으세요.',복선:'작품의 마지막 회차를 기준으로 회수 예정일과 방치 기간을 확인합니다.',인물:'인물을 등록한 뒤 회차별 상태를 기록하세요. 별칭은 쉼표로 구분합니다.'}
  let project, revision, items=[], page='', filter='', term='', chapters=[], manuscripts=[], locked=false, threshold=10
  const all=k=>items.filter(x=>x.kind===k)
  const get=id=>items.find(x=>x.uid===id)
  const chapter=id=>chapters.findIndex(n=>n.id===Number(id))
  const label=id=>get(id)?.name||manuscripts.find(n=>n.id===Number(id))?.title||'삭제된 항목'
  const make=(p,tag,text='',cls='')=>{
    const e=document.createElement(tag)
    e.textContent=text
    e.className=cls
    p.append(e)
    return e
  }
  function btn(p,text,fn,cls=''){
    const b=make(p,'button',text,cls)
    b.type='button'
    b.onclick=fn
    return b
  }
  function options(el,values){
    for(const v of values) el.add(Array.isArray(v)?new Option(v[1],v[0]):new Option(v))
  }
  async function load(){
    $('preview').replaceChildren()
    show('')
    if(!current){project=null;items=[];return}
    manuscripts=[]
    function collect(id){
      for(const n of childNodesByParent.get(id)||[]){manuscripts.push(n);collect(n.id)}
    }
    collect(root)
    chapters=manuscripts.filter(n=>n.kind==='회차')
    if(project!==root){
      project=null
      items=[]
      const book=await api('entries',{id:root})
      items=book.items
      revision=book.revision
      project=root
    }
    context()
  }
  async function commit(put,remove=[]){
    if(locked||!project||project!==root)throw Error('작품을 다시 열어 주세요.')
    locked=true
    try{
      revision=await api('commit',{id:project,revision,put,remove})
      items=items.filter(x=>!remove.includes(x.uid))
      for(const v of put){
        const i=items.findIndex(x=>x.uid===v.uid)
        if(i<0)items.push(v)
        else items[i]=v
      }
      $('status').textContent='✓ 설정 저장됨'
      if(page==='세계관'){
        const f=$('filter')
        f.replaceChildren()
        options(f,[['','전체 분류'],...new Set(all('세계관').map(x=>x.분류))])
        if(!all('세계관').some(x=>x.분류===filter))filter=''
        f.value=filter
      }
      render()
      context()
    }finally{locked=false}
  }
  function field(form,key,type,value,uid){
    const line=make(form,String(type).startsWith('*')?'div':'label',key==='name'?(names[form.dataset.kind]||'이름')+' *':key)
    let input
    if(Array.isArray(type)){
      input=make(line,'select')
      options(input,type)
    }else if(type.startsWith('@')||type.startsWith('*')){
      const source=type.slice(1)
      const choices=source==='원고'?manuscripts:source==='회차'?chapters:all(source)
      if(type.startsWith('*')){
        line.className='wide'
        const group=make(line,'div','','choices')
        for(const x of choices.filter(x=>!uid||x.uid!==uid)){
          const l=make(group,'label')
          const c=make(l,'input')
          c.type='checkbox'
          c.name=key
          c.value=x.uid||x.id
          c.checked=value?.includes(c.value)||false
          l.append(x.name||x.title)
        }
        if(!group.children.length)make(group,'small',source+' 등록 후 연결할 수 있습니다.')
        return
      }
      input=make(line,'select')
      options(input,[['','선택 안 함'],...choices.map(x=>[x.uid||x.id,x.name||x.title])])
    }else if(type==='memo'){
      line.className='wide'
      input=make(line,'textarea')
      input.rows=3
    }else if(type==='image'){
      input=make(line,'input')
      input.type='file'
      input.accept='image/png,image/jpeg,image/webp'
      if(value){
        make(line,'img').src=value
        btn(line,'이미지 제거',e=>{input.dataset.clear='1';e.target.previousSibling.remove();e.target.remove()})
      }
    }else{
      input=make(line,'input')
      if(type.startsWith('+')){
        const list=make(line,'datalist')
        list.id='suggest'+key
        input.setAttribute('list',list.id)
        for(const v of new Set([...type.slice(1).split('|'),...all(form.dataset.kind).map(x=>x[key]).filter(Boolean)])){
          make(list,'option').value=v
        }
      }else input.type=type||'text'
      if(type==='number')input.step='any'
      if(key==='지속시간')input.min=0
      if(type==='color')input.value='#508672'
    }
    input.name=key
    if(value!=null&&type!=='image')input.value=value
    if(key==='name'||type==='number'&&key!=='지속시간'||form.dataset.kind==='상태'&&['인물','회차'].includes(key)||['출발','대상','분류'].includes(key)&&form.dataset.kind!=='아이디어')input.required=true
  }
  function edit(kind,entry={},defaults={}){
    const box=$('record'), form=$('fields')
    form.replaceChildren()
    form.dataset.kind=kind
    $('formTitle').textContent=(pages[kind]||'회차별 상태')+(entry.uid?' 수정':' 추가')
    const fields={name:kind==='관계'?'+가족|친구|동료|적대|연인|스승과 제자|상하 관계|배신':'',...schemas[kind]}
    for(const [key,type] of Object.entries(fields))field(form,key,type,entry[key]??defaults[key],entry.uid)
    $('issue').textContent=''
    if(kind==='상태'&&!chapters.length)$('issue').textContent='먼저 왼쪽 원고 목록에 회차를 추가하세요.'
    if(kind==='관계'&&all('인물').length<2)$('issue').textContent='먼저 등장인물을 두 명 이상 등록하세요.'
    form.oninput=()=>box.dataset.modified='yes'
    box.dataset.modified=''
    $('erase').hidden=!entry.uid
    $('erase').onclick=async()=>{
      const linked=items.filter(x=>x.uid!==entry.uid&&Object.values(x).some(v=>v===entry.uid||Array.isArray(v)&&v.includes(entry.uid)))
      if(linked.some(x=>x.card!==entry.uid)){
        $('issue').textContent='먼저 연결을 해제하세요 · '+linked.map(x=>x.kind+' '+x.name).join(', ')
        return
      }
      if(await ask('「'+entry.name+'」 항목을 삭제할까요?','삭제')){
        try{
          const unlinked=linked.map(x=>({...x,card:null,사용:'미사용'}))
          await commit(unlinked,[entry.uid])
          box.close()
        }catch(e){$('issue').textContent=e.message}
      }
    }
    form.onsubmit=async e=>{
      e.preventDefault()
      if(locked)return
      const data=new FormData(form)
      const result={...entry,kind,uid:entry.uid||crypto.randomUUID()}
      try{
        for(const [key,type] of Object.entries(fields)){
          if(type==='image'){
            const file=data.get(key)
            if(form.elements[key].dataset.clear)delete result[key]
            if(file.size){
              if(file.size>2000000||!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error('2MB 이하 PNG, JPEG, WebP를 선택하세요.')
              result[key]=await new Promise((resolve,reject)=>{
                const reader=new FileReader()
                reader.onload=()=>resolve(reader.result)
                reader.onerror=()=>reject(Error('이미지를 읽지 못했습니다.'))
                reader.readAsDataURL(file)
              })
            }
          }else result[key]=String(type).startsWith('*')?data.getAll(key):data.get(key).trim()
        }
        if(!result.name)throw Error('이름이나 내용을 입력하세요.')
        if(kind==='관계'&&(result.출발===result.대상||result.종료&&chapter(result.시작)>chapter(result.종료)))throw Error('서로 다른 인물과 올바른 회차 범위를 선택하세요.')
        if(kind==='정보'&&result.관점==='등장인물'&&!result.인물)throw Error('정보를 가진 인물을 선택하세요.')
        if(kind==='정보'&&result.관점!=='등장인물')result.인물=''
        if(kind==='상태'&&all(kind).some(x=>x.uid!==result.uid&&x.인물===result.인물&&x.회차===result.회차))throw Error('같은 회차의 기존 상태를 수정하세요.')
        if(kind==='복선'){
          if([result.실제회수,result.회수예정].some(id=>id&&chapter(id)<chapter(result.배치)))throw Error('회수 회차는 배치 회차보다 앞설 수 없습니다.')
          if(result.실제회수)result.상태='회수 완료'
        }
        await commit([result])
        box.close()
      }catch(err){$('issue').textContent=err.message}
    }
    if(!box.open)box.showModal()
    box.scrollTop=0
    form.elements.namedItem('name').focus()
  }
  function describe(x){
    return Object.entries(schemas[x.kind]).flatMap(([key,type])=>{
      const v=x[key]
      if(!v?.length||['image','color'].includes(type))return []
      const val=Array.isArray(v)?v.map(label).join(', '):String(type).startsWith('@')?label(v):v
      return [key+' '+val]
    }).join('  ·  ')
  }
  function flags(x){
    if(x.kind==='사건'){
      const overlap=all('사건').filter(y=>x.uid!==y.uid&&x.장소&&y.장소&&x.장소!==y.장소&&
        x.참여인물.some(id=>y.참여인물.includes(id))&&
        (+x.발생시각===+y.발생시각||+x.발생시각<+y.발생시각+Number(y.지속시간)&&+y.발생시각<+x.발생시각+Number(x.지속시간)))
      return overlap.length?'동일 인물의 장소 중복 확인 · '+overlap.map(y=>y.name).join(', '):''
    }
    if(x.kind==='복선'&&!['회수 완료','폐기'].includes(x.상태)){
      const age=chapters.length-1-chapter(x.배치)
      if(chapter(x.회수예정)>=0&&chapter(x.회수예정)<chapters.length-1)return '회수 예정 회차 지남'
      if(chapter(x.배치)>=0&&age>=threshold)return age+'회 경과'
    }
    return ''
  }
  function card(p,x){
    const c=make(p,'div','','entry')
    if(x.이미지)make(c,'img').src=x.이미지
    btn(c,x.name,()=>edit(x.kind,x),'entryTitle')
    make(c,'div',describe(x),'summary')
    if(flags(x))make(c,'p','⚠ '+flags(x),'warn')
    if(x.kind==='인물'){
      btn(c,'인물별 정보 ↗',()=>window.characterSheet(x.uid))
      for(const r of all('관계').filter(r=>r.출발===x.uid||r.대상===x.uid)){
        btn(c,r.name+' · '+label(r.출발===x.uid?r.대상:r.출발),()=>edit('관계',r))
      }
      const history=all('상태').filter(v=>v.인물===x.uid).sort((a,b)=>chapter(a.회차)-chapter(b.회차))
      history.forEach((v,i)=>{
        btn(c,label(v.회차)+' · '+v.name+' · '+describe(v),()=>edit('상태',v),'historyRow')
        if(/부상|골절|중상/.test(history[i-1]?.신체상태)&&/정상|건강/.test(v.신체상태)&&!/회복|치료/.test(v.설명+v.name))make(c,'small','⚠ 부상 회복 과정 확인','warn')
      })
      btn(c,'＋ 회차별 상태',()=>edit('상태',{}, {인물:x.uid,회차:episodeOf(current.id)?.id||''}))
    }
    if(x.kind==='아이디어'&&!x.card)btn(c,'플롯으로 전환',async()=>{
      const uid=crypto.randomUUID()
      try{
        await commit([{...x,card:uid,사용:'사용함'},{kind:'플롯',uid,name:x.name,상태:statuses[0],유형:'미래 계획',줄거리:'메인',색상:'#508672',태그:x.태그,관련인물:x.관련인물,관련설정:x.관련설정,회차:x.회차,설명:x.설명}])
        show('플롯')
      }catch(e){report(e)}
    })
    for(const id of [x.card,...(x.연결카드||[]),...(x.관련사건||[]),...(x.관련설정||[]),...(x.관련인물||[])].filter(Boolean)){
      const target=get(id)
      if(target)btn(c,'↗ '+target.name,()=>edit(target.kind,target))
    }
    for(const id of new Set([x.회차,x.획득회차,x.배치,x.최초등장,...(x.관련원고||[])].filter(Boolean))){
      if(manuscripts.some(n=>n.id===+id))btn(c,'원고 ↗ '+label(id),run(()=>openNode(+id)))
    }
    return c
  }
  function graph(p,edges){
    const people=all('인물')
    if(!people.length)return
    const frame=make(p,'div','','graph')
    const size=Math.max(360,people.length*68)
    const board=make(frame,'div')
    board.style.cssText='position:relative;width:'+size+'px;height:'+size+'px;margin:auto'
    const points=new Map()
    people.forEach((x,i)=>{
      const a=i*2*Math.PI/people.length-Math.PI/2
      const r=people.length===1?0:size/2-66
      const pos=[size/2+r*Math.cos(a),size/2+r*Math.sin(a)]
      points.set(x.uid,pos)
      btn(board,x.name,()=>edit('인물',x),'vertex').style.cssText='left:'+pos[0]+'px;top:'+pos[1]+'px'
    })
    const pairs=new Map()
    for(const x of edges){
      if(!points.has(x.출발)||!points.has(x.대상))continue
      const [a,b]=points.get(x.출발), [c,d]=points.get(x.대상)
      const key=[x.출발,x.대상].sort().join()
      const count=pairs.get(key)||0
      pairs.set(key,count+1)
      const line=make(board,'div','','edge')
      line.style.cssText='left:'+a+'px;top:'+b+'px;width:'+Math.hypot(c-a,d-b)+'px;transform:rotate('+Math.atan2(d-b,c-a)+'rad)'
      const caption=btn(board,x.name+(x.방향==='일방'?' → '+label(x.대상):''),()=>edit('관계',x),'edgeLabel')
      caption.style.cssText='left:'+(a+c)/2+'px;top:'+((b+d)/2+count*29)+'px'
    }
  }
  async function move(uid,status,before){
    if(uid===before||locked)return
    const list=all('플롯').sort((a,b)=>(a.order||0)-(b.order||0))
    const moving=list.find(x=>x.uid===uid)
    if(!moving)return
    const next=list.filter(x=>x!==moving)
    next.splice(before?next.findIndex(x=>x.uid===before):next.length,0,{...moving,상태:status})
    try{await commit(next.map((x,order)=>({...x,order})))}
    catch(e){report(e)}
  }
  function board(p,list){
    const lanes=make(p,'div','','lanes')
    for(const status of statuses){
      const col=make(lanes,'div','','lane')
      const group=list.filter(x=>x.상태===status).sort((a,b)=>(a.order||0)-(b.order||0))
      make(col,'b',status+'  '+group.length)
      col.ondragover=e=>e.preventDefault()
      col.ondrop=e=>{
        e.preventDefault()
        move(e.dataTransfer.getData('text/plain'),status,e.target.closest('.entry')?.dataset.uid)
      }
      for(const [i,x] of group.entries()){
        const c=card(col,x)
        c.style.borderTop='4px solid '+x.색상
        c.draggable=true
        c.dataset.uid=x.uid
        c.ondragstart=e=>e.dataTransfer.setData('text/plain',x.uid)
        if(i)btn(c,'↑ 위로',()=>move(x.uid,status,group[i-1].uid))
        if(i<group.length-1)btn(c,'↓ 아래로',()=>move(x.uid,status,group[i+2]?.uid))
      }
      btn(col,'＋ 카드',()=>edit('플롯',{}, {상태:status}))
    }
  }
  function render(){
    if(!page)return
    const p=$('records')
    p.replaceChildren()
    let list=all(page).filter(x=>(x.name+' '+describe(x)).toLowerCase().includes(term.toLowerCase()))
    if(page==='관계'){
      if(filter)list=list.filter(x=>(!x.시작||chapter(x.시작)<=chapter(filter))&&(!x.종료||chapter(x.종료)>=chapter(filter)))
      graph(p,list)
    }
    if(page==='사건'){
      const key=filter||'발생시각'
      list.sort((a,b)=>a[key]-b[key])
    }
    if(page==='복선'&&filter)list=list.filter(x=>filter==='주의'?flags(x):!['폐기','회수 완료'].includes(x.상태))
    if(page==='정보'&&filter)list=list.filter(x=>x.관점===filter||x.인물===filter)
    if(page==='아이디어'&&filter)list=list.filter(x=>x.사용===filter)
    if(page==='세계관'&&filter)list=list.filter(x=>x.분류===filter)
    $('total').textContent=list.length+'건'
    if(page==='플롯')return board(p,list)
    if(!list.length)make(p,'p',term||filter?'조건에 맞는 항목이 없습니다.':'아직 등록한 항목이 없습니다. 위의 추가 버튼으로 시작하세요.','blank')
    for(const x of list)card(p,x)
  }
  function show(k){
    window.shellPage?.(k);page=k
    document.body.classList.toggle('planning',!!k)
    $('desk').hidden=!k
    $('workspace').hidden=!!k||!current
    for(const b of $('pages').children)b.classList.toggle('selected',b.dataset.page===k)
    if(!k)return
    $('desk').scrollTop=0
    term=filter=$('lookup').value=''
    $('heading').textContent=pages[k]
    $('newEntry').textContent='＋ '+k+' 추가'
    $('hint').textContent=hints[k]||''
    const f=$('filter')
    f.replaceChildren()
    const values={
      관계:[['','전체 회차'],...chapters.map(x=>[x.id,x.title])],
      사건:[['발생시각','세계 시간순'],['공개순서','독자 공개순']],
      정보:[['','모든 관점'],'작가','독자','등장인물',...all('인물').map(x=>[x.uid,x.name])],
      복선:[['','전체 상태'],['미회수','미회수'],['주의','장기 방치 · 기한 경과']],
      세계관:[['','전체 분류'],...new Set(all('세계관').map(x=>x.분류))],
      아이디어:[['','전체'],'미사용','사용함']
    }[page]
    f.hidden=!values
    if(values)options(f,values)
    $('age').hidden=k!=='복선'
    render()
  }
  function context(){
    const p=$('related')
    p.replaceChildren()
    if(!current)return
    const episode=episodeOf(current.id)
    const ref=String(episode?.id||current.id)
    for(const x of items){
      if(['상태','정보','사건'].includes(x.kind)&&[x.회차,x.획득회차].includes(ref)){
        btn(p,x.kind+' · '+x.name,()=>edit(x.kind,x)).title=describe(x)
      }
      if(!['인물','세계관','복선'].includes(x.kind))continue
      const match=[x.name,...(x.별칭||'').split(',')].some(s=>s.trim()&&body.value.includes(s.trim()))
      if(match||[x.배치,x.회수예정,x.최초등장,...(x.관련원고||[]),...(x.등장회차||[])].some(v=>v===String(current.id)||v===ref)){
        btn(p,x.kind+' · '+x.name,()=>edit(x.kind,x)).title=describe(x)
      }
    }
  }
  body.addEventListener('click',()=>{
    if(body.selectionStart!==body.selectionEnd)return
    const text=body.value,pos=body.selectionStart
    const hit=items.find(x=>['인물','세계관'].includes(x.kind)&&[x.name,...(x.별칭||'').split(',')].some(s=>{
      const word=s.trim()
      const start=text.lastIndexOf(word,pos)
      return word&&start>=0&&start+word.length>=pos
    }))
    const preview=$('preview')
    preview.replaceChildren()
    if(hit)btn(preview,hit.name+' · '+(hit.설명||hit.성격||hit.분류||'설정 열기').slice(0,44),()=>edit(hit.kind,hit))
  })
  for(const [k,v] of Object.entries({'':'원고',...pages})){
    btn($('pages'),v,run(async()=>{
      if(project!==root)await load()
      show(k)
    })).dataset.page=k
  }
  $('newEntry').onclick=()=>edit(page)
  $('cancelRecord').onclick=async()=>{
    if(!$('record').dataset.modified||await ask('저장하지 않은 내용을 버릴까요?','버리기'))$('record').close()
  }
  $('record').oncancel=e=>{e.preventDefault();$('cancelRecord').click()}
  $('lookup').oninput=e=>{term=e.target.value;render()}
  $('filter').onchange=e=>{filter=e.target.value;render()}
  $('limit').onchange=e=>{threshold=Math.max(1,+e.target.value);render()}
  $('quick').onclick=()=>edit('아이디어',{}, {회차:episodeOf(current.id)?.id||'',name:body.value.slice(body.selectionStart,body.selectionEnd)})
  function propose(kind,f,src){
    const episode=episodeOf(src.node)
    const id=episode?String(episode.id):''
    const person=all('인물').find(x=>f.quote.includes(x.name))
    const existing=all(kind).find(x=>x.name===f.name)
    const note=f.reason+'\n원문 출처 · '+src.title+' · '+(src.pos+src.text.indexOf(f.quote)+1)+'번째 문자\n“'+f.quote+'”'
    const defaults={name:f.name,설명:note,관련원고:[String(src.node)],최초등장:id,회차:id,배치:id,시작:id,획득회차:id,인물:person?.uid,분류:({location:'지리 및 장소',object:'무기 및 아이템',ability:'능력 및 기술'})[f.kind]||'기타'}
    if(existing&&['인물','세계관'].includes(kind)){
      edit(kind,{...existing,설명:[existing.설명,note].filter(Boolean).join('\n')})
    }else edit(kind,{},defaults)
  }
  return {load,context,propose,edit,show,items:()=>items,people:()=>all('인물').map(x=>x.name)}
})()
