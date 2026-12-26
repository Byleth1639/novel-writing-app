"""Project-scoped world records, also validated on archive import."""
import json
import re

KINDS = '능력치 기술 습득 소지품 마법 종족 세력 구성원 화폐 시세 거래 달력 기념일 가계 장소 이동 영토'.split()


def validate_world(data):
    rows = data.get('rows')
    if not isinstance(rows,list) or len(json.dumps(data,ensure_ascii=False).encode())>8000000:
        raise ValueError('세계 설정 형식 또는 크기(8MB)를 확인하세요.')
    if data.get('image') and not re.fullmatch('data:image/jpeg;base64,[a-zA-Z0-9+/]+=*',str(data['image'])):
        raise ValueError('지도 이미지 형식 오류')
    for key in ('ratio','scale','speed'):
        n=data.get(key,1)
        if type(n) not in (float,int) or not 0<n<=1e9:
            raise ValueError('지도 배율 또는 속도 오류')
    ids=set()
    for r in rows:
        if not isinstance(r,dict) or r.get('kind') not in KINDS or not re.fullmatch('[a-zA-Z0-9_-]{1,80}',str(r.get('id',''))) or not isinstance(r['id'],str) or r['id'] in ids:
            raise ValueError('세계 설정 항목 오류')
        ids.add(r['id'])
        if any(not isinstance(x,str) for x in r.values()):
            raise ValueError('세계 설정 필드 오류')
        if r.get('회차') and not r['회차'].isdigit():
            raise ValueError('회차 번호 오류')
        if r['kind'] in ('장소','영토'):
            points=r.get('좌표','').split()
            if not (len(points)==1 if r['kind']=='장소' else 3<=len(points)<=2000):
                raise ValueError('장소는 한 점, 영토는 세 점 이상 지정하세요.')
            for point in points:
                x,y=map(float,point.split(','))
                if not (0<=x<=100 and 0<=y<=100):
                    raise ValueError('지도 범위 밖입니다.')
