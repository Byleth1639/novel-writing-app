"""Local sparse concept embeddings, derived from the author's own glossary."""
import re
from collections import defaultdict,Counter

def glossary(records):
    concepts=defaultdict(set)
    for x in records:
        if x['kind'] not in ('인물','세계관'):continue
        for alias in [x['name'],*re.split('[,，;]',x.get('별칭',''))]:
            if alias.strip():concepts[x['uid']].add(alias.strip().casefold())
    return concepts

def encode(text,concepts):
    folded=text.casefold()
    return {'@'+uid:4.0 for uid,names in concepts.items() if any(s in folded for s in names)}

def related(query,docs):
    # Vector dimensions are registered entities. Co-mentions add one-hop context.
    keys={k for k in query if k.startswith('@')}
    neighbors=Counter()
    if keys:
        for _,vec in docs:
            if not keys.isdisjoint(vec):
                neighbors.update(k for k in vec if k.startswith('@') and k not in keys)
    for k,n in neighbors.most_common(6):
        query[k]=min(n*.25,.8)
    return query

def structure(text):
    endings=Counter()
    starts=Counter()
    for s in re.split(r'[.!?。\n]+',text):
        words=re.findall(r'[가-힣a-zA-Z]+',s)
        if len(words)<2:continue
        starts['시작 ‘'+words[0]+'’']+=1
        endings['끝 ‘…'+words[-1][-3:]+'’']+=1
    return [(k,n) for c in (starts,endings) for k,n in c.most_common(6) if n>=2]
