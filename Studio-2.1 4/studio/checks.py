"""Conservative, evidence-bound checks alongside generated suggestions."""
import re
from difflib import SequenceMatcher

SPELL={'됬':'됐','할수있':'할 수 있','할수없':'할 수 없','할 수있':'할 수 있',
       '왠일':'웬일','금새 ':'금세 ','몇일':'며칠','어의없':'어이없','안되요':'안 돼요',
       '되요':'돼요','뵈요':'봬요','오랫만':'오랜만','어떻해':'어떡해','할께':'할게'}

def proof(report,plan,p):
    fixes=[]
    for s in plan['sources']:
        if s.get('node')!=p['node']:continue
        for line in s['text'].splitlines():
            for match in re.finditer(r'[^.!?。]+[.!?。]*',line):
                text=match.group().strip()
                changed=text
                for a,b in SPELL.items():changed=changed.replace(a,b)
                changed=re.sub(r'(?<=\S) {2,}(?=\S)',' ',changed)
                if changed!=text:
                    fixes.append(dict(source=s['id'],quote=text,replacement=changed,name='표기 점검',kind='교정',reason='로컬 맞춤법·공백 규칙에 따른 후보입니다.'))
    for f in report['findings']:
        a,b=f['quote'],f['replacement']
        if any(a in x['quote'] or x['quote'] in a for x in fixes):continue
        if p['question'].startswith('맞춤법'):
            if re.findall(r'[^\w\s]',a)!=re.findall(r'[^\w\s]',b) or SequenceMatcher(None,a,b).ratio()<.78:
                report['omitted']+=1
                continue
        fixes.append(f)
    report['findings']=fixes

from dialogue import speech
from continuity import checks

def contradictions(report,plan,p):
    report['findings'].extend(f for f in checks(plan,p['node']) if f['kind'] in ('생존','부상'))

def continuity(plan,node):
    return [f for f in checks(plan,node) if f['kind'] not in ('생존','부상')]
