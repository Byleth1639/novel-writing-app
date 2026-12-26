"""Conservative, source-grounded character checks."""
import re
from dialogue import utterances

PALETTE={
 '검은|검정|흑색|새까만':'검정','붉은|붉은색|빨간|빨강|적색|빨갛|붉었':'빨강',
 '푸른|파란|푸른색|파랑|파랗|푸르렀|청색':'파랑','초록|녹색|초록색':'녹색',
 '금빛|금색|황금빛':'금색','은빛|은색':'은색','보라|자주색':'보라','갈색':'갈색',
 '하얀|흰|백색':'흰색'}
COLOR='(?:'+'|'.join(PALETTE)+')'
NEGATION=r'아니|않았|않는|착각|가발|렌즈|염색|변장|환영|꿈속|회상|예전|과거|죽기 전|되살아|부활|분장|빛에 비친'

def color(text,feature):
    hit=re.search('('+COLOR+r')(?:빛|색)?\s*'+feature,text)
    if not hit:hit=re.search(feature+r'(?:은|는|이|가|:)?\s*('+COLOR+')',text)
    if hit:return next(v for k,v in PALETTE.items() if re.fullmatch(k,hit[1]))
    return None

def fields(sheet):
    data={}
    for item in sheet['text'].split(' | '):
        k,_,v=item.partition(' ')
        data[k]=v
    if sheet['title'].startswith('인물 · '):data.setdefault('이름',sheet['title'].split(' · ',1)[1])
    return data

def checks(plan,node):
    sheets=[s for s in plan['sources'] if 'uid' in s]
    names={}
    for sheet in sheets:
        data=fields(sheet)
        role=sheet['title'].split(' · ')[0]
        who=data.get('이름' if role=='인물' else '인물')
        if who:
            names[who.casefold()]=who
            if role=='인물':
                for alias in re.split('[,，;]',data.get('별칭','')):
                    if alias.strip():names[alias.strip().casefold()]=who
    if not names:return []
    out=[]
    seen=set()
    label=re.compile(r'(?<!\w)('+'|'.join(map(re.escape,sorted(names,key=len,reverse=True)))+r')(?=은|는|이|가|의|께|을|를|와|과|에게|\W|$)',re.I)
    for src in plan['sources']:
        if src.get('node')!=node:continue
        spoken=list(utterances(src['text'],names))
        for sheet in sheets:
            data=fields(sheet)
            role=sheet['title'].split(' · ')[0]
            who=data.get('이름' if role=='인물' else '인물')
            if not who or role not in ('인물','정보','상태'):continue
            def flag(line,kind,reason,advice,level='낮음'):
                key=(who,line,kind)
                if key in seen:return
                seen.add(key)
                out.append(dict(source=src['id'],quote=line,name=who,kind=kind,
                    reason=sheet['id']+' · 확실성 '+level+' · '+reason,replacement=advice))
            if role=='정보':
                if data.get('인지')!='모름':continue
                fact=data.get('이름','')
                if len(fact)<2:continue
                for speaker,line,_,_ in spoken:
                    if speaker==who and fact in line and not re.search('몰라|모르|[?？]',line):
                        flag(line,'정보 인지','모른다고 기록된 사실을 직접 언급했습니다.','정보를 얻은 회차를 확인하세요.','중간')
                if not spoken:
                    for line in src['text'].splitlines():
                        subjects=list(label.finditer(line))
                        if len(subjects)!=1 or names[subjects[0][1].casefold()]!=who:continue
                        if any(fact in q and not re.search('몰라|모르|[?？]',q) for q in re.findall(r'[“「『"]([^”」』"]+)[”」』"]',line)):
                            flag(line,'정보 인지','발화자 미확인 · 모르는 사실이 근처 대사에 있습니다.','발화자와 정보 획득 시점을 확인하세요.')
                continue
            for line in re.split(r'(?<=[.!?])\s+|\n',src['text']):
                if re.search(NEGATION,line):continue
                refs=list(label.finditer(line))
                for idx,m in enumerate(refs):
                    if names[m[1].casefold()]!=who:continue
                    clause=line[m.end():refs[idx+1].start() if idx+1<len(refs) else len(line)]
                    if re.match('을|를|에게|의 말',clause):continue
                    if data.get('생존')=='사망' and re.search('살아 있|웃었다|말했다|걸었다|달렸다|대답했다',clause):
                        flag(line,'생존','사망 기록과 현재 행동이 다릅니다.','시점과 생존 상태를 확인하세요.')
                    if re.search('부상|골절|중상',data.get('신체상태','')) and not re.search('회복|치료|완치|나았다',line) and re.search('멀쩡|건강|정상',clause):
                        flag(line,'부상','부상 기록과 현재 묘사가 다릅니다.','회복 과정이나 시점을 확인하세요.')
                    if role=='인물':
                        for feature,title in [('눈(?:동자|빛|색)?','눈'),('머리(?:카락|칼|색)?','머리')]:
                            a=color(data.get('외모',''),feature)
                            b=color(clause[:55],feature)
                            if a and b and a!=b and not re.search(r'[가-힣]+의\s*'+COLOR,clause):
                                flag(line,'외모',title+' 색 설정 '+a+' · 원고 '+b,'묘사 대상과 의도된 외모 변화를 확인하세요.','중간')
    return out
