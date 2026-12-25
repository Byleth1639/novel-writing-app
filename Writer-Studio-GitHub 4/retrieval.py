"""Project-local lexical, concept and neural retrieval."""
import embeddings
import statistics
import semantics
import json
import re
import math
from collections import Counter

GROUPS = ['부상 상처 다치 다쳤 피투성이 골절 injury wounded','사망 죽었 죽음 숨졌 살해 dead died',
          '위치 장소 도착 어디 머물 이동 where location','소지품 장비 가진 갖고 보유 들고 무기 inventory',
          '감정 기분 심리 마음 emotion','대화 대사 말했 말했다 말투 발언 dialogue',
          '비밀 정체 숨기 폭로 밝히 진실 secret','능력 기술 마법 주문 skill magic',
          '연인 사랑 애정 love','배신 배반 betrayal','복선 단서 암시 예고 foreshadowing']

def vector(text):
    text=text.casefold()
    counts=Counter()
    for token in re.findall(r'[가-힣a-z0-9]+',text):
        counts[token]+=2
        for i in range(len(token)-1):
            counts[token[i:i+2]]+=1
    for i,g in enumerate(GROUPS):
        if any(t in text for t in g.split()):
            counts['#'+str(i)]+=5
    return {k:1+math.log(v) for k,v in counts.items()}

def passages(text):
    start=0
    while start<len(text):
        stop=min(start+600,len(text))
        if stop<len(text):
            br=text.rfind('\n',start+340,stop)
            if br>0:stop=br+1
        yield start,text[start:stop]
        if stop==len(text):break
        start=stop-64

def collect(db,project,node,mode=None):
    rows=db.execute("""WITH RECURSIVE tree(id,path) AS (
        SELECT id,title FROM nodes WHERE id=? AND parent IS NULL
        UNION ALL SELECT n.id,tree.path||' / '||n.title FROM nodes n JOIN tree ON tree.id=n.parent)
        SELECT n.id,n.revision,path FROM nodes n JOIN tree ON tree.id=n.id ORDER BY n.id""",(project,)).fetchall()
    paths={r[0]:r[2] for r in rows}
    if node not in paths:raise ValueError('작품과 회차를 확인하세요.')
    docs=[]
    for i,rev,path in rows:
        cached=db.execute('SELECT pos,excerpt,features,revision FROM passages WHERE node=? ORDER BY pos',(i,)).fetchall()
        if not cached or cached[0][3]!=rev:
            text=db.execute('SELECT body FROM nodes WHERE id=?',(i,)).fetchone()[0]
            cached=[(pos,s,json.dumps(vector(s),ensure_ascii=False),rev) for pos,s in passages(text)] or [(0,'','{}',rev)]
            db.execute('DELETE FROM passages WHERE node=?',(i,))
            db.executemany('INSERT INTO passages(node,pos,excerpt,features,revision) VALUES(?,?,?,?,?)',[(i,*row) for row in cached])
        for pos,s,features,_ in cached:
            if s.strip():docs.append((dict(node=i,title=path,pos=pos,text=s,revision=rev),json.loads(features)))
    records=[json.loads(r[0]) for r in db.execute("SELECT json_remove(payload,'$.이미지') FROM records WHERE project=?",(project,))]
    if mode=='충돌 감지':
        records=as_of(db,project,node,records)
        from production import tree,chapters
        ordered=tree(db,project)
        groups,owner=chapters(ordered)
        if owner.get(node):
            visible=set()
            for n in ordered:
                if n['kind'] in ('회차','장면'):visible.add(n['id'])
                if n['id']==node:break
            docs=[pair for pair in docs if pair[0]['node'] in visible]
            paths={k:v for k,v in paths.items() if k in visible}
    concepts=semantics.glossary(records)
    for doc,vec in docs:
        vec.update(semantics.encode(doc['text'],concepts))
    for n,raw in db.execute("SELECT node,value FROM extras WHERE kind='summary'"):
        if n not in paths:continue
        text=json.loads(raw)['text']
        if text.strip():
            title='회차 요약 · '+paths[n]
            for pos,part in passages(text):
                docs.append((dict(summary=n,title=title,text=part,pos=pos),vector(part+' '+title)))
    names={x['uid']:x['name'] for x in records}
    for x in records:
        def link(v):
            if isinstance(v,list):return ', '.join(link(a) for a in v)
            return names.get(v,str(v))
        parts=[]
        for key,value in x.items():
            if not value or key in ['uid','kind','order','색상','이미지']:continue
            if key in ['회차','최초등장','획득회차','시작','종료','배치','회수예정','실제회수'] and str(value).isdigit():
                value=paths.get(int(value),'삭제됨')
            parts.append(('이름' if key=='name' else key)+' '+link(value))
        title=x['kind']+' · '+x['name']
        if x['kind'] in ['아이디어','플롯','복선']:title='계획 / '+title
        # Keep short state fields available even when the profile has a long biography.
        parts.sort(key=lambda part:(not part.startswith('이름 '),len(part)))
        text=' | '.join(parts)
        for pos,part in passages(text):
            if pos:part='이름 '+x['name']+' | '+part
            docs.append((dict(uid=x['uid'],title=title,text=part),vector(part+' '+title)))
    return docs,concepts

def as_of(db,project,node,records):
    from production import chapters,tree
    groups,owner=chapters(tree(db,project))
    order={str(k):i for i,k in enumerate(groups)}
    cutoff=order.get(str(owner.get(node)))
    if cutoff is None:return records
    recent={}
    rest=[]
    for x in records:
        kind=x['kind']
        if kind in ('아이디어','플롯'):continue
        if kind not in ('상태','정보'):
            if kind=='사건' and order.get(str(x.get('회차')),-1)>cutoff:continue
            if kind=='관계' and (order.get(str(x.get('시작')),-1)>cutoff or order.get(str(x.get('종료')),cutoff)<cutoff):continue
            if kind=='복선' and (x.get('상태') in ('계획','폐기') or order.get(str(x.get('배치')),-1)>cutoff):continue
            rest.append(x)
            continue
        when=x.get('회차') or x.get('획득회차')
        at=order.get(str(when),-1)
        if at>cutoff or (when and at<0):continue
        key=(kind,x.get('인물'),x.get('관점'),x['name'] if kind=='정보' else '')
        if key not in recent or recent[key][0]<=at:recent[key]=(at,x)
    states={x.get('인물'):x for _,x in recent.values() if x['kind']=='상태'}
    for x in rest:
        if x['kind']=='인물' and x['uid'] in states:
            latest=states[x['uid']]
            for field in ['생존','신체상태','감정','소지품','위치','능력']:
                if latest.get(field):x[field]=latest[field]
    return rest+[x for _,x in recent.values()]

def retrieve(db,p):
    outer=db.in_transaction
    docs,concepts=collect(db,p['project'],p['node'],p['mode'])
    # Release the index write lock before the potentially long first inference.
    if not outer and db.in_transaction:db.commit()
    q=p.get('question','').strip()
    mode=p['mode']
    selected=p.get('selection','')
    primary=[d for d,_ in docs if d.get('node')==p['node']]
    if selected:
        full=db.execute('SELECT body FROM nodes WHERE id=?',(p['node'],)).fetchone()[0]
        if selected not in full or not selected.strip():raise ValueError('선택 범위가 변경되었습니다.')
        offset=p.get('selectionStart',full.index(selected))
        if not isinstance(offset,int) or offset<0 or not full.startswith(selected,offset):
            raise ValueError('원고가 바뀌었습니다. 선택 범위를 다시 지정하세요.')
        primary=[dict(primary[0],text=s,pos=offset+pos) for pos,s in passages(selected)]
    focused=mode in ('설정 추출','충돌 감지','문장 교정')
    if focused and not primary:raise ValueError('분석할 원고를 먼저 작성하세요.')
    start=max(0,int(p.get('start',0)))
    capacity=2 if p.get('engine')=='Mac' else 6
    focus=primary[start:start+capacity] if focused or selected else []
    if not focus and primary and (focused or selected):focus=primary[:capacity]
    if not q and mode=='원고 검색':raise ValueError('검색어를 입력하세요.')
    search=q+' '+' '.join(s['text'] for s in focus)
    query=vector(search)
    query.update(semantics.encode(search,concepts))
    for d,v in docs:
        if 'uid' in d or 'summary' in d:
            v.update(semantics.encode(d['text']+' '+d['title'],concepts))
    if mode in ('AI 채팅','원고 검색'):semantics.related(query,docs)
    latest=mode=='AI 채팅' and any(w in q for w in ['마지막','최근','last appearance'])
    unresolved=mode=='AI 채팅' and '복선' in q and any(t in q for t in ('미회수','않','남은'))
    mentioned={key for key,weight in query.items() if key.startswith('@') and weight>=4}
    chapter_terms=re.findall(r'(?<!\d)\d+화',q)
    if mode=='AI 채팅' and not focus and any(w in q for w in ['이 장면','이 회차','현재','이번 화','지금 쓰']):
        focus=primary[:1]
    freq=Counter(k for _,vec in docs for k in vec)
    def score(pair):
        d,v=pair
        if unresolved and ('복선 ·' not in d['title'] or any(w in d['text'] for w in ['상태 회수 완료','상태 폐기'])):return 0
        if chapter_terms and mode=='AI 채팅' and not any(re.search(r'(?<!\d)'+t,d['title']) for t in chapter_terms):return 0
        smaller=query if len(query)<len(v) else v
        similarity=sum(query[k]*v[k]*math.log(2+len(docs)/(freq[k]+1)) for k in smaller if k in query and k in v)
        similarity/=math.sqrt(1+sum(a*a for a in v.values()))
        if q and q.casefold() in (d['title']+' '+d['text']).casefold():similarity+=20
        elif mode in ('원고 검색','AI 채팅') and not focus and len(q)>=5 and not unresolved:
            common=query.keys() & v.keys()
            if len(common)<2 and not any(t.startswith(('@','#')) or len(t)>2 for t in common):
                similarity=0
        if q and any(t in d['title'] for t in q.split() if len(t)>1):similarity+=3
        if 'summary' in d and ('요약' in q or '줄거리' in q):similarity+=5
        if chapter_terms and mode=='AI 채팅':similarity+=10
        if unresolved:similarity+=10
        if latest and mentioned and 'node' in d and mentioned.issubset(v):similarity+=100
        if d.get('node')==p['node'] and not q:similarity+=1
        return similarity
    scores={id(d):score((d,v)) for d,v in docs}
    search_mode=p.get('searchMode','hybrid') if mode=='원고 검색' else 'hybrid'
    neural={}
    engine='기본 검색'
    if mode in ('원고 검색','AI 채팅','충돌 감지') and search_mode!='keyword' and not unresolved:
        neural,engine=embeddings.rank(db,p['project'],search,docs)
        if neural:
            center=statistics.median(neural.values())
            notes={r[0] for r in db.execute("SELECT id FROM nodes WHERE kind IN ('프로젝트','폴더','권')")}
            for doc,_ in docs:
                key=id(doc)
                similarity=neural[key]
                if chapter_terms and mode=='AI 채팅' and not scores[key]:continue
                if mode=='원고 검색' and search_mode=='semantic':
                    scores[key]=similarity
                elif scores[key]>0 or (doc.get('node') not in notes and similarity>=.76 and
                        similarity-center>=(.008 if mode=='원고 검색' else .024)):
                    scores[key]+=max(0,similarity-center)*90
    ranked=sorted(docs,key=lambda pair:scores[id(pair[0])],reverse=True)
    if latest and mentioned:
        from production import tree
        sequence={n['id']:i for i,n in enumerate(tree(db,p['project']))}
        ranked.sort(key=lambda pair:(sequence.get(pair[0].get('node'),-1),pair[0].get('pos',0))
                    if 'node' in pair[0] and mentioned.issubset(pair[1]) else (-1,-1),reverse=True)
    sources=list(focus)
    budget={'Mac':1550,'OpenAI':6500,'Groq':4100}.get(p.get('engine'),18000)-sum(len(d['text']) for d in focus)
    if mode=='충돌 감지':
        ranked.sort(key=lambda item:'uid' not in item[0])
        # Reserve room for an earlier passage even with many matching profiles.
        other=next((i for i,(d,_) in enumerate(ranked) if 'node' in d and d['node']!=p['node'] and scores[id(d)]>0),None)
        if other is not None and other>1:ranked.insert(1,ranked.pop(other))
    for d,v in ranked:
        if mode=='표현 추천' and not selected:break
        if len(sources)>=(30 if mode=='원고 검색' else 10) or budget<80:break
        if focus and d.get('node')==p['node']:continue
        if mode in ('문장 교정','설정 추출') and 'node' in d:continue
        if mode=='문장 교정':continue
        if scores[id(d)]<=0:continue
        size=min(len(d['text']),budget,200 if p.get('engine')=='Mac' and focus else 650)
        hit=dict(d,text=d['text'][:size])
        if mode=='원고 검색' and id(d) in neural:hit['similarity']=neural[id(d)]
        sources.append(hit)
        budget-=size
    return dict(retrieval=engine,sources=[dict(d,id='S'+str(i+1)) for i,d in enumerate(sources)],
                total=len(primary) if focused or selected else 0,step=capacity)
