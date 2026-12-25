import unittest
from unittest.mock import patch
import json
import secrets
try:
    import mongomock
    from cloud import create_app
    from cloud_store import Workspace
except ImportError:
    mongomock = None


@unittest.skipUnless(mongomock, 'Install requirements.txt and mongomock')
class CloudTest(unittest.TestCase):
    def setUp(self):
        self.db = mongomock.MongoClient().studio
        self.url = 'https://studio.example'
        self.auth = ('author',secrets.token_hex(20))
        self.restart()

    def restart(self):
        self.client = create_app(self.db,self.url,*self.auth).test_client()

    def call(self, op, p=None, origin=None):
        return self.client.post('/'+op, base_url=self.url, auth=self.auth,
            headers={'Origin':origin or self.url,'X-Studio':'1'}, data=json.dumps(p or {}))

    def test_login(self):
        self.assertEqual(self.client.get('/',base_url=self.url).status_code,401)
        self.assertEqual(self.client.get('/',base_url=self.url,auth=('bad','bad')).status_code,401)
        self.assertEqual(self.call('tree',origin='https://wrong.example').status_code,403)
        self.assertEqual(self.call('tree').json,[])

    def test_restart_backup(self):
        i=self.call('new',dict(kind='프로젝트',title='test')).json
        n=self.call('new',dict(id=i,kind='회차',title='1화')).json
        self.assertEqual(self.call('save',dict(id=n,title='1화',body='시험',revision=0)).status_code,200)
        name=self.call('archive-save',dict(project=i)).json
        self.restart()
        self.assertEqual(self.call('read',dict(id=n)).json['body'],'시험')
        self.assertEqual(self.call('archive-list').json[0]['name'],name)
        self.assertEqual(self.call('archive-restore',dict(name=name)).status_code,200)
        self.assertEqual(len(self.call('tree').json),4)

    def test_race_and_failure(self):
        first=Workspace(self.db)
        first.load()
        self.call('new',dict(kind='프로젝트',title='kept'))
        with self.assertRaises(ValueError):
            first.publish()
        with patch.object(Workspace,'publish',side_effect=RuntimeError):
            self.assertEqual(self.call('new',dict(kind='프로젝트',title='lost')).status_code,503)
        self.assertEqual([r['title'] for r in self.call('tree').json],['kept'])
