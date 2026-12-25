import unittest,sqlite3,json
from unittest.mock import patch
from server import SCHEMA, action
import assistant_api as ai
import book_review as book

class Review(unittest.TestCase):
    def setUp(self):
        db=self.db=sqlite3.connect(':memory:')
        db.row_factory=sqlite3.Row
        db.executescript(SCHEMA)
        action(db,'new',dict(kind='프로젝트',title='시험'))
        action(db,'new',dict(id=1,kind='회차',title='처음',body='아린은 푸른 눈을 감았다. 수상한 문이 열렸다. 아린이 말했다. “할수있어.”'))
        action(db,'new',dict(id=2,kind='장면',title='다음',body='비밀을 밝혔다.'))
        action(db,'new',dict(id=1,kind='회차',title='미래',body='미래의 결말'))
        action(db,'commit',dict(id=1,revision=0,put=[dict(uid='a',name='아린',kind='인물',외모='붉은 눈')]))
        db.commit()
    def plan(self,m):
        p=dict(project=1,mode=m,question='질문',index=0,engine='검색')
        plan=ai.handle(self.db,'ai-book-plan',p)
        self.assertEqual(plan['count'],3)
        return dict(p,stamp=plan['stamp'])
    def step(self,p):
        return ai.handle(self.db,'ai-book-step',p)
    def test_local(self):
        for m in book.LOCAL:
            p=self.plan(m)
            r=self.step(p)['result']
            if m in ('충돌 감지','문장 교정','복선 분석'):self.assertTrue(r['findings'],m)
            if m=='말투 분석':self.assertIn('아린',r['stats'])
            r=self.step(dict(p,index=1))['result']
            if m=='정보 추적':self.assertTrue(r['findings'])
    def test_change(self):
        p=self.plan('설정 추출')
        self.db.execute("UPDATE nodes SET body='수정' WHERE id=2")
        with self.assertRaises(ValueError):self.step(p)
    def test_all_modes(self):
        raw=json.dumps(dict(answer='분석',findings=[dict(source='S1',name='아린',kind='인물',quote='없는대사',reason='근거',replacement='')]))
        with patch.object(ai,'key',return_value='mock'),patch.object(ai,'openai',return_value=(raw,{})) as call:
            for mode in book.MODES:
                p=dict(self.plan(mode),engine='OpenAI')
                with self.assertRaises(ValueError):self.step(p)
                r=self.step(dict(p,consent=True))
                self.assertFalse(any(f['quote']=='없는대사' for f in r['result']['findings']))
                if mode=='독자 시점':
                    data=call.call_args.args[0]['input']
                    self.assertNotIn('미래',data)
                    self.assertNotIn('붉은 눈',data)
            self.assertEqual(call.call_count,9)
    def test_long(self):
        text='문장. '*5000+'끝'
        self.assertEqual(''.join(s for _,s in book.split(text)),text)
    def test_unknown_action(self):
        action(self.db,'commit',dict(id=1,revision=1,put=[dict(uid='x',kind='정보',name='비밀 통로',인물='a',인지='모름')]))
        self.db.execute("UPDATE nodes SET body='아린은 비밀 통로를 사용했다.' WHERE id=2")
        result=self.step(self.plan('정보 추적'))['result']
        self.assertTrue(any(f['kind']=='정보 인지' for f in result['findings']))
