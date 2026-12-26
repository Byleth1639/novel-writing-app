import json
import sqlite3
import unittest
from unittest.mock import patch
import assistant_api as ai
from server import SCHEMA,action

def sample():
    db=sqlite3.connect(':memory:')
    db.row_factory=sqlite3.Row
    db.executescript(SCHEMA)
    action(db,'new',dict(kind='프로젝트',title='시험'))
    action(db,'new',dict(id=1,kind='회차',title='1화',body='하나는 은빛 성에 도착했다. 그녀는 붉은 열쇠를 쥐고 있었다.'))
    action(db,'new',dict(kind='프로젝트',title='비공개',body='다른 작품의 비밀'))
    return db

P=dict(project=1,node=2,engine='Mac',mode='AI 채팅',question='하나는 어디에 도착했나요?')
class Assistant(unittest.TestCase):
    def setUp(self):
        self.db=sample()
        self.addCleanup(self.db.close)
        ai.cache.clear()

    def test_scope(self):
        plan=ai.build(self.db,P)
        self.assertIn('은빛 성',plan['task']['input'])
        self.assertNotIn('비공개',plan['task']['input'])
        with self.assertRaises(ValueError):ai.build(self.db,dict(P,node=3))
        self.db.execute("UPDATE nodes SET body='하나는 집에 도착했다.',revision=1 WHERE id=2")
        self.assertNotIn('은빛',ai.build(self.db,P)['task']['input'])
        with self.assertRaises(ValueError):ai.handle(self.db,'ai-run',dict(P,token=plan['token']))

    @patch('assistant_api.key',return_value='test')
    @patch('assistant_api.openai')
    def test_consent_cache(self,model,key):
        data=dict(P,engine='OpenAI')
        data['token']=ai.build(self.db,data)['token']
        with self.assertRaises(ValueError):ai.handle(self.db,'ai-run',data)
        model.assert_not_called()
        model.return_value=(json.dumps(dict(answer='성',findings=[])),dict(input_tokens=10,output_tokens=2))
        data['consent']=True
        ai.handle(self.db,'ai-run',data)
        self.assertTrue(ai.handle(self.db,'ai-run',data)['cached'])
        self.assertEqual(model.call_count,1)
        self.assertEqual(self.db.execute('SELECT input FROM ai_usage').fetchone()[0],10)

    def test_citations(self):
        item=dict.fromkeys(ai.KEYS,'')
        item.update(quote='은빛 성',source='S1',replacement='성')
        raw=json.dumps(dict(answer='',findings=[item,dict(item,quote='거짓말')]))
        plan=ai.build(self.db,P)
        self.assertEqual(len(ai.validate(raw,plan['sources'],'문장 교정',2)['findings']),1)
        self.assertFalse(ai.validate(raw,plan['sources'],'문장 교정',1)['findings'])

    def test_speech(self):
        line=dict(node=2,pos=0,id='S1',text='하나가 말했다. “어디로 가시오?”')
        self.assertIn('가시오',ai.speech([line,line],'하나'))
        self.assertIn('후보 1개',ai.speech([line,line],'하나'))
        self.assertFalse(ai.speech([dict(line,text='말없이 걸었다.')],'하나'))

    def test_local_checks(self):
        report=dict(findings=[],omitted=0)
        plan=dict(sources=[dict(node=2,id='S1',text='하나는 웃었다. 나는 할수있어.'),
                           dict(uid='a',id='S2',title='인물 · 하나',text='생존 사망')])
        ai.proof(report,plan,P)
        self.assertIn('할 수 있어',report['findings'][0]['replacement'])
        ai.contradictions(report,plan,P)
        self.assertIn('S2',report['findings'][-1]['reason'])

if __name__=='__main__':
    db=sample()
    for mode in ['AI 채팅','설정 추출','문장 교정','충돌 감지','표현 추천','말투 분석']:
        data=dict(P,mode=mode,question={'AI 채팅':P['question'],'표현 추천':'성에 도착한 안도감을 묘사해','말투 분석':'하나','문장 교정':'맞춤법 및 띄어쓰기만'}.get(mode,''))
        data['token']=ai.build(db,data)['token']
        print(mode,ai.handle(db,'ai-run',data),flush=True)
