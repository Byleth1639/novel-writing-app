import unittest
from unittest.mock import patch
try:
    import mongomock
    import delivery as d
except ImportError:
    mongomock=None

@unittest.skipUnless(mongomock,'install mongomock')
class TestDelivery(unittest.TestCase):
    def setUp(self):
        self.db=mongomock.MongoClient().db
        self.db.publish_clock.insert_one(dict(_id='cron',at=d.now()))
        for site in d.DEST:
            self.db.publish_users.insert_one(dict(_id='a:'+site,ready=d.now(),ctx=site))
        self.p=dict(op='queue',book=1,episode=2,title='01',text='hello',confirm=True,due=int(d.time.time()*1000)+60000,
            targets={s:['https://'+s+'/write','작품'] for s in d.DEST})
    def call(self,**kwargs):
        return d.request(self.db,'a',dict(self.p,**kwargs))
    def due(self):
        self.db.publish_jobs.update_many({},{'$set':{'due':d.now()-d.timedelta(seconds=5)}})
    def test_two(self):
        self.call()
        self.assertEqual(len(self.call()['skipped']),2)
        with patch.object(d,'submit',return_value=('published','test')) as send:
            d.drain(self.db)
            self.assertFalse(send.called)
            self.due()
            d.drain(self.db)
            d.drain(self.db)
            self.assertEqual(send.call_count,2)
        self.assertEqual(len(self.call(op='list')['jobs']),2)
        self.assertEqual(d.request(self.db,'b',dict(op='list',book=1))['jobs'],[])
    def test_cancel(self):
        self.call()
        self.call(op='cancel',id='a:1:2:munpia.com')
        self.due()
        with patch.object(d,'submit',return_value=('unknown','test')) as send:
            d.drain(self.db)
            self.assertEqual(send.call_count,1)
        self.assertEqual(len(self.call()['skipped']),1)
    def test_partial(self):
        self.call()
        self.due()
        def mixed(db,j,r):
            if j['site']=='munpia.com':raise ValueError()
            return 'published','ok'
        with patch.object(d,'submit',side_effect=mixed):d.drain(self.db)
        self.assertEqual(self.call()['skipped'],['노벨피아'])
    def test_invalid(self):
        self.db.publish_clock.delete_many({})
        with self.assertRaises(ValueError):self.call()
        with self.assertRaises(ValueError):self.call(due=0,confirm=False)
