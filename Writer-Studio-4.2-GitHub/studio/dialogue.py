"""Attribute direct speech to explicit speakers. Ambiguous lines never feed a profile."""
import re
from collections import Counter

QUOTE=re.compile(r'“([^”\n]+)”|「([^」\n]+)」|『([^』\n]+)』|"([^"\n]+)"|‘([^’\n]+)’|(?:^|\n)[ \t]*([^:\n]{1,36})[:：][ \t]*([^\n]+)')
REPORT=r'(?:말했|말한|말하|물었|묻|답했|대답했|외쳤|속삭였|중얼거렸|소리쳤|덧붙였|입을 열었|받아쳤|명령했|고함쳤|said\b|asked\b|replied\b|whispered\b|shouted\b)'
ENDINGS=[
    ('격식체',r'(?:습니다|입니다|습니까|십시오|겠습니다|니다|니까)$'),
    ('해요체',r'(?:세요|해요|어요|아요|죠|요)$'),
    ('하오체',r'(?:시오|하오|구려|소)$'),
    ('해라체',r'(?:느냐|거라|하라|해라|했다|이다|는다|겠다)$'),
    ('해체',r'(?:거야|잖아|어|아|해|야|지|래|니|자|줘|봐)$')]

def aliases(records):
    owners={}
    for x in records:
        if x.get('kind')!='인물':continue
        for s in [x['name'],*re.split('[,，;]',x.get('별칭',''))]:
            key=s.strip().casefold()
            if key:owners[key]=x['name'] if owners.get(key,x['name'])==x['name'] else None
    return {k:v for k,v in owners.items() if v}

def speaker_pattern(names):
    keys='|'.join(map(re.escape,sorted(names,key=len,reverse=True)))
    return re.compile(r'(?<![\w])('+keys+r')(?:은|는|이|가|께서)?\s*(?:[가-힣]+(?:게|히|듯이)\s*)?'+REPORT,re.I)

def utterances(text,names):
    if not names:return
    tag=speaker_pattern(names)
    # Prefix and suffix tags may appear immediately across one line break.
    matches=list(QUOTE.finditer(text))
    for i,m in enumerate(matches):
        quote=next((g for g in m.groups()[:5] if g is not None),m[7])
        speaker=None
        if m[6]:
            speaker=names.get(m[6].strip().casefold())
        else:
            a=max(0,m.start()-72,matches[i-1].end() if i else 0)
            b=min(len(text),m.end()+72,matches[i+1].start() if i+1<len(matches) else len(text))
            before=text[a:m.start()]
            after=text[m.end():b]
            preceding=[names[t[1].casefold()] for t in tag.finditer(before)
                       if re.fullmatch(r'[^.!?\n]{0,10}[.:,!?…]?\s*',before[t.end():]) and
                       not re.match(r'\s*(?:라고|하고|며|고)\s*$',before[:t.start()]) ]
            following=[names[t[1].casefold()] for t in tag.finditer(after)
                       if re.fullmatch(r'\s*(?:라고|하고|라며|고|,)?\s*',after[:t.start()])]
            if preceding:speaker=preceding[-1]
            elif following and (i+1==len(matches) or after.lstrip().startswith(('라고','하고','라며','고')) or '\n' not in after.strip()):
                speaker=following[0]
        if speaker and quote.strip():yield speaker,quote.strip(),m.start(),m.end()

def register(line):
    cleaned=re.sub(r'[.!?…~,。\s]+$','',line)
    return next((k for k,pat in ENDINGS if re.search(pat,cleaned)),'미분류')

def summary(lines):
    counts=Counter(register(v) for _,v in lines)
    words=Counter(w for _,v in lines for w in re.findall(r'[가-힣A-Za-z]{2,}',v))
    common=', '.join(k+' × '+str(n) for k,n in words.most_common(6) if n>1)
    endings=Counter(m[1] for _,v in lines if (m:=re.search(r'([가-힣]{1,3})[.?!…~\s]*$',v)))
    return ('대사 후보 '+str(len(lines))+'개 · 평균 '+str(round(sum(len(v) for _,v in lines)/len(lines),1))+'자 · 질문 '+str(sum('?' in v for _,v in lines))+'개\n'+
            '종결 유형 '+', '.join(k+' '+str(n)+'개' for k,n in counts.most_common())+'\n'+
            '문장 끝 표현 '+', '.join(k+' × '+str(n) for k,n in endings.most_common(6))+
            ('\n반복 어휘 '+common if common else '')+
            ('\n표본 3개 미만 · 말투를 단정하기 어렵습니다.' if len(lines)<3 else '')+
            '\n'+'\n'.join(s+' “'+v+'”' for s,v in lines[:5]))

def speech(sources,question):
    target=question.split(' · ')[0].strip()
    names={target.casefold():target}
    seen=set()
    lines=[]
    for s in sources:
        if 'node' not in s:continue
        if s.get('speaker'):
            entries=[(s['speaker'],s['line'],0,0)]
        else:entries=utterances(s['text'],names)
        for who,value,pos,_ in entries:
            key=(s['node'],s.get('pos',0)+pos)
            if key in seen:continue
            seen.add(key)
            lines.append((s['id'],value))
    return summary(lines) if lines else ''

def voice_plan(db,p):
    from production import tree
    import json
    records=[json.loads(r[0]) for r in db.execute("SELECT json_remove(payload,'$.이미지') FROM records WHERE project=? AND kind='인물'",(p['project'],))]
    names=aliases(records)
    q=p.get('question','').split(' · ')[0].strip()
    if not q:raise ValueError('분석할 인물 이름을 입력하세요.')
    who=names.get(q.casefold()) or next((names[k] for k in sorted(names,key=len,reverse=True) if q.casefold().startswith(k)),q)
    if who==q and q.casefold() not in names:names[q.casefold()]=who
    rows=tree(db,p['project'])
    if p['node'] not in {r['id'] for r in rows}:raise ValueError('작품과 원고를 확인하세요.')
    paths={}
    lines=[]
    counts={}
    for row in rows:
        paths[row['id']]=paths.get(row['parent'],'')+' / '+row['title']
        text=row['body']
        a,b=0,len(text)
        if p.get('selection'):
            if row['id']!=p['node']:continue
            a=p.get('selectionStart',0)
            b=a+len(p['selection'])
            if text[a:b]!=p['selection']:raise ValueError('다시 선택하세요.')
        for speaker,value,start,end in utterances(text,names):
            if end<=a or start>=b:continue
            counts.setdefault(speaker,Counter())[register(value)]+=1
            if speaker!=who:continue
            lines.append(dict(node=row['id'],pos=start,revision=row['revision'],title=paths[row['id']][3:]+' · '+who,
                              speaker=who,line=value,text=text[start:end].strip(),))
    budget=1350 if p['engine']=='Mac' else 5600
    selected=[]
    profile=next((r for r in records if r['name']==who),{})
    if profile.get('말투'):
        selected.append(dict(uid=profile['uid'],title=who+' · 설정 말투',text=profile['말투'][:250]))
    # Evenly sample the book, keeping complete quotes and source IDs.
    cap=min(len(lines),12 if p['engine']=='Mac' else 40)
    for i in range(cap):
        d=lines[round(i*(len(lines)-1)/max(1,cap-1))]
        if len(d['text'])>budget:continue
        selected.append(d)
        budget-=len(d['text'])
    for i,d in enumerate(selected):d['id']='S'+str(i+1)
    metrics=summary([(x['title'],x['line']) for x in lines]) if lines else ''
    if lines and profile.get('말투'):
        metrics+='\n등록한 말투 · '+profile['말투'][:180]
        formal=sum(counts[who][k] for k in ('격식체','해요체'))
        casual=sum(counts[who][k] for k in ('해체','해라체'))
        if re.search('존댓말|높임말|존대',profile['말투']) and casual>=2 and casual>formal:
            metrics+='\n확인 필요 · 존대 설정과 달리 해체·해라체가 더 많습니다. 대화 상대에 따른 차이를 확인하세요.'
        if '반말' in profile['말투'] and formal>=2 and formal>casual:
            metrics+='\n확인 필요 · 반말 설정과 달리 격식체·해요체가 더 많습니다. 대화 상대를 확인하세요.'
    if len(lines)>=3:
        import math
        def cosine(a,b):
            return sum(a[k]*b[k] for k in a)/math.sqrt(sum(v*v for v in a.values())*sum(v*v for v in b.values()))
        known={k:Counter({t:n for t,n in v.items() if t!='미분류'}) for k,v in counts.items()}
        if sum(known[who].values())>=3:
            similar=sorted([(cosine(known[who],v),k) for k,v in known.items() if k!=who and sum(v.values())>=3],reverse=True)
            if similar:metrics+='\n종결 유형 분포 유사도 · '+', '.join(k+' '+format(score,'.0%') for score,k in similar[:3])
    return dict(sources=selected,total=0,step=1,voice=metrics,speaker=who,samples=len(lines))
