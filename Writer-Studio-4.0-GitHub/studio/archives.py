import json
import io
import re
import zipfile
from datetime import datetime
from pathlib import Path
from production import tree,put
from notebook import notebook

FOLDER=Path(__file__).parent/'data/backups'
LIMIT=256*1024*1024
REFS={'회차','최초등장','획득회차','시작','종료','배치','회수예정','실제회수','관련원고','등장회차'}

def pack(db,project):
    rows=tree(db,project)
    if not rows:raise ValueError('작품이 없습니다.')
    data=dict(format='WriterStudio-1',nodes=rows,versions=[],extras=[])
    for n in rows:
        for key in ('versions','extras'):
            data[key].extend(dict(r) for r in db.execute('SELECT * FROM '+key+' WHERE node=?',(n['id'],)))
    data['records']=[json.loads(r[0]) for r in db.execute('SELECT payload FROM records WHERE project=? ORDER BY rowid',(project,))]
    for table in ('activity','ai_usage'):
        data[table]=[dict(r) for r in db.execute('SELECT * FROM '+table+' WHERE project=?',(project,))]
    raw=json.dumps(data,ensure_ascii=False).encode()
    if len(raw)>LIMIT-100000:raise ValueError('작품 백업 한도 255MB를 초과했습니다.')
    out=io.BytesIO()
    with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:z.writestr('project.json',raw)
    return out.getvalue()

def unpack(raw):
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        if z.namelist()!=['project.json'] or z.getinfo('project.json').file_size>LIMIT:
            raise ValueError('지원하지 않는 백업입니다.')
        data=json.loads(z.read('project.json'))
    if data['format']!='WriterStudio-1' or not data['nodes']:raise ValueError('백업 형식을 확인하세요.')
    return data

def restore(db,raw):
    data=unpack(raw)
    ids={}
    for n in data['nodes']:
        if type(n['id'])!=int or n['id'] in ids or not n['title'].strip() or not isinstance(n['body'],str):
            raise ValueError('손상된 원고')
        if not ids:
            if n['kind']!='프로젝트' or n['parent'] is not None:raise ValueError('작품 루트 오류')
            n['title']+=' (복구 '+datetime.now().strftime('%m%d-%H%M%S')+')'
        elif n['kind'] not in ['폴더','권','회차','장면'] or n['parent'] not in ids:
            raise ValueError('상위 원고 오류')
        ids[n['id']]=db.execute('INSERT INTO nodes(parent,kind,title,body) VALUES(?,?,?,?)',
            (ids.get(n['parent']),n['kind'],n['title'],n['body'])).lastrowid
    root=next(iter(ids.values()))
    for v in data['versions']:
        db.execute('INSERT INTO versions(node,title,body,saved) VALUES(?,?,?,?)',
                   (ids[v['node']],v['title'],v['body'],v['saved']))
    def remap(value):
        if isinstance(value,list):return [remap(x) for x in value]
        if not value:return ''
        return str(ids.get(int(value),''))
    for item in data['records']:
        for field in REFS.intersection(item):item[field]=remap(item[field])
        if item.get('이미지') and not re.match(r'^data:image/(png|jpeg|webp);base64,',item['이미지']):
            raise ValueError('지원하지 않는 이미지')
    notebook(db,'commit',dict(id=root,revision=0,put=data['records']))
    for e in data['extras']:
        value=json.loads(e['value'])
        if e['kind']=='fantasy':
            for row in value['rows']:
                if '회차' in row:row['회차']=remap(row['회차'])
        put(db,dict(node=ids[e['node']],kind=e['kind'],revision=0,value=value))
    for a in data['activity']:
        db.execute('INSERT INTO activity VALUES(?,?,?,?)',(root,a['day'],a['chars'],a['seconds']))
    for a in data['ai_usage']:
        db.execute('INSERT INTO ai_usage VALUES(?,?,?,?,?)',(root,a['model'],a['input'],a['output'],a['cost'],a['created']))
    return root

def file(name):
    if not re.fullmatch(r'\d+-\d{8}-\d{12}\.wstudio',name):raise ValueError('잘못된 백업 이름')
    return FOLDER/name

def handle(db,op,raw):
    if op=='upload':return restore(db,raw)
    p=json.loads(raw)
    if op=='save':
        FOLDER.mkdir(mode=0o700,exist_ok=True)
        name=str(int(p['project']))+'-'+datetime.now().strftime('%Y%m%d-%H%M%S%f')+'.wstudio'
        blob=pack(db,p['project'])
        unpack(blob)
        with file(name).open('xb') as stream:stream.write(blob)
        return name
    if op=='list':
        result=[]
        for path in sorted(FOLDER.glob('*.wstudio'),reverse=True):
            try:
                data=unpack(file(path.name).read_bytes())
                result.append(dict(name=path.name,title=data['nodes'][0]['title'],count=len(data['nodes']),
                    date=datetime.fromtimestamp(path.stat().st_mtime).strftime('%Y-%m-%d %H:%M:%S')))
            except (ValueError,KeyError,OSError,zipfile.BadZipFile,IndexError):continue
        return result
    if op=='download':return file(p['name']).read_bytes()
    if op=='restore':return restore(db,file(p['name']).read_bytes())
    raise ValueError('잘못된 백업 작업')
