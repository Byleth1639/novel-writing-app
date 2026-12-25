import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import assistant_api as ai
import dialogue
import embeddings
from evaluate_quality import PAIRS, SPEECH, CONFLICT, fixture
from continuity import checks
from test_production import seed
from server import action
import retrieval


class LanguageTests(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:')
        self.addCleanup(self.db.close)
        seed(self.db)

    def test_speaker(self):
        text=SPEECH+'\n“누구지?”\n“기다리시오.”라고 하늘이 덧붙였다.'
        names={'아린':'아린','하늘':'아린','도윤':'도윤'}
        self.assertEqual([(s,v) for s,v,_,_ in dialogue.utterances(text,names)],
            [('아린','먼저 가십시오.'),('도윤','싫어!'),('아린','기다리겠습니다.'),('도윤','내일 봐.'),('아린','기다리시오.')])

    def test_voice_preview(self):
        self.db.execute('UPDATE nodes SET body=? WHERE id=2',(SPEECH,))
        action(self.db,'commit',dict(id=1,revision=1,put=[dict(uid='b',kind='인물',name='도윤')]))
        p=dict(project=1,node=2,mode='말투 분석',engine='Mac',question='아린')
        plan=ai.build(self.db,p)
        self.assertEqual(plan['samples'],2)
        self.assertNotIn('싫어',plan['task']['input'])
        self.assertIn('격식체 2개',plan['voice'])
        self.assertEqual(ai.build(self.db,dict(p,question='무명'))['samples'],0)
        self.assertEqual(ai.build(self.db,dict(p,selection=SPEECH.splitlines()[0]))['samples'],1)

    def test_as_of(self):
        chars=[dict(kind='인물',uid='a',name='아린'),
               dict(kind='상태',uid='b',name='부상',인물='a',회차='2',신체상태='부상'),
               dict(kind='상태',uid='c',name='치료',인물='a',회차='4',신체상태='정상')]
        self.assertEqual(retrieval.as_of(self.db,1,3,chars)[0]['신체상태'],'부상')
        self.assertEqual(retrieval.as_of(self.db,1,4,chars)[0]['신체상태'],'정상')
        self.assertNotIn('b',[x['uid'] for x in retrieval.as_of(self.db,1,4,chars)])

    def test_eyes(self):
        for text,expected in CONFLICT:
            with self.subTest(text=text):
                sources=[dict(id='S1',node=2,text=text),dict(id='S2',uid='a',title='인물 · 아린',text='이름 아린 | 외모 붉은 눈')]
                self.assertEqual(bool(checks(dict(sources=sources),2)),expected)

    def test_other_speaker(self):
        sources=[dict(id='S1',node=2,text='아린은 문을 열었다. 도윤이 말했다. “왕의 비밀을 알아.”'),
                 dict(id='S2',uid='a',title='인물 · 아린',text='이름 아린'),
                 dict(id='S3',uid='b',title='인물 · 도윤',text='이름 도윤'),
                 dict(id='S4',uid='c',title='정보 · 왕의 비밀',text='이름 왕의 비밀 | 인물 아린 | 인지 모름')]
        self.assertFalse(checks(dict(sources=sources),2))

    @patch('embeddings.available',return_value=False)
    def test_offline_fallback(self,_):
        plan=retrieval.retrieve(self.db,dict(project=1,node=2,mode='원고 검색',engine='검색',question='아린'))
        self.assertEqual(plan['retrieval'],'기본 검색')
        self.assertTrue(plan['sources'])

    @unittest.skipUnless(embeddings.available(),'E5 차단 또는 모델 미설치')
    def test_incremental(self):
        with tempfile.TemporaryDirectory() as tmp,patch('embeddings.cache_path',return_value=str(Path(tmp)/'cache.sqlite')):
            docs=[(dict(text=t),{}) for _,t in PAIRS]
            score,backend=embeddings.rank(self.db,1,'탈옥',docs)
            self.assertEqual(backend,'E5')
            self.assertEqual(max(score,key=score.get),id(docs[6][0]))
            encoder=embeddings._encoder
            with patch.object(encoder,'encode',wraps=encoder.encode) as enc:
                embeddings.rank(self.db,1,'다른 질의',docs)
                self.assertEqual(enc.call_count,1)
                docs[0][0]['text']='새 문장'
                embeddings.rank(self.db,1,'수정',docs)
                self.assertEqual(enc.call_count,3)
                self.assertEqual(enc.call_args_list[1][0][0],['새 문장'])
