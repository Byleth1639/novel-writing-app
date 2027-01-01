import datetime
import io
import json
import sqlite3
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch
import archives
import assistant_api
import production
from server import action,SCHEMA

def seed(db):
    db.row_factory=sqlite3.Row
    db.executescript(SCHEMA)
    for parent,kind,title,body in [
        (None,'프로젝트','실험 작품','작가 전용 비밀'),
        (1,'회차','1화','아린은 문을 열었다.'),
        (2,'장면','장면 A','“다녀올게.”'),
        (1,'회차','2화','미래의 비밀'),
        (1,'폴더','메모','작가 메모')]:
        action(db,'new',dict(id=parent,kind=kind,title=title,body=body))
    action(db,'commit',dict(id=1,revision=0,put=[dict(kind='인물',name='아린',uid='a',관련원고=['2','3'],최초등장='2',설명='인물 비밀')]))
    db.commit()

class Phase4(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:')
        self.addCleanup(self.db.close)
        seed(self.db)

    def test_project_cover(self):
        cover=dict(scene=23,edition='arch',image='')
        req=dict(kind='cover',node=1,revision=0,value=cover)
        production.put(self.db,req)
        with self.assertRaises(ValueError):production.put(self.db,req)
        copy=archives.restore(self.db,archives.pack(self.db,1))
        self.assertEqual(production.extra(self.db,copy,'cover')['value'],cover)
        production.put(self.db,dict(req,revision=1,value={}))
        shelf=production.handle(self.db,'shelf',dict(covers=True))
        values={b['id']:b['cover']['value'] for b in shelf}
        self.assertEqual(values,{1:{},copy:cover})
        with self.assertRaises(ValueError):production.put(self.db,dict(req,node=2))
        for edit in [dict(scene=24),dict(scene=-1),dict(edition='unknown'),
                     dict(image='data:image/svg+xml;base64,AAAA'),
                     dict(image='data:image/jpeg;base64,AAAA')]:
            with self.assertRaises(ValueError):
                production.put(self.db,dict(req,revision=2,value=dict(cover,**edit)))

    def test_reader(self):
        for engine in ['Mac','OpenAI']:
            p=dict(mode='독자 시점',engine=engine,question='미래의 비밀',history='비밀',selection='비밀',project=1,node=3)
            plan=assistant_api.build(self.db,p)
            text=plan['task']['input']
            self.assertNotIn('비밀',text)
            self.assertNotIn('메모',text)
            self.assertIn('문을 열었다',text)
            self.assertIn('다녀올게',text)
            self.assertIn('회차 끝',text)
            with self.assertRaises(ValueError):production.reader(self.db,dict(p,node=5))

    def test_version_and_activity(self):
        action(self.db,'save',dict(id=2,title='새 제목',body='아린은 문을 열었다. 새벽이다.',revision=0,writing=True,seconds=5,backup=True))
        changes=production.compare(self.db,dict(node=2,left=1))
        self.assertIn('새벽이다.', ''.join(x[2] for x in changes if x[0]!='equal'))
        self.assertEqual(production.dashboard(self.db,1)['activity'][0]['chars'],6)
        self.assertEqual(production.dashboard(self.db,1)['people'][0][1],1)
        with self.assertRaises(ValueError):production.compare(self.db,dict(node=3,left=1))

    def test_release_and_lock(self):
        args=dict(node=2,kind='release',revision=0,value=dict(state='연재 예정',date='2027-01-01T12:00',title='첫 화'))
        production.put(self.db,args)
        self.assertEqual(production.dashboard(self.db,1)['episodes'][0]['value']['title'],'첫 화')
        self.assertIn('다녀올게',production.handle(self.db,'episode',dict(project=1,node=2)))
        with self.assertRaises(ValueError):production.put(self.db,args)

    def test_archive(self):
        action(self.db,'snapshot',dict(id=2,revision=0))
        board=dict(steps=[dict(name='시작',objects=[dict(type='공격',name='A',x=10,y=20,endX=80,endY=70)])])
        production.put(self.db,dict(node=3,kind='board',value=board,revision=0))
        with tempfile.TemporaryDirectory() as path,patch.object(archives,'FOLDER',Path(path)):
            name=archives.handle(self.db,'save',b'{"project":1}')
            raw=archives.handle(self.db,'download',json.dumps(dict(name=name)).encode())
            self.assertEqual(archives.handle(self.db,'list',b'{}')[0]['count'],5)
            root=archives.restore(self.db,raw)
            self.assertNotEqual(root,1)
            rows=production.tree(self.db,root)
            self.assertEqual(len(rows),5)
            self.assertEqual(production.extra(self.db,rows[2]['id'],'board')['value'],board)
            self.assertEqual(action(self.db,'entries',dict(id=root))['items'][0]['최초등장'],str(rows[1]['id']))
            self.assertEqual(len(action(self.db,'versions',dict(id=rows[1]['id']))),1)
            self.assertEqual(self.db.execute('PRAGMA foreign_key_check').fetchall(),[])

    def test_rollback(self):
        data=archives.unpack(archives.pack(self.db,1))
        data['versions'].append(dict(node=99999,title='',body='',saved=''))
        f=io.BytesIO()
        with zipfile.ZipFile(f,'w') as z:z.writestr('project.json',json.dumps(data))
        with self.assertRaises(KeyError),self.db:archives.restore(self.db,f.getvalue())
        self.assertEqual(len(action(self.db,'tree',{})),5)
