'use strict'
const production=(()=>{
  const box=$('panel'), main=$('content'), notice=$('notice')
  function make(p,tag,text='',cls=''){
    const e=document.createElement(tag)
    e.textContent=text
    e.className=cls
    p.append(e)
    return e
  }
  function btn(p,text,fn,cls=''){
    const b=make(p,'button',text,cls)
    b.onclick=async()=>{
      b.disabled=true
      try{await fn()}catch(e){notice.textContent=e.message}
      finally{b.disabled=false}
    }
    return b
  }
  function select(p,label,values,initial){
    const e=make(p,'select')
    e.setAttribute('aria-label',label)
    for(const v of values)e.add(Array.isArray(v)?new Option(v[1],v[0]):new Option(v))
    if(initial!=null)e.value=initial
    return e
  }
  function field(p,label,value='',type='text'){
    const l=make(p,'label',label+' ')
    const e=make(l,'input')
    e.type=type
    e.value=value
    return e
  }
  function download(blob,name){
    const a=document.createElement('a')
    a.href=URL.createObjectURL(blob)
    a.download=name.replace(/[\\/:*?"<>|]/g,'_')
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
  const overview=()=>api('prod-overview',{project:root})
  async function save(node,kind,record,value){
    const updated=await api('prod-put',{node,kind,revision:record.revision,value})
    Object.assign(record,updated)
    notice.textContent='✓ 저장됨'
  }
  async function panel(name,render){
    if(busy)return
    await flush()
    $('panelName').textContent=name==='집필 통계'?'집필 통계·목표':name
    main.replaceChildren()
    notice.textContent=''
    if(!box.open)box.showModal()
    box.scrollTop=0
    try{await render()}catch(e){notice.textContent=e.message}
  }
  let canClose=()=>true,unsaved=()=>false
  $('dismiss').onclick=async()=>{if(await canClose())box.close()}
  box.oncancel=e=>{e.preventDefault();$('dismiss').click()}
  box.onclose=()=>{canClose=()=>true;unsaved=()=>false}

  async function compare(list,id){
    const l=$('beforeVersion'),r=$('afterVersion')
    l.replaceChildren()
    r.replaceChildren(new Option('현재 원고',''))
    list.forEach(v=>{
      const name='#'+v.id+' · '+new Date(v.saved.replace(' ','T')+'Z').toLocaleString()
      l.add(new Option(name,v.id))
      r.add(new Option(name,v.id))
    })
    l.value=id
    let ticket=0
    async function update(){
      const seq=++ticket
      $('restore').disabled=true
      const diff=await api('prod-compare',{node:current.id,left:+l.value,right:+r.value})
      if(seq!==ticket)return
      const counts=[0,0]
      ;['old','now'].forEach((target,i)=>{
        const p=$(target)
        p.replaceChildren()
        for(const row of diff){
          const s=row[i+1]
          if(row[0]==='equal')p.append(s)
          else if(s){
            counts[i]+=Array.from(s).length
            make(p,i?'ins':'del',s)
          }
        }
      })
      $('delta').textContent='삭제 '+counts[0]+'자 · 추가 '+counts[1]+'자'
      $('restore').disabled=false
    }
    l.onchange=r.onchange=()=>update().catch(e=>$('delta').textContent=e.message)
    bind('restore',async()=>{
      if(!await ask('왼쪽 버전으로 현재 원고를 복원할까요? 현재 내용도 이전 버전에 보관됩니다.','복원'))return
      const old=await api('version',{id:+l.value})
      if(old.node!==current.id)throw Error('잘못된 원고입니다.')
      await api('save',{...current,title:old.title,body:old.body,backup:true})
      dialog.close()
      await openNode(current.id)
    })
    await update()
    dialog.showModal()
  }
  async function history(){
    const list=await api('versions',current)
    if(!list.length){
      if(!await ask('저장된 버전이 없습니다. 현재 원고를 첫 버전으로 저장할까요?','버전 저장'))return
      await api('snapshot',current)
      await versions()
      return history()
    }
    await compare(list,list[0].id)
  }

  async function archives(){
    main.replaceChildren()
    make(main,'p','작품별로 원고, 이전 버전, 설정과 이미지, 장면 보드, 연재 계획, 통계를 보관합니다. 복구하면 새 작품이 생깁니다.')
    make(main,'small','백업은 암호화되지 않습니다. 신뢰하는 .wstudio 파일만 열어 주세요.')
    const row=make(main,'div','','row')
    if(current)btn(row,'현재 작품 백업',async()=>{
      await api('archive-save',{project:root})
      notice.textContent='✓ 작품 백업 완료'
      await archives()
    },'primary')
    const f=field(row,'백업 파일','','file')
    f.accept='.wstudio'
    async function restore(op,p){
      if(!await ask('기존 작품을 유지하고 새 사본으로 가져올까요?','사본 복구'))return
      const id=await api(op,p)
      await openNode(id)
      box.close()
      $('status').textContent='✓ 복구 완료'
    }
    btn(row,'파일에서 복구',()=>{
      if(!f.files.length)throw Error('백업 파일을 선택하세요.')
      return restore('archive-upload',f.files[0])
    })
    make(main,'h3',document.documentElement.dataset.cloud?'Atlas에 저장된 백업':'이 컴퓨터의 백업')
    const list=await api('archive-list')
    if(!list.length)make(main,'p','아직 백업이 없습니다.')
    for(const item of list){
      const r=make(main,'div','','row entry')
      make(r,'b',item.title)
      make(r,'small',item.date+' · '+item.count+'개 원고 항목')
      btn(r,'내보내기',async()=>download(await api('archive-download',item),item.title+'-'+item.name))
      btn(r,'사본 복구',()=>restore('archive-restore',item))
    }
  }

  const publishNow=btn(document.querySelector('footer'),'연재하기 ↗',()=>panel('자유연재',release),'primary')
  publishNow.id='publishShortcut'
  $('remove').before(publishNow)
  async function release(){
    const {episodes}=await overview()
    if(!episodes.length){make(main,'p','원고 목록에서 회차를 먼저 추가하세요.');return}
    const bar=make(main,'div','','row')
    const choice=select(bar,'회차',episodes.map(x=>[x.id,x.title]))
    let n=current
    while(n&&n.kind!=='회차')n=nodes.find(x=>x.id===n.parent)
    if(n)choice.value=n.id
    else choice.add(new Option('회차 선택','',true,true),0)
    const layout=make(main,'div','','publish')
    const controls=make(layout,'div')
    const name=field(controls,'연재 제목')
    const state=select(controls,'준비 상태',['집필 중','작성 완료','교정 완료','연재 예정','연재 완료'])
    const date=field(controls,'연재 일시','','datetime-local')
    const format=select(controls,'문단 간격',['원문 그대로','문단 사이 한 줄','대사와 서술 사이 한 줄','빈 줄 제거','연속된 빈 줄 정리','문단마다 두 줄 띄우기'])
    const width=select(controls,'화면 너비',['320px','360px','375px','390px','412px','430px','480px','600px'],'375px')
    const count=make(controls,'b')
    const phone=make(layout,'div','','phone')
    let episode,raw='',text='',changed=false
    unsaved=()=>changed
    canClose=()=>!changed||ask('저장하지 않은 연재 설정을 닫을까요?','닫기')
    function paint(){
      phone.replaceChildren()
      phone.style.width=width.value
      make(phone,'h3',name.value)
      const dialogue=s=>/^\s*["“‘「『]/.test(s)
      const lines=raw.split('\n').filter(x=>x.trim())
      text=raw
      if(format.selectedIndex===3)text=lines.join('\n')
      else if(format.selectedIndex===4)text=raw.replace(/\n(?:[ \t]*\n){2,}/g,'\n\n')
      else if(format.selectedIndex===5)text=lines.join('\n\n\n')
      else if(format.selectedIndex)text=lines.map((s,i)=>i===0?s:(format.selectedIndex===1||dialogue(lines[i-1])!==dialogue(s)?'\n\n':'\n')+s).join('')
      let long=0
      for(const s of text.split('\n')){
        const line=make(phone,'div',s||'\u00a0',dialogue(s)?'speech':'')
        if(Array.from(s).length>200){line.classList.add('lengthy');long++}
      }
      count.textContent=Array.from(text).length.toLocaleString()+'자 · 공백 제외 '+Array.from(text.replace(/\s/g,'')).length+'자 · 200자 초과 문단 '+long+'개'
    }
    async function load(){
      if(!choice.value)return
      const id=+choice.value
      const manuscript=await api('prod-episode',{node:id,project:root})
      if(+choice.value!==id)return
      episode=episodes.find(x=>x.id===id)
      raw=manuscript
      name.value=episode.value.title||episode.title
      state.value=episode.value.state||'집필 중'
      date.value=episode.value.date||''
      format.selectedIndex=episode.value.format||0
      changed=false
      paint()
    }
    choice.onchange=async()=>{
      if(!await canClose()){choice.value=episode?.id||'';return}
      await load()
    }
    for(const e of [name,state,date,format])e.oninput=()=>{changed=true;paint()}
    width.onchange=paint
    btn(controls,'연재 설정 저장',async()=>{
      const target=episode
      if(!target||target.id!==+choice.value)throw Error('회차를 선택하세요.')
      const values=()=>({title:name.value,state:state.value,date:date.value,format:format.selectedIndex})
      const sent=values()
      await save(target.id,'release',target,sent)
      if(episode===target)changed=JSON.stringify(values())!==JSON.stringify(sent)
      schedule()
    },'primary')
    const publish=make(controls,'div','','distribution')
    controls.insertBefore(publish,state)
    const prefix='dest.'+(document.documentElement.dataset.user||'local')+'.'+root+'.'
    const platforms={
      '즐겨찾기 자동 입력 · 복사':{'munpia.com':'문피아','novelpia.com':'노벨피아'},
      '국내 · 복사 후 이동':{'joara.com':'조아라','novel.naver.com':'네이버 웹소설','postype.com':'포스타입','brunch.co.kr':'브런치스토리','blog.naver.com':'네이버 블로그','tistory.com':'티스토리'},
      '해외 · 복사 후 이동':{'wattpad.com':'Wattpad','royalroad.com':'Royal Road','webnovel.com':'WebNovel','scribblehub.com':'Scribble Hub','kakuyomu.jp':'카쿠요무','syosetu.com':'소설가가 되자','pixiv.net':'pixiv','medium.com':'Medium','substack.com':'Substack'},
      '기타':{custom:'직접 입력'}
    }
    const sites=Object.assign({},...Object.values(platforms))
    const site=select(publish,'연재 플랫폼',[])
    for(const [label,items] of Object.entries(platforms)){
      const group=make(site,'optgroup')
      group.label=label
      for(const [domain,title] of Object.entries(items))group.append(new Option(title,domain))
    }
    const lastSite=localStorage.getItem(prefix+'last')
    site.value=Object.hasOwn(sites,lastSite)?lastSite:'munpia.com'
    const canAuto=()=>['munpia.com','novelpia.com'].includes(site.value)
    const manual=make(publish,'small','본문을 복사해 새 탭을 엽니다. 붙여넣은 뒤 사이트에서 직접 등록하세요.')
    const config=make(publish,'details')
    const summary=make(config,'summary','글쓰기 주소 설정')
    const address=field(config,'이 작품의 새 회차 글쓰기 주소','','url')
    address.placeholder='https://…'
    make(config,'small','연재 사이트에서 빈 회차 작성 화면의 주소를 붙여 넣으세요. 이 브라우저에 작품별로 저장됩니다. 임시 로그인 링크는 사용하지 마세요.')
    const key=()=>prefix+site.value
    function restore(){
      let saved
      try{saved=JSON.parse(localStorage.getItem(key()))}catch{}
      address.value=Array.isArray(saved)?saved[0]||'':''
      config.open=!address.value
      manual.hidden=canAuto()
      mark.hidden=autoButton.hidden=autoHelp.hidden=!canAuto()
      copyOpen.classList.toggle('primary',!canAuto())
      installed()
      summary.textContent=sites[site.value]+' 글쓰기 주소 '+(address.value?'변경':'설정')
      notice.textContent=''
    }
    function saveAddress(){
      let u
      try{u=new URL(address.value.trim())}catch{config.open=true;address.focus();throw Error('새 회차 글쓰기 주소를 입력하세요.')}
      if(u.protocol!=='https:'||u.username||u.password||u.port||
        (site.value!=='custom'&&!(u.hostname===site.value||u.hostname.endsWith('.'+site.value)))||
        [...u.searchParams.keys()].some(k=>/^(access_token|token|password|session|code|api_key|auth|secret)$/i.test(k))||
        /(?:^|[?&#])(access_token|token|password|session|code|api_key|auth|secret)=/i.test(u.hash)){
        config.open=true;throw Error(sites[site.value]+'의 안전한 글쓰기 주소를 확인하세요.')
      }
      localStorage.setItem(key(),JSON.stringify([u.href]))
      localStorage.setItem(prefix+'last',site.value)
      restore()
      return u.href
    }
    btn(config,'주소 저장',()=>{saveAddress();notice.textContent='주소 저장 완료'})
    btn(config,'주소 지우기',()=>{localStorage.removeItem(key());restore()})
    site.onchange=restore
    function ready(){
      if(!episode||episode.id!==+choice.value||!text.trim())throw Error('회차와 본문을 확인하세요.')
    }
    async function bookmark(){
      try{
        if(location.protocol!=='https:'||!/(^|\.)(munpia|novelpia)\.com$/.test(location.hostname))throw Error('문피아 또는 노벨피아 글쓰기 화면에서 실행하세요.')
        const parse=s=>{
          if(!s.startsWith('WS-DRAFT-1:'))throw Error('Studio에서 자동 입력용 새 탭 열기를 다시 누르세요.')
          const p=JSON.parse(s.slice(11))
          if(p.url!==location.href||Date.now()>p.until||!p.title||!p.text)throw Error('주소가 다르거나 10분이 지났습니다. 글쓰기 주소를 확인하세요.')
          return p
        }
        const run=s=>{
          const p=parse(s)
          const find=selector=>{
            const nodes=Array.from(document.querySelectorAll(selector)).filter(e=>e.getClientRects().length&&!e.disabled&&!e.readOnly)
            if(nodes.length!==1)throw Error('입력칸을 구분할 수 없습니다. Studio의 제목·본문 복사를 이용하세요.')
            return nodes[0]
          }
          const a=find('input[placeholder*="제목"],input[name*="title" i],input[name*="subject" i],input[id*="title" i]')
          const b=find('textarea:not([placeholder*="댓글"]):not([placeholder*="작가"]),[contenteditable=true]')
          const read=e=>e.isContentEditable?e.innerText:e.value
          const pairs=[[a,p.title],[b,p.text]]
          if(a.type!=='text'||pairs.some(([e,v])=>read(e).trim()||e.querySelector('img,video')||e.maxLength>=0&&v.length>e.maxLength))throw Error('빈 양식과 글자 수 제한을 확인하세요. 입력을 중단했습니다.')
          for(const [e,v] of pairs){
            if(!e.isConnected||read(e).trim())throw Error('양식이 변경되었습니다. 입력 내용을 확인하세요.')
            if(e.isContentEditable)e.innerText=v
            else Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,v)
            for(const k of ['input','change'])e.dispatchEvent(new Event(k,{bubbles:true}))
          }
          if(pairs.some(([e,v])=>!e.isConnected||read(e).replace(/\r/g,'')!==v.replace(/\r/g,'')))throw Error('원문과 입력 결과를 비교하세요.')
          alert('입력 완료 · 작품과 문단을 확인한 후 직접 등록하세요.')
        }
        let value
        try{value=await navigator.clipboard.readText()}catch{
          const d=document.createElement('dialog'),t=document.createElement('textarea'),c=document.createElement('button')
          t.placeholder='여기에 ⌘V 또는 Ctrl+V';c.textContent='취소';c.type='button';c.onclick=()=>d.close()
          d.append('Writer Studio · 원고 붙여넣기',t,c);document.body.append(d)
          d.onclose=()=>d.remove()
          t.onpaste=e=>{e.preventDefault();d.close();try{run(e.clipboardData.getData('text/plain'))}catch(err){alert(err.message)}}
          d.showModal();t.focus();return
        }
        run(value)
      }catch(err){alert(err.message)}
    }
    const mark=make(publish,'details')
    make(mark,'summary','즐겨찾기 자동 입력 · 처음 한 번 설정')
    make(mark,'p','아래 링크를 즐겨찾기 바로 드래그하세요. 새 탭에서 이 즐겨찾기를 누른 뒤 클립보드 읽기를 허용하거나 안내창에 붙여넣으세요.')
    const link=make(mark,'a','✦ Writer Studio 자동 입력')
    link.href='javascript:'+encodeURIComponent('void ('+bookmark.toString()+')()')
    link.draggable=true
    link.onclick=e=>{e.preventDefault();notice.textContent='링크를 브라우저 즐겨찾기 바로 끌어 놓으세요.'}
    async function copy(value){
      if(!value.trim())throw Error('복사할 내용이 없습니다.')
      await navigator.clipboard.writeText(value)
      notice.textContent='복사 완료'
    }
    async function launch(auto){
      ready()
      if(auto&&!canAuto())throw Error('이 연재처는 복사 후 이동만 지원합니다.')
      const url=saveAddress()
      if(auto&&!name.value.trim())throw Error('회차 제목을 입력하세요.')
      const pending=copy(auto?'WS-DRAFT-1:'+JSON.stringify({url,title:name.value.trim(),text,until:Date.now()+600000}):text)
      const tab=window.open('about:blank','_blank')
      if(tab)tab.opener=null
      try{await pending}catch{tab?.close();throw Error('브라우저의 클립보드 쓰기를 허용하세요.')}
      if(!tab)throw Error('복사 완료 · 팝업을 허용하고 다시 시도하세요.')
      tab.location.replace(url)
    }
    const autoButton=btn(publish,'자동 입력용 새 탭 열기 ↗',()=>launch(true),'primary')
    const autoHelp=make(publish,'small','새 탭에서 10분 안에 즐겨찾기를 누르세요. 자동 게시되지 않습니다.')
    const copyOpen=btn(publish,'본문 복사하고 새 탭 열기 ↗',()=>launch(false))
    const simple=make(publish,'div','','row')
    btn(simple,'제목 복사',()=>copy(name.value))
    btn(simple,'본문 복사',()=>{ready();return copy(text)})
    btn(simple,'제목 + 본문',()=>{ready();return copy(name.value.trim()+'\n\n'+text)})
    const setup=make(publish,'details')
    make(setup,'summary','선택 사항 · Chrome 확장 프로그램')
    make(setup,'b','Writer Studio Connect')
    make(setup,'p','PC·Mac용 Chrome에서 최초 한 번 설정합니다. 확장은 선택한 원고를 글쓰기 탭에 입력하며 게시 버튼은 누르지 않습니다.')
    btn(setup,'① 확장 프로그램 ZIP 다운로드',()=>{
      const bytes=Uint8Array.from(atob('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'),c=>c.charCodeAt(0))
      download(new Blob([bytes],{type:'application/zip'}),'Writer-Studio-Connect.zip')
    },'primary')
    make(setup,'p','② ZIP을 풀어 폴더를 보관하세요. Chrome 주소창에 chrome://extensions 를 입력하고 개발자 모드를 켜세요.')
    btn(setup,'설치 페이지 주소 복사',async()=>{await navigator.clipboard.writeText('chrome://extensions');notice.textContent='주소창에 붙여넣으세요.'})
    make(setup,'p','③ 압축해제된 확장 프로그램을 로드합니다 → manifest.json이 있는 폴더 선택 → 이 페이지 새로고침')
    btn(setup,'설치 후 새로고침',async()=>{if(await canClose()){await flush();location.reload()}})
    const transfer=btn(publish,'제목·본문 입력하고 새 탭 열기 ↗',()=>{
      if(!installed())throw Error('확장 프로그램 설치 후 새로고침하세요.')
      ready()
      if(!name.value.trim())throw Error('연재 제목을 입력하세요.')
      transfer.dataset.draft=JSON.stringify({url:saveAddress(),title:name.value.trim(),text})
      notice.textContent='새 탭을 열고 있습니다…'
      setTimeout(()=>{if(transfer.dataset.draft){delete transfer.dataset.draft;notice.textContent='확장 프로그램 설치 및 사이트 접근 권한을 확인하세요.'}},1200)
    },'primary')
    transfer.id='wsTransfer'
    const guide=make(publish,'small','먼저 연재 사이트에 로그인하세요. 새 탭에서 제목과 본문을 확인한 뒤 직접 등록하세요. 입력칸을 찾지 못하면 새 탭의 안내에 따라 빈 칸을 지정하세요.')
    function installed(){
      delete document.documentElement.dataset.wsConnect
      document.dispatchEvent(new Event('ws-probe'))
      const ok=document.documentElement.dataset.wsConnect==='1'
      setup.hidden=ok||!canAuto()
      transfer.hidden=guide.hidden=!ok||!canAuto()
      return ok
    }
    restore()
    const extra=make(controls,'details')
    make(extra,'summary','문단 정리 · 준비 상태 · 내보내기')
    extra.append(state,date.parentElement,format,width)
    extra.append(controls.querySelector(':scope > button.primary'))
    if(document.documentElement.dataset.cloud){
      btn(extra,'이전 예약 확인 및 취소',async()=>{
        const info=await api('publishing',{op:'list',book:root})
        historyBox.replaceChildren()
        for(const j of info.jobs){
          const line=make(historyBox,'p',sites[j.site]+' · '+j.title+' · '+new Date(j.due).toLocaleString()+' · '+j.state)
          if(j.state==='queued')btn(line,'취소',async()=>{
            if(confirm('이 예약을 취소할까요?')){await api('publishing',{op:'cancel',id:j._id});line.textContent='취소 완료'}
          })
        }
        if(!info.jobs.length)historyBox.textContent='이전 예약 없음'
        for(const s of info.sites)btn(historyBox,sites[s]+' 이전 연결 해제',async()=>{
          if(confirm('이 플랫폼의 모든 작품 예약을 취소하고 연결을 해제할까요?')){
            await api('publishing',{op:'unlink',site:s});historyBox.textContent='연결 해제 완료'
          }
        })
      })
      const historyBox=make(extra,'div')
    }
    btn(extra,'연재용 TXT',()=>download(new Blob([text],{type:'text/plain;charset=utf-8'}),name.value+'.txt'))
    make(extra,'small','하위 장면 포함 · 초록색은 대사, 옆줄은 긴 문단입니다. 연재 제목과 문단 정리는 원고에 반영되지 않습니다. 일정은 앱 내부 관리용입니다.')
    const list=make(main,'div')
    function schedule(){
      list.replaceChildren()
      make(list,'h3','회차별 준비 현황')
      for(const ep of [...episodes].sort((a,b)=>(a.value.date||'z').localeCompare(b.value.date||'z'))){
        const line=make(list,'div','','row entry')
        make(line,'b',ep.value.title||ep.title)
        make(line,'span',ep.count+'자 · '+(ep.value.state||'집필 중')+' · '+(ep.value.date||'미정').replace('T',' '))
        btn(line,'보기',async()=>{if(await canClose()){choice.value=ep.id;await load();box.scrollTop=0}})
      }
    }
    schedule()
    await load()
  }

  function bars(p,title,entries){
    make(p,'h3',title)
    const max=Math.max(1,...entries.map(x=>x[1]))
    if(!entries.length)make(p,'small','아직 기록이 없습니다.')
    for(const [key,n] of entries){
      const line=make(p,'div','','barStat')
      make(line,'span',key)
      const meter=make(line,'div')
      meter.style.width=(100*n/max)+'%'
      make(line,'small',n.toLocaleString())
    }
  }
  async function stats(){
    const data=await overview()
    const {episodes,activity,goal}=data
    const dateKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
    const today=new Date(),week=new Date()
    week.setDate(today.getDate()-(today.getDay()+6)%7)
    const daily=new Map(activity.map(a=>[a.day,a.chars]))
    const sum=from=>activity.reduce((a,x)=>a+(x.day>=from?x.chars:0),0)
    const streak=new Date()
    if(!daily.get(dateKey(streak)))streak.setDate(streak.getDate()-1)
    let days=0
    while(daily.get(dateKey(streak))){days++;streak.setDate(streak.getDate()-1)}
    const amount=sum(dateKey(today))
    const cards=make(main,'div','','metrics')
    const seconds=Math.round(activity.reduce((a,x)=>a+x.seconds,0))
    const duration=(seconds>=3600?Math.floor(seconds/3600)+'시간 ':'')+(seconds>=60?Math.floor(seconds/60)%60+'분 ':'')+seconds%60+'초'
    for(const [label,value] of Object.entries({'오늘':amount+'자','이번 주':sum(dateKey(week))+'자','이번 달':sum(dateKey(today).slice(0,7))+'자','전체 분량':data.total+'자','누적 집필':duration,'연속 집필':days+'일','작성 완료':episodes.filter(x=>x.value.state&&x.value.state!=='집필 중').length+'화','연재 예정':episodes.filter(x=>x.value.state==='연재 예정').length+'화'})){
      const c=make(cards,'div')
      make(c,'small',label)
      make(c,'h3',value)
    }
    const row=make(main,'div','','row')
    const target=field(row,'하루 목표',goal.value.chars||3000,'number')
    const progress=make(row,'progress'),ratio=make(row,'b')
    function update(){
      progress.max=goal.value.chars||3000
      progress.value=amount
      ratio.textContent=(amount/progress.max*100).toLocaleString('ko-KR',{maximumFractionDigits:2})+'%'
    }
    btn(row,'목표 저장',async()=>{await save(root,'goal',goal,{chars:+target.value});update()})
    update()
    make(main,'small','작성 기록은 본문 저장 시 늘어난 분량과 입력 사이의 시간(30초 이상 공백 제외)으로 계산합니다. 전체 분량에는 기존 원고가 포함됩니다.')
    const head=make(main,'div','','row')
    const month=new Date(today.getFullYear(),today.getMonth(),1)
    btn(head,'‹ 이전 달',()=>{month.setMonth(month.getMonth()-1);calendar()})
    const caption=make(head,'b')
    btn(head,'다음 달 ›',()=>{month.setMonth(month.getMonth()+1);calendar()})
    const grid=make(main,'div','','calendar')
    function calendar(){
      caption.textContent=dateKey(month).slice(0,7)
      grid.replaceChildren()
      for(const day of '월화수목금토일')make(grid,'small',day)
      for(let i=0;i<(month.getDay()+6)%7;i++)make(grid,'span')
      const d=new Date(month)
      while(d.getMonth()===month.getMonth()){
        const n=daily.get(dateKey(d))||0
        const cell=make(grid,'div',d.getDate(),'day'+(n?' written':''))
        if(n)make(cell,'b',n+'자')
        d.setDate(d.getDate()+1)
      }
    }
    calendar()
    bars(main,'회차별 분량 · 하위 장면 포함',episodes.map(e=>[e.title,e.count]))
    bars(main,'등장인물 이름 언급 횟수',data.people)
    bars(main,'반복 어절',data.repeats)
    bars(main,'반복 문장 구조 · 첫 어절과 끝 표현',data.structure)
  }

  async function battle(){
    const node=current.id
    const record=await api('prod-get',{node,kind:'board'})
    const steps=record.value.steps||[{name:'첫 배치',objects:[]}]
    let index=0,selected=null,changed=false
    make(main,'small',current.title+' · 객체를 끌어 배치하세요. 이동·공격 화살표의 양 끝을 끌어 방향을 바꿉니다.')
    const controls=make(main,'div','','row')
    const phase=select(controls,'진행 단계',[])
    const title=field(controls,'단계 이름')
    function dirtyBoard(){changed=true;notice.textContent='저장 전'}
    function step(){return steps[index]}
    function switchStep(i){
      index=i
      selected=null
      phase.replaceChildren(...steps.map((s,i)=>new Option((i+1)+' · '+s.name,i)))
      phase.value=i
      title.value=step().name
      render()
    }
    phase.onchange=()=>switchStep(+phase.value)
    title.oninput=()=>{step().name=title.value;phase.selectedOptions[0].textContent=(index+1)+' · '+title.value;dirtyBoard()}
    btn(controls,'＋ 다음 단계 복제',()=>{
      const next=structuredClone(step())
      next.name='단계 '+(index+2)
      steps.splice(index+1,0,next)
      switchStep(index+1)
      dirtyBoard()
    })
    btn(controls,'단계 삭제',async()=>{
      if(steps.length===1)throw Error('마지막 단계는 유지해야 합니다.')
      if(await ask('현재 단계와 배치를 삭제할까요?','단계 삭제')){
        steps.splice(index,1);switchStep(Math.max(0,index-1));dirtyBoard()
      }
    })
    btn(controls,'보드 저장',async()=>{
      const data=JSON.stringify(steps)
      await save(node,'board',record,{steps})
      changed=data!==JSON.stringify(steps)
      if(changed)notice.textContent='저장 전'
    },'primary')
    unsaved=()=>changed
    canClose=()=>!changed||ask('저장하지 않은 보드 변경을 버릴까요?','버리고 닫기')
    const tools=make(main,'div','','row')
    const type=select(tools,'객체 유형',['인물','장애물','건물','지형','사건','이동','공격'])
    const name=field(tools,'객체 이름')
    const characters=select(tools,'등록 인물',['인물 선택',...studio.people()])
    characters.onchange=()=>{if(characters.selectedIndex){type.value='인물';name.value=characters.value}}
    btn(tools,'＋ 배치',()=>{
      const n=step().objects.length
      selected={type:type.value,name:name.value.trim()||type.value+' '+(n+1),x:15+n%5*14,y:20+Math.floor(n/5)%5*14,endX:34+n%5*14,endY:32+Math.floor(n/5)%5*14,action:''}
      step().objects.push(selected)
      name.value=''
      dirtyBoard()
      render()
    })
    const layout=make(main,'div','','arena')
    const stage=make(layout,'div','','stage')
    const order=make(layout,'div','','order')
    function drag(e,obj,end){
      e.preventDefault()
      selected=obj
      const rect=stage.getBoundingClientRect()
      const startX=e.clientX,startY=e.clientY
      const k=end?'endX':'x',l=end?'endY':'y'
      const x=obj[k],y=obj[l]
      const clamp=v=>Math.max(4,Math.min(96,v))
      stage.setPointerCapture(e.pointerId)
      stage.onpointermove=ev=>{
        obj[k]=clamp(x+(ev.clientX-startX)/rect.width*100)
        obj[l]=clamp(y+(ev.clientY-startY)/rect.height*100)
        dirtyBoard()
        draw()
      }
      stage.onlostpointercapture=()=>{stage.onpointermove=null;render()}
    }
    function draw(){
      stage.replaceChildren()
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
      stage.append(svg)
      for(const [i,obj] of step().objects.entries()){
        const arrow=['이동','공격'].includes(obj.type)
        function point(x,y,text,end){
          const m=make(stage,'button',text,'piece'+(obj===selected?' activePiece':''))
          m.dataset.kind=obj.type
          m.title=obj.type+' · '+obj.name+' '+obj.action
          m.style.left=x+'%'
          m.style.top=y+'%'
          m.onpointerdown=e=>drag(e,obj,end)
          m.onclick=()=>{selected=obj;render()}
          return m
        }
        point(obj.x,obj.y,(i+1)+' '+obj.name,false)
        if(arrow){
          const line=document.createElementNS(svg.namespaceURI,'line')
          for(const [k,v] of Object.entries({x1:obj.x,y1:obj.y,x2:obj.endX,y2:obj.endY}))line.setAttribute(k,v+'%')
          line.setAttribute('stroke',obj.type==='공격'?'#c65843':'#2e8d76')
          line.setAttribute('stroke-width',3)
          if(obj.type==='이동')line.setAttribute('stroke-dasharray','7 5')
          svg.append(line)
          const end=point(obj.endX,obj.endY,'➤',true)
          end.style.rotate=Math.atan2((obj.endY-obj.y)*stage.clientHeight,(obj.endX-obj.x)*stage.clientWidth)+'rad'
          end.style.translate='-50% -50%'
          end.style.transform='none'
        }
      }
    }
    function render(){
      draw()
      order.replaceChildren()
      make(order,'b','행동 순서')
      const objects=step().objects
      if(!objects.length)make(order,'p','객체 유형을 선택하고 배치하세요.')
      for(const [i,obj] of objects.entries()){
        const row=make(order,'div','','turn')
        btn(row,(i+1)+' · '+obj.type+' / '+obj.name,()=>{selected=obj;render()},obj===selected?'selected':'')
        if(obj===selected){
          const edit=field(row,'이름',obj.name)
          edit.oninput=()=>{obj.name=edit.value;dirtyBoard();draw()}
          const note=field(row,'행동',obj.action)
          note.oninput=()=>{obj.action=note.value;dirtyBoard()}
          const move=j=>{objects.splice(i,1);objects.splice(j,0,obj);dirtyBoard();render()}
          if(i>0)btn(row,'↑',()=>move(i-1))
          if(i<objects.length-1)btn(row,'↓',()=>move(i+1))
          btn(row,'제거',()=>{objects.splice(i,1);selected=null;dirtyBoard();render()})
        }else make(row,'small',obj.action)
      }
    }
    switchStep(0)
  }
  async function summaries(){
    const {episodes}=await overview()
    if(!episodes.length){make(main,'p','원고 목록에 회차를 먼저 추가하세요.');return}
    const which=select(main,'요약 회차',episodes.map((x,i)=>[x.id,(i+1)+' · '+x.title]),episodeOf(current.id)?.id||episodes[0].id)
    make(main,'p','직접 작성하거나 회차와 하위 장면에서 문장을 추려 초안을 만드세요. 저장한 요약은 작품 검색과 AI 채팅에서 참고하며 독자 분석에는 포함하지 않습니다.')
    const text=make(main,'textarea')
    text.rows=12
    text.maxLength=12000
    text.setAttribute('aria-label','회차 요약 내용')
    let doc,id,changed=false,raw
    unsaved=()=>changed
    canClose=()=>!changed||ask('저장하지 않은 요약을 버릴까요?','버리기')
    async function read(){
      const node=+which.value
      const result=await Promise.all([api('prod-get',{node,kind:'summary'}),api('prod-episode',{node,project:root})])
      if(+which.value!==node)return
      id=node
      ;[doc,raw]=result
      text.value=doc.value.text||''
      changed=false
      notice.textContent=doc.revision?'저장한 요약':'새 요약'
    }
    text.oninput=()=>{changed=true;notice.textContent='저장 전'}
    which.onchange=async()=>{
      if(!await canClose()){which.value=id;return}
      await read()
    }
    await read()
    const row=make(main,'div','','row')
    btn(row,'원문 발췌 초안',async()=>{
      if(!raw.trim())throw Error('회차 본문이 비어 있습니다.')
      if(text.value&&!await ask('편집 중인 요약을 발췌문으로 바꿀까요?','초안 만들기'))return
      const lines=raw.split(/(?<=[.!?。])\s+|\n+/u).map(s=>s.trim()).filter(Boolean)
      const indices=new Set([0,1,2,3,4].map(i=>Math.round((lines.length-1)*i/4)))
      text.value=[...indices].map(i=>lines[i].slice(0,240)).join('\n')
      text.oninput()
    })
    btn(row,'요약 저장',async()=>{
      const value=text.value
      await save(id,'summary',doc,{text:value})
      changed=value!==text.value
    },'primary')
  }
  async function dashboard(){
    const data=await overview()
    make(main,'h3',nodes.find(n=>n.id===root).title)
    const today=new Date()
    const key=[today.getFullYear(),String(today.getMonth()+1).padStart(2,'0'),String(today.getDate()).padStart(2,'0')].join('-')
    const written=data.activity.find(a=>a.day===key)?.chars||0
    const progress=make(main,'progress')
    progress.max=data.goal.value.chars||3000
    progress.value=written
    make(main,'p','오늘 '+written.toLocaleString()+' / '+progress.max.toLocaleString()+'자 · 원고 '+data.total.toLocaleString()+'자 · '+data.episodes.length+'회')
    const row=make(main,'div','','row')
    btn(row,'현재 원고로',()=>{box.close();$('pages').firstChild.click()})
    btn(row,'집필 통계',()=>panel('집필 통계',stats))
    if(window.menuVisible('자유연재'))btn(row,'연재 준비',()=>panel('자유연재',release))
    btn(row,'회차 요약',()=>panel('회차 요약',summaries))
    const upcoming=data.episodes.filter(x=>x.value.state==='연재 예정').sort((a,b)=>a.value.date.localeCompare(b.value.date))
    if(upcoming.length&&window.menuVisible('자유연재'))make(main,'h3','연재 예정')
    if(window.menuVisible('자유연재'))for(const ep of upcoming)make(main,'p',ep.value.date.replace('T',' ')+'  ·  '+ep.value.title)
    make(main,'h3','원고 바로가기')
    for(const ep of data.episodes){
      const line=make(main,'div','','row entry')
      make(line,'b',ep.title)
      make(line,'small',ep.count+'자 · '+(ep.value.state||'집필 중'))
      btn(line,'열기',async()=>{box.close();await run(()=>openNode(ep.id))()})
    }
  }
  async function settings(){
    make(main,'h3','편집기 환경')
    const typeGrid=make(main,'div','','typeGrid')
    const demo=make(main,'div','','typeSample')
    const example=make(demo,'p','새벽빛이 창문을 타고 방 안으로 흘러들었다.\n“오늘은 어디까지 갈 수 있을까?”')
    const fontNote=make(main,'small')
    const selectors={}
    function preview(){
      const font=$('font').selectedOptions[0]
      for(const [id,prop] of editorPrefs){
        if(id==='pageWidth')demo.style.maxWidth=$(id).value
        else example.style[prop]=$(id).value
      }
      fontNote.textContent=font.dataset.family?'Google Fonts · 선택한 글꼴을 불러오는 중…':'이 기기의 기본 글꼴을 사용합니다.'
      if(font.dataset.family){
        document.fonts.load('18px "WS '+font.dataset.family+'"','가').then(faces=>{
          if(!faces.length)throw Error()
          if(font.selected)fontNote.textContent='Google Fonts · '+font.textContent+' 적용됨'
        }).catch(()=>{if(font.selected)fontNote.textContent='글꼴 연결 실패 · 기기 기본 글꼴로 표시합니다.'})
      }
    }
    for(const [id] of editorPrefs){
      const original=$(id)
      const l=make(typeGrid,'label',original.getAttribute('aria-label'))
      const copy=original.cloneNode(true)
      copy.removeAttribute('id')
      copy.hidden=false
      copy.value=original.value
      copy.onchange=()=>{original.value=copy.value;editorStyle();preview()}
      selectors[id]=copy
      l.append(copy)
    }
    preview()
    const row=make(main,'div','','row')
    const profiles={
      '기본':editorPrefs.map(x=>x[2]),
      '소설 원고':['"WS Gowun Batang", serif','19px','2','0em','820px'],
      '가볍게 읽기':['"WS Gowun Dodum", sans-serif','17px','1.8','0em','700px'],
      '큰 글씨':['"WS Nanum Gothic", sans-serif','24px','2.2','0.04em','980px'],
      '교정용':['"WS Nanum Gothic Coding", sans-serif','18px','2.4','0.04em','820px']
    }
    const preset=select(row,'편집기 프리셋',[['','추천 조합'],...Object.keys(profiles)])
    preset.onchange=()=>{
      if(!preset.value)return
      editorPrefs.forEach(([id],i)=>{selectors[id].value=$(id).value=profiles[preset.value][i]})
      editorStyle();preview();preset.value=''
    }
    const theme=select(row,'화면 테마',['라이트','다크'],document.body.classList.contains('dark')?'다크':'라이트')
    theme.onchange=()=>$('theme').click()
    btn(row,'사이드바 초기화',()=>{
      for(const key of ['--l','--r']){localStorage.removeItem(key);document.body.style.removeProperty(key)}
      for(const key of ['hideL','hideR','focus']){document.body.classList.remove(key);localStorage.removeItem(key)}
      notice.textContent='기본 너비로 복원됨'
    })
    make(main,'h3','Writer Studio 4.3 · AI 및 저장')
    const status=await api('ai-status',{project:root})
    make(main,'p',(status.mac?'Mac 기기 내 모델 사용 가능 · ':'')+(status.cloud?status.provider+' 키 설정됨':'외부 AI 키 없음'))
    make(main,'p','외부 AI '+status.calls+'회 · '+status.tokens+' 토큰 · OpenAI만 추정 $'+status.cost.toFixed(5))
    make(main,'small',document.documentElement.dataset.cloud?'작품과 백업은 Render를 통해 MongoDB Atlas에 저장됩니다. AI 키는 Render 환경 변수에서 관리하며 채팅창에서 전송 전 확인 여부를 선택할 수 있습니다.':'키는 서버의 .env에서 관리합니다. 외부 AI 전송 범위는 채팅창에서 확인합니다. 작품은 이 컴퓨터의 data/studio.sqlite에 저장됩니다.')
    const row2=make(main,'div','','row')
    btn(row2,'백업 및 복구',()=>panel('백업 및 복구',archives))
  }
  const dash=btn($('advanced'),'대시보드',()=>panel('대시보드',dashboard))
  $('library').prepend(dash)
  const openSettings=btn($('advanced'),'설정',()=>panel('설정',settings))
  $('typeset').onclick=()=>openSettings.click()
  btn($('advanced'),'회차 요약',()=>panel('회차 요약',summaries))
  for(const [label,render] of [['장면 시각화',battle],['자유연재',release],['집필 통계',stats]]){
    btn($('advanced'),label,()=>panel(label,render))
  }

  btn($('advanced'),'버전 비교',run(history))
  $('archives').onclick=()=>panel('백업 및 복구',archives).catch(report)
  return {compare,unsaved:()=>box.open&&unsaved()}
})()
