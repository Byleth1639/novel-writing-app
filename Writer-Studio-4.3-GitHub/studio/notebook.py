import json
import sqlite3
from pathlib import Path

DDL = (Path(__file__).parent/'migrations/002.sql').read_text()
TYPES = {'인물','상태','세계관','관계','사건','플롯','복선','정보','아이디어'}

def backup_before_upgrade(db, path):
    if db.execute("SELECT 1 FROM sqlite_master WHERE name='notebooks'").fetchone():
        return
    if not db.execute("SELECT 1 FROM sqlite_master WHERE name='nodes'").fetchone():
        return
    with path.open('xb'):
        pass
    copy = sqlite3.connect(path)
    try:
        db.backup(copy)
        if copy.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
            raise ValueError('백업 무결성 오류')
    finally:
        copy.close()

def notebook(db, op, data):
    project = data['id']
    if not db.execute("SELECT 1 FROM nodes WHERE id=? AND parent IS NULL",(project,)).fetchone():
        raise ValueError('작품을 찾을 수 없습니다.')
    db.execute('INSERT OR IGNORE INTO notebooks(project) VALUES(?)',(project,))
    if op == 'entries':
        revision = db.execute('SELECT revision FROM notebooks WHERE project=?',(project,)).fetchone()[0]
        rows = db.execute('SELECT payload FROM records WHERE project=? ORDER BY rowid',(project,))
        return dict(revision=revision, items=[json.loads(r[0]) for r in rows])
    updated = db.execute('UPDATE notebooks SET revision=revision+1 WHERE project=? AND revision=?',
                         (project,data['revision']))
    if not updated.rowcount:
        raise ValueError('다른 창에서 설정을 변경했습니다. 입력 내용을 복사하고 새로고침하세요.')
    for uid in data.get('remove',[]):
        db.execute('DELETE FROM records WHERE project=? AND uid=?',(project,uid))
    for item in data.get('put',[]):
        if item['kind'] not in TYPES or not item['uid'] or not item['name'].strip():
            raise ValueError('항목 종류와 이름을 확인하세요.')
        db.execute('''INSERT INTO records VALUES(?,?,?,?) ON CONFLICT(project,uid)
                      DO UPDATE SET payload=excluded.payload,kind=excluded.kind''',
                   (project,item['uid'],item['kind'],json.dumps(item,ensure_ascii=False)))
    return data['revision']+1
