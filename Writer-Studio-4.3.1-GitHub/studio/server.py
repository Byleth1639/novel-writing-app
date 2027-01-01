from editing import replace_project
import archives, production
import assistant_api
from notebook import DDL, notebook, backup_before_upgrade
import io, json, os, sqlite3, zipfile
from pathlib import Path
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = Path(__file__).parent
PORT = int(os.getenv('WRITER_PORT', '8765'))
HOST = f'127.0.0.1:{PORT}'
SCHEMA = """
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS nodes(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 parent INTEGER REFERENCES nodes ON DELETE CASCADE,
 kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
 revision INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS tree ON nodes(parent);
CREATE TABLE IF NOT EXISTS versions(
 id INTEGER PRIMARY KEY, node INTEGER REFERENCES nodes ON DELETE CASCADE,
 title TEXT, body TEXT, saved TEXT DEFAULT CURRENT_TIMESTAMP);
""" + DDL + assistant_api.DDL + production.DDL
KINDS = ['프로젝트','폴더','권','회차','장면']

def query(db, sql, params=()):
    return [dict(r) for r in db.execute(sql, params)]

def action(db, op, p):
    i = p.get('id')
    if op in ('entries','commit'):
        return notebook(db,op,p)
    if op == 'tree':
        return query(db,'SELECT id,parent,title,kind FROM nodes ORDER BY id')
    if op == 'new':
        k = p['kind']
        title = p['title'].strip()
        if not title or k not in KINDS or (k == KINDS[0]) != (i is None):
            raise ValueError('이름과 상위 항목을 확인하세요.')
        return db.execute('INSERT INTO nodes(parent,kind,title,body) VALUES(?,?,?,?)',
                          (i,k,title,p.get('body',''))).lastrowid
    if op in ('replace-preview','replace-apply'):
        return replace_project(db,p,op=='replace-apply')
    if op == 'search':
        return query(db,"""WITH RECURSIVE sub(id) AS (SELECT ? UNION ALL
        SELECT n.id FROM nodes n JOIN sub ON n.parent=sub.id)
        SELECT id,title,substr(body,max(1,instr(lower(body),lower(?))-20),70) AS excerpt
        FROM nodes WHERE id IN sub AND (instr(lower(body),lower(?)) OR instr(lower(title),lower(?)))""",
                     (i,p['q'],p['q'],p['q']))
    if op == 'versions':
        return query(db,'SELECT id,saved,title FROM versions WHERE node=? ORDER BY id DESC',(i,))
    if op == 'version':
        return query(db,'SELECT * FROM versions WHERE id=?',(i,))[0]
    row = query(db,'SELECT * FROM nodes WHERE id=?',(i,))[0]
    if op == 'read':
        return row
    if row['revision'] != p['revision']:
        raise ValueError('다른 창에서 변경됐습니다. 내용을 복사하고 새로고침하세요.')
    if op == 'delete':
        db.execute('DELETE FROM nodes WHERE id=?',(i,))
        return True
    if op in ('snapshot','save'):
        if op == 'snapshot' or p.get('backup'):
            db.execute('INSERT INTO versions(node,title,body) VALUES(?,?,?)',(i,row['title'],row['body']))
        if op == 'save':
            production.track(db,row,p)
            db.execute('UPDATE nodes SET title=?,body=?,revision=revision+1 WHERE id=?',
                       (p['title'].strip() or '무제',p['body'],i))
        return action(db,'read',p)
    raise ValueError('잘못된 작업')

def docx(text):
    out = io.BytesIO()
    with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
        z.writestr('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
        body = ''.join('<w:p><w:r><w:t xml:space="preserve">'+escape(s)+'</w:t></w:r></w:p>' for s in text.split('\n'))
        z.writestr('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+body+'</w:body></w:document>')
    return out.getvalue()

def extract(raw):
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        with z.open('word/document.xml') as file:
            xml = file.read(16000001)
    if len(xml)>16000000 or b'<!' in xml or b'\0' in xml:
        raise ValueError('지원하지 않는 DOCX입니다.')
    return '\n'.join(''.join((e.text or '') if e.tag.endswith('}t') else
        {'br':'\n','tab':'\t','cr':'\n'}.get(e.tag.split('}')[-1],'') for e in para.iter())
        for para in ET.fromstring(xml).findall('.//{*}p'))

class Handler(BaseHTTPRequestHandler):
    def reply(self, data, mime, status=200):
        self.send_response(status)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; font-src 'self' https://fonts.gstatic.com; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        files={'/lang.js':('lang.js','text/javascript'),'/shell.js':('shell.js','text/javascript'),'/world.js':('world.js','text/javascript'),'/production.js':('production.js','text/javascript'),'/ai.js':('ai.js','text/javascript'),'/studio.js':('studio.js','text/javascript'),'/':('index.html','text/html'),'/app.js':('app.js','text/javascript'),'/style.css':('style.css','text/css')}
        if self.path not in files or self.headers.get('Host') != HOST:
            return self.send_error(404)
        name,mime=files[self.path]
        self.reply((ROOT/'web'/name).read_bytes(),mime+'; charset=utf-8')

    def do_POST(self):
        if self.headers.get('Host')!=HOST or self.headers.get('Origin')!='http://'+HOST or self.headers.get('X-Studio')!='1':
            return self.send_error(403)
        try:
            size=int(self.headers['Content-Length'])
            if not 0<=size<=(archives.LIMIT if self.path=='/archive-upload' else 32000000):
                raise ValueError('요청 크기 제한 32MB')
            raw=self.rfile.read(size)
            if self.path=='/export':
                return self.reply(docx(json.loads(raw)['body']),'application/octet-stream')
            db=sqlite3.connect(self.server.path,timeout=15)
            try:
                db.row_factory=sqlite3.Row
                db.execute('PRAGMA foreign_keys=ON')
                if self.path.startswith('/archive-'):
                    with db:
                        db.execute('BEGIN IMMEDIATE' if self.path in ('/archive-restore','/archive-upload') else 'BEGIN')
                        result=archives.handle(db,self.path[9:],raw)
                    if isinstance(result,bytes):return self.reply(result,'application/zip')
                elif self.path.startswith('/prod-'):
                    with db:
                        db.execute('BEGIN IMMEDIATE' if self.path=='/prod-put' else 'BEGIN')
                        result=production.handle(db,self.path[6:],json.loads(raw))
                elif self.path.startswith('/ai-'):
                    result=assistant_api.handle(db,self.path[1:],json.loads(raw))
                else:
                    with db:
                        if self.path in ('/save','/delete','/snapshot','/commit','/replace-apply'):db.execute('BEGIN IMMEDIATE')
                        result=extract(raw) if self.path=='/import' else action(db,self.path[1:],json.loads(raw))
            finally:
                db.close()
            data=json.dumps(result,ensure_ascii=False).encode()
        except Exception as exc:
            return self.reply(str(exc).encode(),'text/plain; charset=utf-8',400)
        self.reply(data,'application/json')

if __name__=='__main__':
    (ROOT/'data').mkdir(exist_ok=True,mode=0o700)
    server=ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
    server.path=ROOT/'data/studio.sqlite'
    server.db=sqlite3.connect(server.path)
    if server.db.execute("SELECT 1 FROM sqlite_master WHERE name='nodes'").fetchone() and not server.db.execute("SELECT 1 FROM sqlite_master WHERE name='passages'").fetchone():
        with sqlite3.connect(ROOT/'data/pre-phase3.sqlite') as copy:
            server.db.backup(copy)
            if copy.execute('PRAGMA integrity_check').fetchone()[0]!='ok':raise ValueError('백업 오류')
    server.db.row_factory=sqlite3.Row
    backup_before_upgrade(server.db, ROOT/"data/pre-phase2.sqlite")
    if server.db.execute("SELECT 1 FROM sqlite_master WHERE name='nodes'").fetchone() and not server.db.execute("SELECT 1 FROM sqlite_master WHERE name='extras'").fetchone():
        with sqlite3.connect(ROOT/'data/pre-phase4.sqlite') as copy:
            server.db.backup(copy)
            if copy.execute('PRAGMA integrity_check').fetchone()[0]!='ok':raise ValueError('백업 오류')
    server.db.executescript(SCHEMA)
    server.db.close()
    print('http://'+HOST,flush=True)
    server.serve_forever()
