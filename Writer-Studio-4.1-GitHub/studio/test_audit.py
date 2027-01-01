import json
import sqlite3
import unittest
import archives
import assistant_api
import production
import retrieval
from server import action
from test_production import seed


class Audit(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:')
        seed(self.db)
        self.addCleanup(self.db.close)

    def search(self,q,**kw):
        p=dict(project=1,node=2,mode='AI 채팅',engine='Mac',question=q)
        p.update(kw)
        return retrieval.retrieve(self.db,p)['sources']

    def test_no_unrelated_context(self):
        self.assertEqual(self.search('불사조의 깃털'),[])

    def test_distinct_repeated_selection(self):
        first='🌙 달이 떴다. '
        self.db.execute('UPDATE nodes SET body=? WHERE id=2',(first*2,))
        args=dict(mode='문장 교정',selection='달이 떴다.',selectionStart=len(first)+2)
        self.assertEqual(self.search('',**args)[0]['pos'],len(first)+2)
        with self.assertRaises(ValueError):self.search('',**dict(args,selectionStart=0))

    def test_alias_latest_in_tree_order(self):
        self.db.execute("UPDATE nodes SET body='흰새가 저녁을 먹었다.' WHERE id=4")
        action(self.db,'new',dict(id=2,title='나중에 쓴 앞 장면',kind='장면',body='아린은 일어났다.'))
        action(self.db,'commit',dict(id=1,revision=1,put=[dict(kind='인물',uid='a',name='아린',별칭='흰새')]))
        self.assertEqual(self.search('아린이 마지막으로 등장한 회차는?')[0]['node'],4)
        self.assertTrue(any(s.get('node')==2 for s in self.search('흰새',mode='원고 검색')))

    def test_summary_never_leaks(self):
        production.put(self.db,dict(node=2,kind='summary',revision=0,value=dict(text='작가가 보관한 반전')))
        self.assertTrue(any(s.get('summary')==2 for s in self.search('1화 요약')))
        plan=assistant_api.build(self.db,dict(project=1,node=2,mode='독자 시점',engine='Mac'))
        self.assertNotIn('반전',plan['task']['input'])
        restored=archives.restore(self.db,archives.pack(self.db,1))
        ch=production.tree(self.db,restored)[1]
        self.assertEqual(production.extra(self.db,ch['id'],'summary')['value']['text'],'작가가 보관한 반전')

    def test_conflict_citation_boundary(self):
        finding=dict.fromkeys(assistant_api.KEYS,'')
        finding.update(quote='장면',source='S2',reason='S10에서 확인')
        raw=json.dumps(dict(answer='',findings=[finding]))
        docs=[dict(id='S2',node=2,text='장면'),dict(id='S1',text='과거')]
        self.assertFalse(assistant_api.validate(raw,docs,'충돌 감지',2)['findings'])

    def test_closed_clues(self):
        action(self.db,'commit',dict(id=1,revision=1,put=[
            dict(kind='복선',name='달',uid='x',상태='배치 완료'),
            dict(kind='복선',name='별',uid='y',상태='회수 완료')]))
        self.assertEqual([s['uid'] for s in self.search('미회수 복선')],['x'])

    def test_local_conflicts(self):
        self.db.execute("UPDATE nodes SET body='아린은 푸른 눈을 감았다. “왕의 비밀을 알아.”' WHERE id=2")
        action(self.db,'commit',dict(id=1,revision=1,put=[
            dict(kind='인물',name='아린',uid='a',외모='붉은 눈'),
            dict(kind='정보',name='왕의 비밀',uid='k',인물='a',인지='모름')]))
        p=dict(project=1,node=2,mode='충돌 감지',engine='검색')
        result=assistant_api.handle(self.db,'ai-checks',p)
        self.assertEqual({x['kind'] for x in result['result']['findings']},{'정보 인지','외모'})

    def test_summary_and_boards_isolated(self):
        other=action(self.db,'new',dict(kind='프로젝트',title='작품2'))
        scene=action(self.db,'new',dict(kind='회차',title='1화',id=other))
        production.put(self.db,dict(node=scene,kind='summary',revision=0,value=dict(text='다른작품고유어')))
        self.assertFalse(self.search('다른작품고유어',mode='원고 검색'))

    def test_closed_docx_roundtrip(self):
        from server import extract,docx
        for text in ['\tA\n B\n\n','한글 및 English  & <>','“나는 간다.”\n\n🌜']:
            self.assertEqual(extract(docx(text)),text)

    def test_batch_replace_atomic(self):
        request=dict(project=1,q='문',replacement='門')
        self.db.execute("UPDATE nodes SET body='문 두 개, 문' WHERE id=4")
        self.db.commit()
        request['preview']=action(self.db,'replace-preview',request)
        self.assertEqual(len(request['preview']),2)
        self.db.execute('UPDATE nodes SET revision=revision+1 WHERE id=4')
        self.db.commit()
        with self.assertRaises(ValueError),self.db:action(self.db,'replace-apply',request)
        self.assertIn('문',action(self.db,'read',dict(id=2))['body'])
        request['preview']=action(self.db,'replace-preview',request)
        with self.db:action(self.db,'replace-apply',request)
        self.assertIn('門',action(self.db,'read',dict(id=2))['body'])
        self.assertEqual(action(self.db,'read',dict(id=4))['body'],'門 두 개, 門')
        self.assertEqual(len(action(self.db,'versions',dict(id=4))),1)
