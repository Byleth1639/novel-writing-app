"""One private workspace. Only the MongoDB manifest publishes a completed save."""
import hashlib
import json
import sqlite3
import tempfile
import threading
import uuid
import zlib
from datetime import datetime, timezone
from pathlib import Path

import archives
from server import SCHEMA

BLOCK = 256 * 1024
CLOUD_SCHEMA = SCHEMA + """
CREATE TABLE IF NOT EXISTS cloud_archives(
 name TEXT PRIMARY KEY, title TEXT, count INTEGER, date TEXT, content BLOB);
"""


def archive(db, op, raw):
    if op == 'upload':
        return archives.restore(db, raw)
    if op == 'list':
        return [dict(row) for row in db.execute(
            'SELECT name,title,count,date FROM cloud_archives ORDER BY date DESC,name DESC')]
    p = json.loads(raw)
    if op == 'save':
        project = int(p['project'])
        now = datetime.now(timezone.utc)
        name = str(project) + '-' + now.strftime('%Y%m%d-%H%M%S%f') + '.wstudio'
        blob = archives.pack(db, project)
        nodes = archives.unpack(blob)['nodes']
        db.execute('INSERT INTO cloud_archives VALUES(?,?,?,?,?)',
                   (name, nodes[0]['title'], len(nodes), now.isoformat(timespec='seconds'), blob))
        return name
    row = db.execute('SELECT content FROM cloud_archives WHERE name=?', (p['name'],)).fetchone()
    if row and op == 'download':
        return row[0]
    if row and op == 'restore':
        return archives.restore(db, row[0])
    raise ValueError('백업을 찾을 수 없습니다.')


class Workspace:
    def __init__(self, database, uid="owner"):
        prefix="studio" if uid=="owner" else "ws_"+uid
        self.meta = database[prefix+"_manifest"]
        self.blocks = database[prefix+"_blocks"]
        self.directory = tempfile.TemporaryDirectory()
        self.path = Path(self.directory.name) / 'studio.sqlite'
        self.lock = threading.Lock()
        self.version = None

    def load(self):
        head = self.meta.find_one({'_id': 'studio'})
        if head is None:
            if self.blocks.find_one({}, {'_id': 1}):
                raise RuntimeError('Missing manifest')
            self.meta.update_one({'_id': 'studio'}, {'$setOnInsert': {
                'version': 'empty', 'parts': []}}, upsert=True)
            head = self.meta.find_one({'_id': 'studio'})
        if head['version'] == self.version:
            return
        self.version = None
        self.parts = head['parts']
        with self.path.open('wb') as out:
            for start in range(0, len(self.parts), 16):
                batch = self.parts[start:start+16]
                rows = {r['_id']: r['data'] for r in self.blocks.find(
                    {'_id': {'$in': [b['key'] for b in batch]}})}
                for part in batch:
                    chunk = zlib.decompress(rows[part['key']])
                    if hashlib.sha256(chunk).hexdigest() != part['digest']:
                        raise RuntimeError('Invalid block')
                    out.write(chunk)
        if not self.parts and head['version'] != 'empty':
            raise RuntimeError('Invalid manifest')
        db = sqlite3.connect(self.path)
        try:
            if db.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
                raise RuntimeError('Invalid database')
            db.executescript(CLOUD_SCHEMA)
        finally:
            db.close()
        self.version = head['version']

    def publish(self):
        parts, pending = [], []
        version = uuid.uuid4().hex
        with self.path.open('rb') as src:
            while True:
                chunk = src.read(BLOCK)
                if not chunk:
                    break
                i = len(parts)
                digest = hashlib.sha256(chunk).hexdigest()
                if i < len(self.parts) and self.parts[i]['digest'] == digest:
                    parts.append(self.parts[i])
                    continue
                key = version + '-' + str(i)
                parts.append(dict(key=key, digest=digest))
                pending.append({'_id': key, 'data': zlib.compress(chunk, 1)})
                if len(pending) == 16:
                    self.blocks.insert_many(pending)
                    pending = []
        if pending:
            self.blocks.insert_many(pending)
        result = self.meta.update_one({'_id':'studio', 'version':self.version},
                                      {'$set':dict(version=version, parts=parts)})
        if not result.matched_count:
            self.blocks.delete_many({'_id':{'$regex':'^'+version+'-'}})
            raise ValueError('다른 서버에서 변경됐습니다. 작성 내용을 복사하고 다시 열어 주세요.')
        obsolete = {b['key'] for b in self.parts} - {b['key'] for b in parts}
        self.version, self.parts = version, parts
        if obsolete:
            try:
                self.blocks.delete_many({'_id':{'$in':list(obsolete)}})
            except Exception:
                # Never report a committed save as failed due to garbage collection.
                pass

    def run(self, operation):
        with self.lock:
            try:
                self.load()
                db = sqlite3.connect(self.path)
                try:
                    db.row_factory = sqlite3.Row
                    db.execute('PRAGMA foreign_keys=ON')
                    with db:
                        result = operation(db)
                    changed = db.total_changes
                finally:
                    db.close()
                if changed:
                    self.publish()
                return result
            except Exception:
                # Discard speculative SQLite changes before serving the next request.
                self.version = None
                raise
