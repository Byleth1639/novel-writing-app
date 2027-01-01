'use strict'
const writerAI=(()=>{
  const box=$('aiBox'), engine=$('engine'), preset=$('preset'), out=$('response'), evidence=$('evidence')
  const state=$('aiState'), input=$('questionAI')
  const modes={
    '독자 시점':'원고 목록에서 이번 회차까지 공개된 것으로 가정합니다. 현재 구간과 직전 본문 일부만 사용하며 작가 설정은 제외합니다.',
    'AI 채팅':'예시 · 이 인물이 마지막으로 등장한 장면은 어디야?',
    '원고 검색':'작품 원고와 설정에서 검색할 문구나 개념을 입력하세요.',
    '설정 추출':'새 인물, 장소, 사건, 능력, 관계, 상태, 지식과 복선 후보를 찾습니다.',
    '충돌 감지':'현재 글을 관련 설정 및 다른 회차와 대조합니다.',
    '문장 교정':'확인할 구간을 선택하거나 현재 글의 첫 구간부터 시작하세요.',
    '표현 추천':'어떤 단어, 상황, 이름에 대한 제안이 필요한가요?',
    '말투 분석':'분석할 인물의 이름과 살펴볼 말투를 입력하세요.'
  }
  const presets={
    '문장 교정':['맞춤법 및 띄어쓰기만','군더더기 제거','가독성 개선','표현력 개선','사용자 정의'],
    '표현 추천':['유의어','반의어','감정 표현','행동 묘사','상황별 표현','인물 이름','국가 및 지명','마법 및 기술 이름','무기 및 아이템 이름']
  }
  let selectionStart=0,mode='AI 채팅',project,seq=0,chat=[],selection='',timer,pending,available
  const dock=document.createElement('form')
  dock.id='chatDock'
  $('workspace').querySelector('footer').before(dock)
  const dockLabel=el(dock,'label','✧ AI 채팅')
  const quickQuestion=el(dock,'input')
  quickQuestion.id='quickQuestion'
  dockLabel.htmlFor=quickQuestion.id
  quickQuestion.placeholder='AI에게 질문하기…'
  quickQuestion.maxLength=750
  quickQuestion.autocomplete='off'
  const openChat=el(dock,'button','대화 열기','primary')
  openChat.type='submit'
  quickQuestion.oninput=()=>{openChat.textContent=quickQuestion.value.trim()?'질문 확인 ↗':'대화 열기'}
  dock.onsubmit=async e=>{
    e.preventDefault()
    if(working||busy||box.open)return
    openChat.disabled=true
    try{await launch('AI 채팅',quickQuestion.value.trim())}
    finally{openChat.disabled=false}
  }
  function el(p,tag,text='',cls=''){
    const e=document.createElement(tag)
    e.textContent=text
    e.className=cls
    p.append(e)
    return e
  }
  function button(p,name,fn,cls=''){
    const b=el(p,'button',name,cls)
    b.onclick=async()=>{
      b.disabled=true
      try{await fn()}catch(e){state.textContent=e.message}
      finally{b.disabled=false}
    }
    return b
  }
  let approve=null,draft=''
  function clear(){
    if(approve){approve=null;scope()}
    box.classList.remove('confirming')
    seq++
    out.replaceChildren()
    evidence.replaceChildren()
    state.textContent=''
    $('runAI').disabled=false
  }
  function reset(){
    $('assistant').textContent='✧ AI 채팅'
    clearTimeout(timer)
    pending=null
    $('checks').replaceChildren()
    clear()
    if(project!==root||!current){
      project=root
      quickQuestion.value='';quickQuestion.oninput()
      thread='';revision=0;unsaved=false;listing++;draft=''
      $('directChat').checked=false
      chat=[]
      input.value=''
      $('conversation').replaceChildren()
      $('autoLocal').checked=false
    }
    if(current)refresh().catch(e=>$('connection').textContent=e.message)
  }
  async function refresh(){
    const id=root
    const s=await api('ai-status',{project:id})
    if(root!==id||working)return
    available=s
    if(!pending)$('assistant').textContent='✧ AI 채팅'
    $('connection').textContent=s.mac?'● Mac AI 사용 가능':s.cloud?s.provider+' 키 설정됨':'AI 미연결 · 원고 검색 가능'
    $('retrievalMode').options[1].disabled=!s.neural
    if(!s.neural)$('retrievalMode').value='keyword'
    const old=engine.value
    engine.replaceChildren()
    if(s.mac)engine.add(new Option('Mac · 기기 내 처리','Mac'))
    if(s.cloud)engine.add(new Option(s.provider+' · '+s.model,s.provider))
    if(!engine.options.length)engine.add(new Option('원고 검색만 가능','검색'))
    if([...engine.options].some(o=>o.value===old))engine.value=old
    $('usage').hidden=!s.cloud||mode==='원고 검색'||s.chatOnly
    const stats=$('metrics')
    stats.textContent=s.cloud?'작품 누적 '+s.calls+'회 · '+s.tokens.toLocaleString()+' 토큰':'외부 AI 미연결'
    if(s.provider==='Groq'){
      const cap=s.limits||{}
      if(cap.at){
        stats.append('  /  '+new Date(cap.at*1000).toLocaleTimeString('ko-KR')+' 응답 기준')
        if(cap.requests)stats.append(' · 일일 요청 잔여 '+cap.requests.join('/'))
        if(cap.tokens)stats.append(' · 분당 토큰 잔여 '+cap.tokens.join('/'))
      }else stats.append(' · 첫 응답 후 잔여 한도 표시')
      const link=el(stats,'a',' Groq 한도 ↗')
      link.href='https://console.groq.com/settings/organization/limits'
      link.target='_blank';link.rel='noopener noreferrer'
    }else if(s.provider==='OpenAI')stats.append(' · 약 $'+s.cost.toFixed(5))
  }
  function switchMode(k){
    clear()
    if(mode==='AI 채팅')draft=input.value
    mode=k
    window.proofMode?.(k)
    tool.value=k
    for(const opt of tool.options)opt.hidden=opt.value==='말투 분석'&&!window.menuVisible('등장인물')
    const restricted=available?.chatOnly&&k!=='AI 채팅'&&k!=='원고 검색'
    $('rangeAction').hidden=['원고 검색','표현 추천'].includes(k)||!!(available?.chatOnly&&k==='AI 채팅')
    $('usage').open=false
    $('usage').hidden=!available?.cloud||k==='원고 검색'||!!available?.chatOnly
    $('engine').hidden=k==='원고 검색'||!!restricted
    $('retrievalMode').hidden=k!=='원고 검색'
    input.hidden=k==='독자 시점'
    $('selectionLabel').hidden=input.hidden||!selection.trim()
    input.value=''
    input.placeholder=({'원고 검색':'검색어 입력','표현 추천':'원하는 표현이나 상황 입력','말투 분석':'인물 이름 입력 또는 위에서 선택'})[k]||'추가 요청 (선택)'
    $('aiHint').textContent=modes[k]
    $('aiHint').hidden=['원고 검색','표현 추천','말투 분석'].includes(k)
    box.classList.toggle('chatting',k==='AI 채팅')
    $('chatTools').hidden=$('conversation').hidden=k!=='AI 채팅'
    $('chatConsent').hidden=k!=='AI 채팅'||!['Groq','OpenAI'].includes(engine.value)
    $('directChat').checked=false
    $('autoLabel').hidden=k!=='설정 추출'||!available?.mac
    const values=k==='말투 분석'?['직접 입력',...studio.people()]:presets[k]||[]
    preset.replaceChildren(...values.map(x=>new Option(x)))
    preset.hidden=!values.length
    $('localReview').hidden=!['문장 교정','충돌 감지','말투 분석'].includes(k)
    $('localReview').textContent=k==='말투 분석'?'대사 통계 보기':'기본 규칙 점검'
    engine.disabled=k==='원고 검색'
    $('runAI').hidden=!!restricted||engine.value==='검색'&&k!=='원고 검색'
    $('runAI').textContent=k==='원고 검색'?'작품 검색':['Groq','OpenAI'].includes(engine.value)?'전송 범위 확인':'기기에서 분석'
    const offline=$('runAI').hidden
    if(offline){
      state.textContent=restricted?'회원 계정은 AI 채팅과 기본 점검을 이용할 수 있어요.':'AI 미연결 · 원고 검색과 기본 점검은 사용할 수 있어요.'
      if(k!=='AI 채팅')button(state,'원고 검색',()=>switchMode('원고 검색'))
    }
    input.disabled=offline&&k!=='말투 분석'
    if(offline&&k==='AI 채팅'){input.hidden=false;input.disabled=false}
    $('localReview').classList.toggle('primary',offline)
    $('aiPage').scrollTop=0
    if(k==='AI 채팅'){
      input.value=draft
      scope()
      input.placeholder='AI에게 질문하기…'
      chatLog()
      listThreads().catch(e=>state.textContent=e.message)
      input.focus()
    }
  }
  let thread='',revision=0,listing=0,working=false,unsaved=false
  function chatLog(question=''){
    const p=$('conversation')
    p.replaceChildren()
    if(!chat.length&&!question){
      const welcome=el(p,'div','','welcome')
      if(engine.value==='검색'){
        el(welcome,'b','원고에서 찾아볼까요?')
        button(welcome,'원고 검색 열기',()=>switchMode('원고 검색'))
      }else{
        el(welcome,'b','무엇을 함께 살펴볼까요?')
        el(welcome,'p','대화는 이 작품에 저장돼요.')
        const examples=['이 장면에서 개연성이 부족한 부분을 찾아 줘','인물의 말투가 일관적인지 살펴봐 줘','다음 장면의 전개를 세 가지 제안해 줘','이 장면의 핵심 사건을 요약해 줘','이번 화의 전개 속도는 어때?']
        if(window.menuVisible('복선'))examples.push('아직 회수되지 않은 복선은 뭐야?')
        for(const sample of examples)button(welcome,sample,()=>{input.value=WSLocale.t(sample);clear();input.focus()})
      }
    }
    for(const turn of chat){
      el(p,'div',turn.question,'askBubble')
      const row=el(p,'div','','replyBubble')
      el(row,'small',turn.engine+'  ·  집필 도우미')
      el(row,'div',turn.answer)
      button(row,'답변 복사',async()=>{
        await navigator.clipboard.writeText(turn.answer)
        state.textContent='답변을 복사했습니다.'
      },'copyReply')
      if(turn.sources.length){
        const refs=el(row,'details')
        el(refs,'summary','참고 자료 '+turn.sources.length+'개 · 답변 당시 원문')
        for(const s of turn.sources){
          const d=el(refs,'details')
          el(d,'summary',s.id+' · '+s.title)
          el(d,'pre',s.text)
        }
      }
    }
    if(question){
      el(p,'div',question,'askBubble')
      el(p,'div','답변 작성 중…','typing')
    }
    p.scrollTop=p.scrollHeight
    $('clearChat').disabled=!thread||working
  }
  function chatLock(on){
    working=on
    $('conversation').inert=on
    for(const id of ['threads','newThread','clearChat','questionAI','directChat','runAI','engine','useSelected','aiClose'])$(id).disabled=on

    $('modeBar').inert=on
    $('clearChat').disabled=on||!thread
    box.setAttribute('aria-busy',String(on))
  }
  box.addEventListener('cancel',e=>{if(working)e.preventDefault()})
  box.addEventListener('close',()=>{$('directChat').checked=false;clear()})
  async function listThreads(){
    const id=++listing,owner=root
    const rows=await api('prod-chats',{project:owner})
    if(listing!==id||root!==owner)return
    const list=$('threads')
    list.replaceChildren(new Option('새 대화',''))
    for(const r of rows)list.add(new Option(r.title+' · '+r.count+'회',r.kind))
    list.value=thread
    if(list.selectedIndex<0)list.selectedIndex=0
  }
  async function chooseThread(kind){
    if(working)return
    if(unsaved&&!confirm('저장하지 못한 답변을 닫을까요?')){$('threads').value=thread;return}
    clear()
    chatLock(true)
    try{
      const row=kind?await api('prod-get',{node:root,kind}):null
      if(kind&&!row.revision)throw Error('다른 창에서 삭제한 대화입니다.')
      thread=kind
      revision=row?.revision||0
      chat=row?.value.turns||[]
      unsaved=false
      $('directChat').checked=false
      input.value='';draft=''
      scope();chatLog()
      await listThreads()
    }catch(e){state.textContent=e.message}
    finally{chatLock(false);input.focus()}
  }
  $('threads').onchange=()=>chooseThread($('threads').value)
  $('newThread').onclick=()=>chooseThread('')
  $('clearChat').onclick=async()=>{
    if(!thread||working||!confirm('선택한 대화와 참고 자료 기록을 삭제할까요? 원고는 유지됩니다.'))return
    chatLock(true)
    try{
      await api('prod-chat-delete',{project:root,kind:thread,revision})
      unsaved=false
      chatLock(false)
      await chooseThread('')
    }catch(e){state.textContent=e.message}
    finally{chatLock(false)}
  }
  async function saveChat(){
    const kind=thread||'chat-'+crypto.randomUUID().replaceAll('-','')
    const saved=await api('prod-put',{node:root,kind,revision,value:{turns:chat,updated:new Date().toISOString()}})
    revision=saved.revision
    thread=kind
    unsaved=false
    listThreads().catch(e=>state.textContent=e.message)
  }
  function scope(){
    const direct=$('directChat').checked
    $('chatScope').textContent=engine.value+'에 질문·직전 대화 일부·자료 최대 10개 전송 · 유료 플랜 과금 가능'
    $('runAI').textContent=direct||engine.value==='Mac'?'보내기 ↑':'전송 전 확인 ↵'
  }
  $('directChat').onchange=()=>{clear();scope();input.focus()}
  input.addEventListener('keydown',e=>{
    if(e.repeat&&e.key==='Enter'){e.preventDefault();return}
    if(mode!=='AI 채팅'||e.key!=='Enter'||e.shiftKey||e.isComposing||e.keyCode===229)return
    e.preventDefault()
    if(!working&&!$('runAI').hidden&&!$('runAI').disabled)$('runAI').click()
  })
  async function sendChat(){
    if(working)return
    const question=input.value.trim()
    if(!question)throw Error('질문을 입력하세요.')
    if(Array.from(question).length>750)throw Error('질문을 750자 이내로 줄여 주세요.')
    const area=['현재 장면','현재 회차','현재 권','선택한 문장','전체 원고'].find(x=>question.includes(x))
    if(area&&!available?.chatOnly){
      const task=['복선 분석','오류 탐지','설정 추출','정보 추적','충돌 감지','말투 분석','문장 교정','독자 시점'].find(x=>question.includes(x))||'AI 채팅'
      if(confirm(area+' 범위로 '+task+' 검토 창을 열까요?'))return window.reviewRange(task,area,question)
    }
    if(engine.value==='검색')throw Error('AI 연결을 먼저 확인하세요.')
    clear()
    const ticket=seq,how=engine.value
    const previous=chat.at(-1)
    const history=previous?'나 · '+previous.question.slice(0,180)+'\nAI · '+previous.answer.slice(0,250):''
    const req={project:root,node:current.id,engine:how,mode,question,history,selectionStart,
      selection:$('useSelected').checked?selection:'',start:0,searchMode:'hybrid'}
    state.textContent='관련 원고를 찾는 중…'
    chatLock(true)
    try{
      await flush()
      const plan=await tracked('ai-preview',req,ticket)
      if(ticket!==seq)return
      const sources=plan.sources.map(({id,title,text})=>({id,title,text}))
      async function deliver(){
        if(ticket!==seq)return
        approve=null;scope();box.classList.remove('confirming')
        out.replaceChildren()
        chatLock(true)
        state.textContent='답변 생성 중…'
        chatLog(question)
        try{
          const result=await api('ai-run',{...req,token:plan.token,consent:how!=='Mac'})
          if(!result.answer?.trim())throw Error('빈 답변입니다. 질문을 조금 바꿔 주세요.')
          chat.push({question,answer:result.answer,engine:how,sources})
          unsaved=true
          input.value='';draft=''
          chatLog()
          state.textContent='대화 저장 중…'
          try{
            await saveChat()
            state.textContent=(result.cached?'이전 응답 · ':'')+'대화 저장됨'
          }catch(e){
            state.textContent='답변은 받았지만 저장하지 못했습니다. '+e.message
            button(out,'새 대화로 사본 저장',async()=>{
              thread='';revision=0
              await saveChat()
              out.replaceChildren();chatLog();state.textContent='대화 사본 저장됨'
            })
          }
        }catch(e){chatLog();state.textContent=e.message}
        finally{
          chatLock(false)
          input.focus()
          refresh().catch(()=>{})
        }
      }
      if(how==='Mac'||$('directChat').checked)return await deliver()
      state.textContent=how+'에 질문과 '+(history?'직전 대화 일부, ':'')+'참고 자료 '+sources.length+'개를 전송합니다. 유료 계정은 과금될 수 있습니다.'
      const preview=el(out,'details')
      el(preview,'summary','전송 내용 확인')
      el(preview,'pre',question+(history?'\n'+history:''))
      for(const s of sources)el(preview,'pre',s.id+' · '+s.title+'\n'+s.text)
      box.classList.add('confirming')
      approve=deliver
      $('runAI').textContent='동의하고 보내기 ↵'
      input.disabled=false
      input.focus()
      button(out,'취소',()=>{clear();input.focus()})
      $('runAI').scrollIntoView({block:'nearest'})
    }finally{chatLock(false)}
  }
  function diff(p,a,b){
    let i=0,j=0
    while(i<Math.min(a.length,b.length)&&a[i]===b[i])i++
    while(j<Math.min(a.length,b.length)-i&&a[a.length-j-1]===b[b.length-j-1])j++
    const row=el(p,'div','','compare')
    for(const [name,text] of [['원문',a],['제안',b]]){
      const col=el(row,'div')
      el(col,'small',name)
      const pre=el(col,'pre',text.slice(0,i))
      el(pre,'mark',text.slice(i,text.length-j)||'∅')
      pre.append(text.slice(text.length-j))
    }
  }
  function showSources(plan,expanded){
    evidence.replaceChildren()
    if(plan.retrieval)el(evidence,'p',plan.retrieval==='E5'?'이 Mac에서 E5로 검색 · 유사도는 사실 여부나 확률을 나타내지 않습니다.':plan.retrieval)
    if(plan.facts)el(evidence,'p',plan.facts)
    el(evidence,'b','참고 자료 · '+plan.sources.length+'개')
    for(const s of plan.sources){
      const d=el(evidence,'details')
      el(d,'summary',s.id+'　'+s.title+(s.similarity==null?'':'  ·  코사인 '+s.similarity.toFixed(3)))
      d.open=expanded
      el(d,'pre',s.text)
      if(s.node)button(d,'원고 열기',async()=>{
        box.close()
        await run(()=>openNode(s.node))()
        const offset=Array.from(body.value).slice(0,s.pos||0).join('').length
        const pos=body.value.startsWith(s.text,offset)?offset:body.value.indexOf(s.text)
        if(pos>=0){body.focus();body.setSelectionRange(pos,pos+s.text.length)}
      })
    }
  }
  function render(plan,result,req,review=null){
    out.replaceChildren()
    const task=req.mode
    state.textContent=(result.cached?'저장된 응답':'분석 완료')+' · '+req.engine+' · AI 판단은 원문과 대조하세요.'
    if(result.omitted)state.textContent+=' 중복 또는 근거가 불분명한 항목 '+result.omitted+'건 제외.'
    if(result.dialogue)el(out,'pre',result.dialogue)
    if(task==='독자 시점')el(out,'b','독자 반응 예측 · 주관적 평가')
    if(['표현 추천','말투 분석','독자 시점'].includes(task))el(out,'pre',result.answer)
    else if(!result.findings.length)el(out,'p','이 구간에서 원문과 대조할 수 있는 제안이 없습니다.')
    if(result.stats)el(out,'p','반복 단어와 어미 · '+result.stats)
    let expected=body.value
    const original=review?.original??expected,edits=review?.edits??[]
    if(task==='충돌 감지'||task==='문장 교정')$('checks').replaceChildren()
    for(const f of result.findings){
      const s=plan.sources.find(x=>x.id===f.source)
      const c=el(out,'div','','finding')
      let reminder
      if(task==='충돌 감지'||task==='문장 교정'){
        reminder=button($('checks'),task+' · '+f.name+' · '+f.quote.slice(0,32),async()=>{
          if(current.id!==s.node||body.value!==expected){reminder.remove();return}
          box.showModal()
          switchMode(task)
          render(plan,result,req,{original,edits})
        })
      }
      el(c,'b',f.name+' · '+s.id+' '+s.title)
      if(task==='문장 교정')diff(c,f.quote,f.replacement)
      else el(c,'p','“'+f.quote+'”')
      el(c,'p',f.reason)
      if(task==='문장 교정'){
        button(c,'이 변경 수락',async()=>{
          await flush()
          const offset=Array.from(original).slice(0,s.pos).join('').length
          const within=s.text.indexOf(f.quote)
          if(within<0||within!==s.text.lastIndexOf(f.quote))throw Error('같은 구절이 여럿입니다. 한 곳만 선택해 다시 분석하세요.')
          const location=offset+within
          const at=location+edits.filter(x=>x.location<location).reduce((n,x)=>n+x.delta,0)
          if(current.id!==s.node||body.value!==expected||expected.slice(at,at+f.quote.length)!==f.quote)throw Error('원문이 변경되었습니다. 다시 분석하세요.')
          const target=current.id
          await api('snapshot',current)
          if(target!==current?.id||expected!==body.value||!box.open)throw Error('현재 원고를 다시 확인해 주세요.')
          edits.push({location,delta:f.replacement.length-f.quote.length})
          editorHistory.replace(at,at+f.quote.length,f.replacement)
          expected=body.value
          window.proofMode?.('문장 교정')
          await flush()
          await versions()
          reminder?.remove()
          result.findings=result.findings.filter(x=>x!==f)
          c.textContent='적용 완료 · 이전 버전에서 복원 가능'
        },'primary')
      }
      if(task==='설정 추출'){
        const pick=el(c,'select')
        pick.setAttribute('aria-label','등록 유형')
        const kinds=['인물','세계관','상태','관계','사건','복선','정보']
        for(const k of kinds)pick.add(new Option(k))
        pick.value=kinds.includes(f.kind)?f.kind:({character:'인물',person:'인물',event:'사건',relationship:'관계'})[f.kind]||'세계관'
        button(c,'등록안 검토',()=>studio.propose(pick.value,f,s),'primary')
      }
      if(task==='충돌 감지'){
        if(f.replacement)el(c,'p','수정 방향 · '+f.replacement)
        button(c,'의도한 변화 기록',()=>studio.propose('아이디어',{...f,name:'의도한 변화 · '+f.name},s))
      }
      button(c,task==='충돌 감지'?'무시':'거절',()=>{
        reminder?.remove()
        result.findings=result.findings.filter(x=>x!==f)
        c.remove()
      })
    }
    if(req.start+plan.step<plan.total)button(out,'다음 구간 분석',()=>req.engine==='검색'?localReview(req.start+plan.step):execute(req.start+plan.step))
    showSources(plan,false)
  }
  async function localReview(start=0){
    clear()
    const ticket=seq
    await flush()
    const question=mode==='말투 분석'?(preset.value==='직접 입력'?input.value.trim():preset.value):''
    if(mode==='말투 분석'&&!question)throw Error('분석할 인물을 선택하세요.')
    const req={mode,node:current.id,project:root,engine:'검색',question,start,selectionStart,selection:$('useSelected').checked?selection:''}
    state.textContent='작품 내 근거를 확인하고 있습니다…'
    const {plan,result}=await tracked('ai-checks',req,ticket)
    if(ticket===seq){
      render(plan,result,req)
      state.textContent=mode==='말투 분석'?plan.speaker+' · 발화 근거가 있는 대사 '+plan.samples+'개 · 화자가 모호한 대사 제외':'기본 규칙 점검 · '+result.findings.length+'건 · 외부 전송 없음'
    }
  }
  $('localReview').onclick=()=>localReview().catch(e=>state.textContent=e.message)
  async function tracked(op,req,ticket){
    let waiting=true
    const poll=setInterval(async()=>{
      try{
        const status=await api('ai-progress',{project:req.project})
        if(waiting&&ticket===seq&&status.total)state.textContent='이 Mac에서 E5 색인 생성 중 · '+status.done+' / '+status.total+'개 구간'
      }catch{}
    },1000)
    try{return await api(op,req)}
    finally{waiting=false;clearInterval(poll)}
  }
  async function execute(start=0){
    if(mode==='AI 채팅')return sendChat()
    clear()
    const ticket=seq
    const how=mode==='원고 검색'?'검색':engine.value
    if(how==='검색'&&mode!=='원고 검색')throw Error('사용 가능한 모델이 없습니다. 원고 검색을 선택하세요.')
    const q=input.value.trim()
    if(!q&&(['AI 채팅','원고 검색','표현 추천'].includes(mode)||preset.value==='사용자 정의'||preset.value==='직접 입력'))throw Error('요청 내용을 입력하세요.')
    $('runAI').disabled=true
    try{
      await flush()
      const req={project:root,node:current.id,mode,searchMode:$('retrievalMode').hidden?'hybrid':$('retrievalMode').value,question:[preset.value==='직접 입력'?'':preset.value,q].filter(Boolean).join(' · '),engine:how,selectionStart,selection:$('useSelected').checked?selection:'',history:'',start}
      state.textContent='작품 내 관련 자료 검색 중…'
      const plan=await tracked('ai-preview',req,ticket)
      if(ticket!==seq)return
      showSources(plan,how==='검색')
      if(how==='검색'){state.textContent='원고 검색 완료 · 관련도순 최대 30개';return}
      if(mode==='말투 분석'&&!plan.samples){state.textContent='명시적으로 화자를 확인한 대사가 없습니다. 인물명과 발화 표현 또는 이름 뒤의 콜론을 확인하세요.';return}
      if(!plan.sources.length&&mode!=='표현 추천'){state.textContent='관련 자료가 없습니다. 인물 이름이나 회차를 포함해 주세요.';return}
      async function generate(){
        if(ticket!==seq)return
        state.textContent=how+' 분석 중…'
        const result=await api('ai-run',{...req,token:plan.token,consent:['Groq','OpenAI'].includes(how)})
        if(ticket!==seq)return
        render(plan,result,req)
        if(['Groq','OpenAI'].includes(how))await refresh()
      }
      if(['Groq','OpenAI'].includes(how)){
        state.textContent=how==='Groq'?'아래 요청과 원고를 Groq로 보냅니다. Free 플랜인지 확인하세요. 유료 계정은 과금될 수 있습니다.':'아래 요청과 자료를 OpenAI로 보냅니다. API 요금이 발생할 수 있습니다.'
        el(out,'p','요청 · '+(req.question||mode)+' · 참고 자료 '+plan.sources.length+'개')
        button(out,'동의하고 이번 요청 전송',generate,'danger')
      }else await generate()
    }finally{if(ticket===seq)$('runAI').disabled=false}
  }
  function saved(){
    $('assistant').textContent='✧ AI 채팅'
    clearTimeout(timer)
    pending=null
    if(!window.menuVisible('AI')||!$('autoLocal').checked||!available?.mac||!body.value.trim())return
    const chars=Array.from(body.value)
    const cursor=Array.from(body.value.slice(0,body.selectionEnd)).length
    const begin=Math.max(0,cursor-600)
    const req={project:root,node:current.id,mode:'설정 추출',engine:'Mac',question:'',start:0,selectionStart:begin,selection:chars.slice(begin,Math.max(800,cursor+200)).join('')}
    const version=current.revision
    timer=setTimeout(async()=>{
      try{
        const plan=await api('ai-preview',req)
        const result=await api('ai-run',{...req,token:plan.token})
        if(req.node===current?.id&&version===current.revision&&$('autoLocal').checked){
          pending={plan,result,req}
          $('assistant').textContent='✧ 추출 결과 '+result.findings.length
        }
      }catch(e){$('connection').textContent=e.message}
    },4000)
  }
  const tool=el($('modeBar'),'select')
  tool.setAttribute('aria-label','AI 도구')
  for(const k of Object.keys(modes))tool.add(new Option(k))
  tool.onchange=()=>switchMode(tool.value)

  async function launch(requested,question=''){
    if(busy||working)return
    if(!current){$('status').textContent='작품을 먼저 만들어 주세요.';return}
    selectionStart=Array.from(body.value.slice(0,body.selectionStart)).length
    selection=body.value.slice(body.selectionStart,body.selectionEnd)
    $('selectionLabel').hidden=!selection.trim()
    $('useSelected').checked=!!selection.trim()
    if(box.open)return
    input.disabled=true
    $('runAI').disabled=true
    $('aiPage').inert=true
    box.showModal()
    $('modeBar').inert=true
    state.textContent='작품 불러오는 중…'
    try{
      await flush()
      await refresh()
      if(!box.open)return
      $('aiPage').inert=false
      switchMode(pending&&!requested?'설정 추출':requested||'AI 채팅')
      if(question&&mode==='AI 채팅'){
        input.value=question
        quickQuestion.value='';quickQuestion.oninput()
        input.focus()
        if(engine.value!=='검색')await sendChat()
      }
      if(pending&&!requested){render(pending.plan,pending.result,pending.req);pending=null}
      $('assistant').textContent='✧ AI 채팅'
    }catch(e){state.textContent=e.message}finally{$('aiPage').inert=false;if(!working)$('modeBar').inert=false}
  }
  $('assistant').onclick=()=>launch()
  $('runAI').onclick=()=>(approve?approve():execute()).catch(e=>state.textContent=e.message)
  $('autoLocal').onchange=()=>{if(!$('autoLocal').checked){clearTimeout(timer);pending=null}}
  $('aiClose').onclick=()=>box.close()
  $('retrievalMode').onchange=clear
  engine.onchange=()=>{const q=input.value;switchMode(mode);input.value=q}
  for(const e of [input,preset,$('useSelected')])e.oninput=()=>{if(['Groq','OpenAI'].includes(engine.value))clear()}
  for(const k of ['AI 채팅','충돌 감지','문장 교정','말투 분석']){
    button($('assistLinks'),k,async()=>{
      if(busy)return
      await launch(k)
    })
  }
  return {launch,saved,reset,provider:()=>available?.provider,reader:()=>launch('독자 시점')}
})()

// One in-memory review per project and mode. No manuscripts in browser storage.
;(()=>{
  const modes=['설정 추출','충돌 감지','오류 탐지','복선 분석','정보 추적','말투 분석','문장 교정','AI 채팅','독자 시점']
  const jobs=new Map()
  const make=(parent,tag,text='',cls='')=>{
    const e=document.createElement(tag)
    e.textContent=text
    e.className=cls
    parent.append(e)
    return e
  }
  const dlg=make(document.body,'dialog','','book-review')
  const top=make(dlg,'div','','row')
  make(top,'h2','범위 분석')
  const msg=make(dlg,'p')
  msg.setAttribute('role','status')
  const row=make(dlg,'div','','row')
  const scope=make(row,'select')
  scope.setAttribute('aria-label','분석 범위')
  for(const k of ['전체 원고','현재 권','현재 회차','현재 장면','선택한 문장'])scope.add(new Option(k))
  scope.onchange=display
  function range(){
    const params={scope:scope.value,node:current.id}
    if(scope.value==='선택한 문장'){
      params.fromChar=Array.from(body.value.slice(0,body.selectionStart)).length
      params.toChar=Array.from(body.value.slice(0,body.selectionEnd)).length
    }
    return params
  }
  const mode=make(row,'select')
  mode.setAttribute('aria-label','전체 분석 유형')
  modes.forEach(k=>mode.add(new Option(k)))
  const engine=make(row,'select')
  engine.setAttribute('aria-label','전체 분석 방식')
  const q=make(dlg,'textarea')
  q.rows=2
  q.maxLength=750
  q.placeholder='추가 요청 또는 작품 전체에 대한 질문'
  const note=make(dlg,'p')
  const controls=make(dlg,'div','','row')
  const progress=make(dlg,'progress')
  const results=make(dlg,'div')
  let job,active=false,stop=false,cloudReady=false
  function btn(parent,text,fn,cls=''){
    const b=make(parent,'button',text,cls)
    b.onclick=async()=>{
      b.disabled=true
      try{await fn()}catch(e){msg.textContent=e.message;msg.scrollIntoView({block:'nearest'})}
      finally{b.disabled=false}
    }
    return b
  }
  btn(top,'닫기',()=>dlg.close())
  function key(){return root+'|'+mode.value+'|'+(scope.value==='전체 원고'?'all':JSON.stringify(range()))}
  function lock(on){
    active=on
    scope.disabled=mode.disabled=engine.disabled=q.disabled=on
    pause.hidden=!on
    start.hidden=on
    prepare.hidden=on
    results.inert=on
  }
  function display(){
    results.replaceChildren()
    job=jobs.get(key())
    msg.textContent=''
    note.textContent=mode.value==='독자 시점'?'회차와 장면만 원고 순서대로 읽습니다.':'원고 순서대로 분석합니다.'
    progress.hidden=start.hidden=true
    q.value=job?.req.question||''
    engine.replaceChildren()
    engine.add(new Option(cloudReady==='Groq'?'Groq · 무료 한도 확인':cloudReady?'OpenAI · 유료':'AI 키 없음',cloudReady||''))
    engine.options[0].disabled=!cloudReady
    if(!['AI 채팅','독자 시점'].includes(mode.value))engine.add(new Option('기본 점검 · 외부 전송 없음','검색'))
    engine.value=job?.req.engine||engine.options[engine.length-1].value
    labelAction()
    prepare.disabled=!cloudReady&&engine.length===1
    if(mode.value==='설정 추출')note.textContent+=' 기본 점검은 발화자 이름과 일부 장소·조직·사건 표현만 찾습니다.'
    if(!cloudReady)msg.textContent=prepare.disabled?'AI 연결이 필요한 기능입니다.':'기본 점검만 가능합니다.'
    if(job){
      job.reports.forEach((r,i)=>card(r,i))
      status()
    }
  }
  function status(){
    const {plan,reports,req}=job
    const n=reports.length
    progress.hidden=false
    progress.max=plan.count
    progress.value=n
    msg.textContent=(n===plan.count?'완료':active?'분석 중':'대기')+' · '+n+' / '+plan.count+'구간 · '+reports.reduce((s,r)=>s+r.result.findings.length,0)+'건'
    note.textContent=plan.chars.toLocaleString()+'자 · '+plan.titles.length+'개 제목 · '+plan.titles.slice(0,5).join(', ')+(plan.titles.length>5?' 외':'')+
      (['Groq','OpenAI'].includes(req.engine)?'\n'+req.engine+'에 선택 범위의 본문과 제목, 요청, 이전 분석 요약'+(['독자 시점','오류 탐지','문장 교정'].includes(req.mode)?'':' 및 관련 설정(이미지 제외)')+(req.history?' 및 직전 질의응답':'')+'을 구간별로 전송합니다. 남은 요청 '+(plan.count-n)+'회. 무료 한도 확인 · 유료 플랜은 과금될 수 있습니다.':'\n외부 AI 전송 없음.')+
      '\n같은 탭에서 중단·재개 가능 · 새로고침하면 결과가 사라집니다. 원고나 설정 변경 후에는 새 분석이 필요합니다.'
    start.hidden=active||n===plan.count||(req.engine!=='검색'&&req.engine!==cloudReady)
    prepare.classList.toggle('primary',start.hidden)
    start.textContent=['Groq','OpenAI'].includes(req.engine)?'전송에 동의하고 '+(n?'이어하기':'시작'):(n?'이어하기':'점검 시작')
  }
  async function open(src,quote){
    if(active)return
    dlg.close()
    await flush()
    await openNode(src.node)
    const offset=Array.from(body.value).slice(0,src.pos).join('').length
    if(!body.value.startsWith(src.text,offset))throw Error('원고가 바뀌었습니다.')
    const at=offset+src.text.indexOf(quote)
    body.focus()
    body.setSelectionRange(at,at+quote.length)
  }
  function card(report,i){
    const {sources,result}=report
    const src=sources[0]
    const entry=make(results,'details')
    results.prepend(entry)
    make(entry,'summary',(i+1)+'. '+src.title+' · '+result.findings.length+'건')
    entry.open=i===job.plan.count-1
    if(result.answer)make(entry,'pre',(job.req.mode==='독자 시점'?'주관적 독자 반응':'AI 누적 분석 · 원문 확인 필요')+'\n'+result.answer)
    if(result.stats)make(entry,'pre',result.stats)
    if(result.omitted)make(entry,'small','근거 부족 등으로 제외 '+result.omitted+'건')
    for(const f of result.findings){
      const c=make(entry,'div','','finding')
      make(c,'b',f.kind+' · '+f.name)
      make(c,'pre','“'+f.quote+'”')
      make(c,'p',f.reason)
      if(f.replacement)make(c,'pre','→ '+f.replacement)
      btn(c,'원문 보기',()=>open(src,f.quote).catch(e=>alert(e.message)))
      if(['복선 분석','정보 추적','설정 추출'].includes(job.req.mode)){
        const pick=make(c,'select')
        for(const k of ['인물','세계관','상태','관계','사건','복선','정보'])pick.add(new Option(k))
        pick.value=f.kind
        if(!pick.value)pick.value='세계관'
        btn(c,'등록안 검토',()=>studio.propose(pick.value,f,src))
      }
      if(job.req.mode==='문장 교정')btn(c,'이 교정 수락',async()=>{
        if(src.text.indexOf(f.quote)!==src.text.lastIndexOf(f.quote))throw Error('반복 구절은 원문에서 개별 선택해 주세요.')
        const doc=await api('read',{id:src.node})
        if(doc.revision!==(job.edited?.[doc.id]??src.revision))throw Error('원고가 변경되었습니다. 다시 분석하세요.')
        const at=doc.body.indexOf(f.quote)
        if(at<0||at!==doc.body.lastIndexOf(f.quote))throw Error('구절이 없거나 중복됩니다. 원문에서 확인하세요.')
        const updated=doc.body.slice(0,at)+f.replacement+doc.body.slice(at+f.quote.length)
        const saved=await api('save',{...doc,body:updated,backup:true})
        job.edited??={}
        job.edited[doc.id]=saved.revision
        if(current.id===doc.id)await openNode(doc.id)
        result.findings=result.findings.filter(x=>x!==f)
        c.textContent='적용 완료 · 이전 버전에서 복원 가능'
      },'primary')
      btn(c,'제외',()=>{result.findings=result.findings.filter(x=>x!==f);c.remove();status()})
    }
    const refs=make(entry,'details')
    make(refs,'summary','분석 원문 및 대조 자료')
    for(const s of sources)make(refs,'pre',s.id+' · '+s.title+'\n'+s.text)
  }
  const prepare=btn(controls,'분석 범위 확인',async()=>{
    if(active)return
    if(job?.reports.length&&!confirm('이 유형의 이전 검토 결과를 새 분석으로 교체할까요?'))return
    const req={...range(),project:root,mode:mode.value,question:q.value.trim(),engine:engine.value}
    if(mode.value==='AI 채팅'&&job?.reports.length===job?.plan?.count&&job&&confirm('직전 질문과 최종 답변 일부를 후속 질문의 문맥으로 포함할까요?')){
      req.history=(job.req.question+'\n'+job.reports.at(-1).result.answer).slice(0,1800)
    }
    msg.textContent='분석 범위를 확인하는 중…'
    const plan=await api('ai-book-plan',req)
    if(['Groq','OpenAI'].includes(req.engine)&&plan.provider!==req.engine)throw Error('AI 설정이 변경되었습니다. 새로고침하세요.')
    if(root!==req.project||mode.value!==req.mode||!dlg.open||req.scope!==scope.value)return
    jobs.set(key(),{req,plan,reports:[]})
    display()
    if(req.engine==='검색')start.click()
  })
  prepare.classList.add('primary')
  const start=btn(controls,'시작',async()=>{
    if(active||!job)return
    const {req,plan,reports}=job
    if(req.question!==q.value.trim()||req.engine!==engine.value)throw Error('변경한 조건으로 새 분석 범위를 확인하세요.')
    stop=false
    lock(true)
    let error=''
    try{
      while(!stop&&reports.length<plan.count){
        status()
        if(req.engine==='Groq'&&reports.length>0){
          for(let left=45;left>0&&!stop;left--){
            msg.textContent='Groq 요청 간격 조절 중 · '+reports.length+' / '+plan.count+'구간 · '+left+'초 후 계속'
            await new Promise(resolve=>setTimeout(resolve,1000))
          }
          if(stop)break
          status()
        }
        const r=await api('ai-book-step',{...req,index:reports.length,stamp:plan.stamp,
          consent:['Groq','OpenAI'].includes(req.engine),memory:reports.at(-1)?.result.answer||''})
        reports.push(r)
        card(r,reports.length-1)
      }
    }catch(e){error=e.message}
    finally{lock(false);status();if(error)msg.textContent+=' · '+error}
  },'primary')
  const pause=btn(controls,'현재 구간 후 중지',()=>{stop=true;msg.textContent='현재 요청 완료 후 중지합니다.'})
  pause.hidden=true
  dlg.onclose=()=>{stop=true}
  function labelAction(){
    prepare.textContent=engine.value==='검색'?'기본 점검 시작':'분석 범위 확인'
    start.hidden=!job||q.value.trim()!==job.req.question||engine.value!==job.req.engine||job.reports.length===job.plan.count
    prepare.classList.toggle('primary',start.hidden)
  }
  q.oninput=labelAction
  engine.onchange=labelAction
  mode.onchange=display
  window.reviewRange=async(requested,area='전체 원고',question='')=>{
    if(active)throw Error('마지막 요청 처리 중입니다. 잠시 후 다시 여세요.')
    await flush()
    const status=await api('ai-status',{project:root})
    cloudReady=status.chatOnly?null:status.provider
    $('aiBox').close()
    for(const opt of mode.options){
      const feature={'복선 분석':'복선','말투 분석':'등장인물','정보 추적':'정보 추적'}[opt.value]
      opt.hidden=!!feature&&!window.menuVisible(feature)
    }
    mode.value=modes.includes(requested)?requested:'AI 채팅'
    scope.value=area
    display()
    if(question){q.value=question;labelAction()}
    dlg.showModal()
  }
  const rangeAction=make($('modeBar'),'button','범위 분석')
  rangeAction.id='rangeAction'
  rangeAction.onclick=async()=>{
    rangeAction.disabled=true
    try{
      const task=$('modeBar').querySelector('select').value
      await window.reviewRange(task,$('useSelected').checked?'선택한 문장':'전체 원고',$('questionAI').value)
    }catch(e){$('aiState').textContent=e.message}
    finally{rangeAction.disabled=false}
  }
})()
