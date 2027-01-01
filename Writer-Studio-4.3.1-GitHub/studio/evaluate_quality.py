"""Small reproducible regression set, not a general accuracy estimate."""
import sqlite3
import retrieval
import checks
from server import SCHEMA,action

PAIRS=[
 ('굶주림을 달래는 장면','소년은 사흘 만에 빵을 한 덩이 얻어 허겁지겁 먹었다.'),
 ('폭우를 피하는 모습','장대비가 쏟아지자 그녀는 처마 밑으로 뛰어들었다.'),
 ('유족의 슬픔','어머니의 묘비 앞에서 아들은 소리 없이 눈물을 흘렸다.'),
 ('돈이 없어 거래를 못한 순간','빈 지갑을 확인한 손님은 물건을 내려놓고 상점을 나섰다.'),
 ('화해를 청하는 대목','오랜 원수에게 먼저 손을 내밀며 용서를 구했다.'),
 ('잃어버린 기억을 되찾음','잊고 있던 유년 시절의 풍경이 머릿속에 선명하게 떠올랐다.'),
 ('탈옥','죄수는 감방의 창살을 잘라내고 밤을 틈타 달아났다.'),
 ('a wedding ceremony','두 사람은 하객들 앞에서 반지를 교환하며 평생을 함께하기로 맹세했다.')]
SPEECH='아린이 말했다. “먼저 가십시오.”\n도윤이 답했다. “싫어!”\n아린: 기다리겠습니다.\n도윤: 내일 봐.'
CONFLICT=[
 ('아린은 푸른 눈을 감았다.',True),
 ('아린은 도윤의 푸른 눈을 바라봤다.',False),
 ('아린의 눈동자는 푸른색이었다.',True),
 ('아린은 붉은 눈을 가늘게 떴다.',False),
 ('아린은 푸른 눈이 아니었다.',False),
 ('아린의 푸른 눈이 반짝였다.',True)]

def fixture():
    db=sqlite3.connect(':memory:')
    db.row_factory=sqlite3.Row
    db.executescript(SCHEMA)
    action(db,'new',dict(kind='프로젝트',title='예시'))
    for i,(_,text) in enumerate(PAIRS):
        action(db,'new',dict(kind='회차',id=1,title=str(i+1)+'화',body=text))
    db.commit()
    return db

def benchmark():
    db=fixture()
    for method in ('keyword','hybrid','semantic'):
        hits=[]
        for i,(q,_) in enumerate(PAIRS):
            plan=retrieval.retrieve(db,dict(project=1,node=2,question=q,mode='원고 검색',engine='검색',searchMode=method))
            hits.append(bool(plan['sources']) and plan['sources'][0]['node']==i+2)
        print(method,sum(hits),hits)
    db.close()
    print(checks.speech([dict(id='S1',node=2,pos=0,text=SPEECH)],'아린'))
    results=[]
    for text,expected in CONFLICT:
        plan=dict(sources=[dict(id='S1',node=2,text=text),dict(id='S2',uid='a',title='인물 · 아린',text='이름 아린 | 외모 붉은 눈')])
        results.append(bool(checks.continuity(plan,2))==expected)
    print('continuity',sum(results),results)

if __name__=='__main__':benchmark()
