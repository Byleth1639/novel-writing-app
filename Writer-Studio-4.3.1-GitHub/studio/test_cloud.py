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
        self.login(*self.auth)
    def login(self,name,pw,op='in'):
        return self.client.post('/account',base_url=self.url,headers={'Origin':self.url},data=dict(name=name,op=op,**{'pass':pw,'repeat':pw}))

    def call(self, op, p=None, origin=None):
        return self.client.post('/'+op, base_url=self.url, auth=self.auth,
            headers={'Origin':origin or self.url,'X-Studio':'1','X-Account':'owner'}, data=json.dumps(p or {}))

    def test_world_restart(self):
        with self.client.get('/shell.js',base_url=self.url,auth=self.auth) as response:
            self.assertEqual(response.status_code,200)
        with self.client.get('/world.js',base_url=self.url,auth=self.auth) as response:
            self.assertEqual(response.status_code,200)
        i=self.call('new',dict(kind='프로젝트',title='지도')).json
        value=dict(rows=[dict(id='city',kind='장소',좌표='12,23',이름='항구')])
        params=dict(node=i,kind='fantasy')
        self.assertEqual(self.call('prod-put',dict(**params,revision=0,value=value)).status_code,200)
        self.restart()
        self.assertEqual(self.call('prod-get',params).json['value'],value)

    def test_login(self):
        self.login('','','out')
        self.assertIn(b'/account',self.client.get('/',base_url=self.url).data)
        self.assertEqual(self.call('tree').status_code,401)
        self.assertEqual(self.login('bad','bad').status_code,401)
        self.login(*self.auth)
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

    def test_chat_survives_update(self):
        i=self.call('new',dict(kind='프로젝트',title='test')).json
        k='chat-'+'b'*32
        entry=dict(node=i,kind=k,revision=0,value=dict(updated='2026',turns=[
            dict(question='질문',answer='정원',engine='Groq',sources=[])]))
        self.assertEqual(self.call('prod-put',entry).status_code,200)
        self.restart()
        self.assertEqual(self.call('prod-chats',dict(project=i)).json[0]['kind'],k)
        self.assertEqual(self.call('prod-get',dict(node=i,kind=k)).json['value'],entry['value'])
        self.assertEqual(self.client.get('/healthz').headers['X-Writer-Studio-Version'],'4.3')

    def test_library(self):
        first=self.call('new',dict(kind='프로젝트',title='first')).json
        self.call('new',dict(kind='프로젝트',title='second'))
        chapter=self.call('new',dict(kind='회차',id=first,title='c',body='원고')).json
        self.call('new',dict(kind='장면',id=chapter,title='s',body='세 글자'))
        result=self.call('prod-shelf').json
        self.assertEqual(result[1],dict(id=first,title='first',chars=6,episodes=1,scenes=1))
        self.assertEqual(result[0]['chars'],0)

    def test_private_shelves(self):
        self.call('new',dict(kind='프로젝트',title='private'))
        pw=secrets.token_hex(12)
        for name in ['userA','userB']:
            self.assertEqual(self.login(name,pw,'new').status_code,303)
            uid=self.db.studio_accounts.find_one({'_id':name.lower()})['uid']
            def post(op,p={}):
                return self.client.post('/'+op,base_url=self.url,headers={'Origin':self.url,'X-Studio':'1','X-Account':uid},data=json.dumps(p))
            self.assertEqual(self.call('tree').status_code,403)
            self.assertEqual(post('tree').json,[])
            self.assertEqual(post('archive-list').json,[])
            post('new',dict(kind='프로젝트',title=name))
            self.assertEqual(post('tree').json[0]['title'],name)
            self.assertEqual(post('ai-run',{'engine':'Groq'}).status_code,400)
        self.assertEqual(self.login('author',pw,'new').status_code,409)
        self.login(*self.auth)
        self.assertEqual(self.call('tree').json[0]['title'],'private')

    def test_member_groq_chat(self):
        self.assertEqual(self.login('chatuser',secrets.token_hex(16),'new').status_code,303)
        uid=self.db.studio_accounts.find_one({'_id':'chatuser'})['uid']
        def post(op,**payload):
            return self.client.post('/'+op,base_url=self.url,
                headers={'Origin':self.url,'X-Studio':'1','X-Account':uid},data=json.dumps(payload))
        book=post('new',kind='프로젝트',title='채팅 테스트').json
        req=dict(node=book,project=book,mode='AI 채팅',engine='Groq',
                 question='안녕하세요',selection='',selectionStart=0,start=0,history='',searchMode='hybrid')
        with patch('groq_provider.key',return_value='mock'),patch('groq_provider.generate',
                return_value=(json.dumps(dict(answer='반갑습니다',findings=[])),{})) as generate:
            status=post('ai-status',project=book).json
            self.assertTrue(status['chatOnly'] and status['cloud'])
            self.assertEqual(status['provider'],'Groq')
            token=post('ai-preview',**req).json['token']
            self.assertEqual(post('ai-run',**req,token=token,consent=False).status_code,400)
            for change in [dict(engine='OpenAI'),dict(mode='설정 추출')]:
                self.assertEqual(post('ai-run',**dict(req,**change),token=token,consent=True).status_code,400)
            generate.assert_not_called()
            answer=post('ai-run',**req,token=token,consent=True)
            self.assertEqual(answer.json['answer'],'반갑습니다')
            generate.assert_called_once()
        with patch('assistant_api.provider',return_value='OpenAI'):
            self.assertFalse(post('ai-status',project=book).json['cloud'])

    def test_signin_redirect(self):
        r=self.login(*self.auth)
        self.assertIn('?signed=',r.location)
        self.assertIn('data-user="owner"',self.client.get(r.location,base_url=self.url).get_data(as_text=True))
        self.login('','','out')
        self.assertIn('쿠키',self.client.get(r.location,base_url=self.url).get_data(as_text=True))

    @patch.dict('os.environ',BROWSERBASE_API_KEY='mock',BROWSERBASE_PROJECT_ID='mock')
    @patch('publisher.urlopen')
    def test_free_time(self,remote):
        import publisher,io
        def usage(minutes):
            remote.return_value.__enter__.return_value=io.BytesIO(json.dumps(dict(browserMinutes=minutes)).encode())
        usage(56)
        self.assertEqual(publisher.reserve(self.db,600),180)
        usage(56)
        self.assertRaises(publisher.FreeLimit,publisher.reserve,self.db,600)
        usage(60)
        self.assertRaises(publisher.FreeLimit,publisher.reserve,self.db,600)
        remote.side_effect=OSError()
        self.assertRaises(publisher.FreeLimit,publisher.reserve,self.db,600)
