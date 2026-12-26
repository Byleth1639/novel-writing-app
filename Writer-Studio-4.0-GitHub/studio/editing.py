"""Preview and apply the same literal replacement against a consistent snapshot."""
import re
from production import tree

def replace_project(db,p,apply=False):
    if not p.get('q') or not isinstance(p.get('replacement'),str):
        raise ValueError('검색어를 확인하세요.')
    pattern=re.compile(re.escape(p['q']),re.I)
    pending=[]
    preview=[]
    for row in tree(db,p['project']):
        match=pattern.search(row['body'])
        if not match:continue
        updated,count=pattern.subn(lambda _:p['replacement'],row['body'])
        if updated==row['body']:continue
        pending.append((row,updated))
        preview.append(dict(id=row['id'],revision=row['revision'],title=row['title'],count=count,
                            excerpt=row['body'][max(0,match.start()-25):match.end()+25]))
    if apply:
        if not preview or preview!=p.get('preview'):
            raise ValueError('원고가 바뀌었습니다. 바꿀 목록을 다시 확인하세요.')
        for row,updated in pending:
            db.execute('INSERT INTO versions(node,title,body) VALUES(?,?,?)',(row['id'],row['title'],row['body']))
            db.execute('UPDATE nodes SET body=?,revision=revision+1 WHERE id=?',(updated,row['id']))
    return preview
