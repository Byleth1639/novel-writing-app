import unittest
import sqlite3
from test_production import seed
import archives
from production import handle

class FantasyTests(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:')
        self.addCleanup(self.db.close)
        seed(self.db)
        self.payload=dict(node=1,kind='fantasy',revision=0,value=dict(rows=[
            dict(id='p',kind='장소',이름='항구',좌표='25,70'),
            dict(id='t',kind='영토',이름='북부',회차='2',좌표='0,0 50,0 25,50'),
            dict(id='m',kind='이동',인물='a',도착='p',회차='4')],scale=850,ratio=2))

    def test_restore(self):
        handle(self.db,'put',self.payload)
        with self.assertRaises(ValueError):handle(self.db,'put',self.payload)
        root=archives.restore(self.db,archives.pack(self.db,1))
        v=handle(self.db,'get',dict(node=root,kind='fantasy'))['value']
        self.assertEqual(v['scale'],850)
        for row,title in zip(v['rows'][1:],['1화','2화']):
            self.assertEqual(self.db.execute('SELECT title FROM nodes WHERE id=? AND parent=?',(row['회차'],root)).fetchone()[0],title)
        self.assertEqual(v['rows'][2]['인물'],'a')
        self.assertEqual(v['rows'][2]['도착'],'p')

    def test_invalid_geometry(self):
        for p in ['-1,5','NaN,0','101,3','4,5 2,2']:
            self.payload['value']['rows'][0]['좌표']=p
            with self.assertRaises(ValueError):handle(self.db,'put',self.payload)

    def test_image(self):
        self.payload['value']['image']='javascript:alert(1)'
        with self.assertRaises(ValueError):handle(self.db,'put',self.payload)

    def test_layout_archive(self):
        data=dict(genre='무협',off=['마법','종족'])
        handle(self.db,'put',dict(node=1,kind='layout',revision=0,value=data))
        restored=archives.restore(self.db,archives.pack(self.db,1))
        self.assertEqual(handle(self.db,'get',dict(node=restored,kind='layout'))['value'],data)
