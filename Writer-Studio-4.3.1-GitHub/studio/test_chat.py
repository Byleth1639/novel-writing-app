import sqlite3
import unittest
from unittest.mock import patch
import archives, assistant_api, groq_provider, production
from server import SCHEMA, action

class Conversations(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:')
        self.addCleanup(self.db.close)
        self.db.row_factory=sqlite3.Row
        self.db.executescript(SCHEMA)
        for title in ('가','나'):
            action(self.db,'new',dict(title=title,kind='프로젝트'))
        self.thread='chat-'+'a'*32
        self.value=dict(updated='2026-12-26',turns=[dict(engine='Groq',question='질문',answer='답변',
                        sources=[dict(id='S1',title='1화',text='시험 원고')])])

    def test_scope_backup_delete(self):
        payload=dict(node=1,kind=self.thread,revision=0,value=self.value)
        production.handle(self.db,'put',payload)
        with self.assertRaises(ValueError):
            production.handle(self.db,'put',payload)
        self.assertEqual(production.handle(self.db,'chats',dict(project=2)),[])
        restored=archives.restore(self.db,archives.pack(self.db,1))
        self.assertEqual(production.handle(self.db,'chats',dict(project=restored))[0]['title'],'질문')
        self.assertEqual(production.extra(self.db,restored,self.thread)['value'],self.value)
        production.handle(self.db,'chat-delete',dict(project=1,kind=self.thread,revision=1))
        self.assertEqual(production.handle(self.db,'chats',dict(project=1)),[])
        self.assertTrue(production.handle(self.db,'chats',dict(project=restored)))

    def test_hidden_prompt(self):
        req=dict(mode='AI 채팅',project=1,node=1,engine='Groq',question='안녕')
        plan=assistant_api.handle(self.db,'ai-preview',req)
        self.assertNotIn('task',plan)
        with self.assertRaises(ValueError):
            assistant_api.handle(self.db,'ai-run',dict(req,token=plan['token'],consent=False))

    def test_limits(self):
        with patch.object(groq_provider,'_limits',{}),patch.object(groq_provider,'key',return_value='test'):
            groq_provider.capture_limits({'x-ratelimit-remaining-requests':'0','x-ratelimit-limit-requests':'100'})
            self.assertEqual(groq_provider.limits()['requests'],[0,100])
