import base64
import semantics
import json
import re
import datetime as dt
from pathlib import Path
from collections import Counter
from difflib import SequenceMatcher

DDL=(Path(__file__).parent/'migrations/004.sql').read_text()
STATES=['집필 중','작성 완료','교정 완료','연재 예정','연재 완료']

def tree(db,project):
    return [dict(r) for r in db.execute("""WITH RECURSIVE book(id,path) AS (
        SELECT id,'' FROM nodes WHERE id=? AND parent IS NULL
        UNION ALL SELECT n.id,path||printf('/%020d',n.id) FROM nodes n JOIN book ON n.parent=book.id)
        SELECT n.* FROM nodes n JOIN book ON n.id=book.id ORDER BY path""",(project,))]

def chapters(rows):
    owner={}
    groups={}
    for n in rows:
        if n['kind']=='회차':
            groups[n['id']]=[n]
            owner[n['id']]=n['id']
        else:
            owner[n['id']]=owner.get(n['parent'])
            if n['kind']=='장면' and owner[n['id']]:
                groups[owner[n['id']]].append(n)
    return groups,owner

def chapter_text(group):
    return '\n\n'.join(n['body'] for n in group if n['body'])

def reader(db,p):
    from retrieval import passages
    groups,owner=chapters(tree(db,p['project']))
    cut=owner.get(p['node'])
    if not cut:raise ValueError('분석할 회차 또는 그 아래 장면을 먼저 열어 주세요.')
    previous=[]
    target=[]
    for key,group in groups.items():
        if key==cut:
            for n in group:
                for pos,text in passages(n['body']):
                    if text.strip():
                        target.append(dict(node=n['id'],title='이번 회차 · '+group[0]['title'],text=text,pos=pos))
            break
        if chapter_text(group).strip():previous.append(group)
    if not target:raise ValueError('이 회차에 원고가 없습니다.')
    step=2 if p['engine']=='Mac' else 7
    start=max(0,int(p.get('start',0)))
    docs=target[start:start+step]
    if not docs:raise ValueError('회차 범위를 다시 확인하세요.')
    budget=320 if step==2 else 1600
    history=target[:start]
    if history:
        docs.append(dict(history[-1],title='앞 구간',text=history[-1]['text'][-budget:]))
    else:
        for group in reversed(previous):
            if budget<=0:break
            last=next(n for n in reversed(group) if n['body'].strip())
            snippet=last['body'][-min(400,budget):]
            docs.append(dict(node=last['id'],title='이전 회차 · '+group[0]['title'],text=snippet))
            budget-=len(snippet)
    if start+step>=len(target):docs[len(target)-start-1]['title']+=' · 회차 끝'
    lines=[s for s in chapter_text(groups[cut]).splitlines() if s.strip()]
    dialogue=sum(1 for s in lines if s.lstrip().startswith(('“','「','『','"','‘')))
    facts=f'회차 전체 · 본문 {len(lines)}문단 · 대사 기호로 시작 {dialogue}문단 · 200자 초과 {sum(len(s)>200 for s in lines)}문단'
    return dict(sources=[dict(d,id='S'+str(i+1)) for i,d in enumerate(docs)],total=len(target),step=step,facts=facts)

def track(db,row,p):
    if not p.get('writing'):return
    project=row
    while project['parent']:
        project=db.execute('SELECT id,parent FROM nodes WHERE id=?',(project['parent'],)).fetchone()
    chars=max(0,len(p['body'])-len(row['body']))
    seconds=max(0,min(60,float(p.get('seconds',0))))
    db.execute("""INSERT INTO activity VALUES(?,?,?,?) ON CONFLICT(project,day)
                  DO UPDATE SET chars=chars+excluded.chars,seconds=seconds+excluded.seconds""",
               (project['id'],dt.date.today().isoformat(),chars,seconds))

def extra(db,node,kind):
    row=db.execute('SELECT revision,value FROM extras WHERE node=? AND kind=?',(node,kind)).fetchone()
    return dict(revision=row[0],value=json.loads(row[1])) if row else dict(revision=0,value={})

def validate(kind,v):
    if not isinstance(v,dict):raise ValueError('잘못된 설정 형식')
    if kind=='layout':
        if not isinstance(v.get('genre'),str) or not isinstance(v.get('off'),list) or not all(isinstance(k,str) for k in v['off']) or len(json.dumps(v))>12000:
            raise ValueError('메뉴 설정을 확인하세요.')
    elif kind=='cover':
        if not v:return  # Use the automatically assigned cover.
        if (set(v)!={'scene','edition','image'} or type(v['scene']) is not int
                or not 0<=v['scene']<24
                or v['edition'] not in ('dusk','linen','arch','poster','portrait','dawn','stamp')
                or not isinstance(v['image'],str)):
            raise ValueError('표지 설정을 확인하세요.')
        image=v['image']
        if image:
            prefix='data:image/jpeg;base64,'
            if len(image)>330000 or not image.startswith(prefix):
                raise ValueError('표지 이미지를 확인하세요.')
            raw=base64.b64decode(image[len(prefix):],validate=True)
            if not raw.startswith(b'\xff\xd8\xff') or not raw.endswith(b'\xff\xd9'):
                raise ValueError('표지 이미지를 확인하세요.')
    elif kind=='fantasy':
        from fantasy import validate_world
        validate_world(v)
    elif re.fullmatch(r'chat-[a-f0-9]{32}',kind):
        turns=v.get('turns')
        if not isinstance(turns,list) or not turns or not isinstance(v.get('updated'),str):
            raise ValueError('대화 형식을 확인하세요.')
        for turn in turns:
            if not isinstance(turn,dict) or not all(isinstance(turn.get(k),str) for k in ('question','answer','engine')):
                raise ValueError('메시지 형식을 확인하세요.')
            if not isinstance(turn.get('sources'),list) or any(not isinstance(x,dict) or not all(isinstance(x.get(k),str) for k in ('id','title','text')) for x in turn['sources']):
                raise ValueError('대화 출처를 확인하세요.')
    elif kind=='summary':
        if not isinstance(v.get('text'),str) or len(v['text'])>12000:raise ValueError('요약은 12,000자 이내로 입력하세요.')
    elif kind=='goal':
        if not 1<=int(v['chars'])<=10000000:raise ValueError('목표는 1~1000만 자입니다.')
    elif kind=='release':
        if v['state'] not in STATES or not v['title'].strip():raise ValueError('제목과 상태를 확인하세요.')
        if v['date']:dt.datetime.fromisoformat(v['date'])
        elif v['state']=='연재 예정':raise ValueError('연재 일시를 선택하세요.')
    elif kind=='board':
        if not isinstance(v['steps'],list) or not v['steps']:raise ValueError('단계가 필요합니다.')
        for step in v['steps']:
            if not isinstance(step['name'],str) or not isinstance(step['objects'],list):raise ValueError('잘못된 단계')
            for obj in step['objects']:
                if obj['type'] not in ['인물','장애물','건물','지형','사건','이동','공격'] or not isinstance(obj['name'],str):
                    raise ValueError('잘못된 객체')
                if any(not 0<=obj[k]<=100 for k in ['x','y','endX','endY']):raise ValueError('잘못된 위치')
    else:raise ValueError('지원하지 않는 유형')

def put(db,p):
    node,kind,v=p['node'],p['kind'],p['value']
    if kind=='cover' and not db.execute('SELECT 1 FROM nodes WHERE id=? AND parent IS NULL',(node,)).fetchone():
        raise ValueError('작품을 확인하세요.')
    validate(kind,v)
    if p['revision']!=extra(db,node,kind)['revision']:raise ValueError('다른 창에서 변경했습니다. 다시 열어 주세요.')
    db.execute('INSERT OR REPLACE INTO extras VALUES(?,?,?,?)',(node,kind,p['revision']+1,json.dumps(v,ensure_ascii=False)))
    return extra(db,node,kind)

def dashboard(db,project):
    rows=tree(db,project)
    groups,_=chapters(rows)
    episodes=[]
    for i,group in groups.items():
        state=extra(db,i,'release')
        episodes.append(dict(id=i,title=group[0]['title'],count=len(chapter_text(group)),**state))
    text='\n'.join(n['body'] for n in rows if n['body'])
    people=[json.loads(r[0])['name'] for r in db.execute("SELECT payload FROM records WHERE project=? AND kind='인물'",(project,))]
    freq=Counter(re.findall(r'[가-힣A-Za-z]{2,}',text))
    return dict(structure=semantics.structure(text),episodes=episodes,goal=extra(db,project,'goal'),
                activity=[dict(r) for r in db.execute('SELECT * FROM activity WHERE project=? ORDER BY day',(project,))],
                total=sum(len(n['body']) for n in rows),people=sorted([(name,text.count(name)) for name in people],key=lambda x:-x[1]),
                repeats=[(w,n) for w,n in freq.most_common(20) if n>1])

def compare(db,p):
    def version(key):
        if not key:r=db.execute('SELECT title,body FROM nodes WHERE id=?',(p['node'],)).fetchone()
        else:r=db.execute('SELECT title,body FROM versions WHERE id=? AND node=?',(key,p['node'])).fetchone()
        if not r:raise ValueError('버전을 찾을 수 없습니다.')
        return r[0]+'\n\n'+r[1]
    a,b=version(p['left']),version(p.get('right'))
    def pieces(s):
        return re.findall(r'\s+|[^\s]+',s) if len(s)<80000 else s.splitlines(True)
    x,y=pieces(a),pieces(b)
    return [[op,''.join(x[i:j]),''.join(y[k:l])] for op,i,j,k,l in SequenceMatcher(None,x,y).get_opcodes()]

def handle(db,op,p):
    if op=='world-index':
        return extra(db,p['project'],'fantasy')['value'].get('rows',[])
    if op=='chats':
        return [dict(r) for r in db.execute('''SELECT kind,revision,
            substr(json_extract(value,'$.turns[0].question'),1,55) AS title,
            json_extract(value,'$.updated') AS updated,json_array_length(value,'$.turns') AS count
            FROM extras WHERE node=? AND kind GLOB 'chat-*' ORDER BY updated DESC''',(p['project'],))]
    if op=='chat-delete':
        if not re.fullmatch(r'chat-[a-f0-9]{32}',p['kind']):
            raise ValueError('대화를 확인하세요.')
        if db.execute('DELETE FROM extras WHERE node=? AND kind=? AND revision=?',
                      (p['project'],p['kind'],p['revision'])).rowcount!=1:
            raise ValueError('대화가 변경되었습니다. 다시 열어 주세요.')
        return True
    if op=='shelf':
        books=[dict(row) for row in db.execute('''WITH RECURSIVE library(id,root) AS (
            SELECT id,id FROM nodes WHERE parent IS NULL
            UNION ALL SELECT n.id,l.root FROM nodes n JOIN library l ON n.parent=l.id)
            SELECT root AS id, p.title AS title, sum(length(n.body)) AS chars,
                   sum(n.kind='회차') AS episodes, sum(n.kind='장면') AS scenes
            FROM library l JOIN nodes n ON n.id=l.id JOIN nodes p ON p.id=l.root
            GROUP BY l.root ORDER BY l.root DESC''')]
        if p.get('genres'):
            for book in books:
                book['genre']=extra(db,book['id'],'layout')['value'].get('genre','')
        if p.get('covers'):
            for book in books:
                book['cover']=extra(db,book['id'],'cover')
        return books
    if op=='overview':return dashboard(db,p['project'])
    if op=='put':
        if p['kind']=='summary':
            row=db.execute("SELECT kind FROM nodes WHERE id=?",(p['node'],)).fetchone()
            if not row or row[0]!='회차':raise ValueError('회차를 먼저 선택하세요.')
        return put(db,p)
    if op=='get':return extra(db,p['node'],p['kind'])
    if op=='compare':return compare(db,p)
    if op=='episode':
        groups,_=chapters(tree(db,p['project']))
        return chapter_text(groups[p['node']])
    raise ValueError('알 수 없는 작업')
