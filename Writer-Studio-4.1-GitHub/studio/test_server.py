import sqlite3, unittest, tempfile
from server import action, SCHEMA, extract, docx

class Studio(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path=folder.name+'/test.sqlite'
        self.connect()
        self.root=self.new(None,'프로젝트')
        self.scene=self.new(self.new(self.new(self.new(self.root,'폴더'),'권'),'회차'),'장면')

    def connect(self):
        self.db=sqlite3.connect(self.path)
        self.addCleanup(self.db.close)
        self.db.row_factory=sqlite3.Row
        self.db.executescript(SCHEMA)

    def call(self,op,**params):
        with self.db:
            return action(self.db,op,params)

    def new(self,parent,kind):
        return self.call('new',id=parent,kind=kind,title=kind)

    def test_reopen_and_conflict(self):
        row=self.call('read',id=self.scene)
        row.update(body='새벽 Dawn',backup=True)
        self.call('save',**row)
        self.db.close()
        self.connect()
        with self.assertRaises(ValueError):
            self.call('save',**row)
        self.assertEqual(self.call('read',id=self.scene)['body'],'새벽 Dawn')
        self.assertEqual(len(self.call('search',id=self.root,q='dawn')),1)
        self.assertFalse(self.call('search',id=self.new(None,'프로젝트'),q='새벽'))

    def test_restore_and_delete(self):
        row=self.call('read',id=self.scene)
        row.update(body='본문',backup=True)
        saved=self.call('save',**row)
        old=self.call('version',id=self.call('versions',id=self.scene)[0]['id'])
        saved.update(body=old['body'],backup=True)
        self.assertEqual(self.call('save',**saved)['body'],'')
        self.call('delete',id=self.root,revision=0)
        self.assertFalse(self.call('tree'))
        self.assertFalse(self.call('versions',id=self.scene))

    def test_docx(self):
        text=' 안녕 & <moon>\n\n  English 🌙\n'
        self.assertEqual(extract(docx(text)),text)

    def test_notebook(self):
        second=self.new(None,'프로젝트')
        for kind in ['인물','상태','세계관','관계','사건','플롯','복선','정보','아이디어']:
            item=dict(uid=kind,kind=kind,name='한글')
            rev=self.call('entries',id=self.root)['revision']
            self.call('commit',id=self.root,revision=rev,put=[item])
            with self.assertRaises(ValueError):
                self.call('commit',id=self.root,revision=rev,remove=[kind])
            self.assertEqual(self.call('entries',id=self.root)['items'][-1],item)
        self.assertFalse(self.call('entries',id=second)['items'])
        with self.assertRaises(ValueError):
            self.call('commit',id=self.root,revision=9,remove=['인물'],put=[dict(kind='오류')])
        self.assertEqual(len(self.call('entries',id=self.root)['items']),9)
        self.call('commit',id=self.root,revision=9,remove=['인물'])
        self.assertEqual(len(self.call('entries',id=self.root)['items']),8)
        self.call('delete',id=self.root,revision=0)
        self.assertFalse(self.db.execute('SELECT * FROM records').fetchall())

    def test_backup(self):
        from notebook import backup_before_upgrade
        from pathlib import Path
        self.db.executescript('DROP TABLE records; DROP TABLE notebooks;')
        path=Path(self.path+'.backup')
        backup_before_upgrade(self.db,path)
        restored=sqlite3.connect(path)
        self.addCleanup(restored.close)
        self.assertEqual(restored.execute('SELECT count(*) FROM nodes').fetchone()[0],5)
