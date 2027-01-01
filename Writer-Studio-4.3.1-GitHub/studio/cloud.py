"""Render entry point. No local manuscript or API key is needed to build."""
import json
import os
import accounts
from flask import g
from markupsafe import escape
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit

from flask import Flask, Response, request, send_from_directory
from cloud_store import Workspace, archive
from server import action, assistant_api, production, extract, docx

WEB = Path(__file__).resolve().parent / 'web'


def create_app(database, origin, username, password):
    url = urlsplit(origin)
    if not url.hostname or url.scheme != 'https' or url.path or url.query or url.fragment or url.username:
        raise ValueError('HTTPS 주소를 끝 슬래시 없이 입력하세요.')
    if not username or ':' in username or len(password) < 20:
        raise ValueError('계정 이름과 20자 이상 비밀번호가 필요합니다.')
    app = Flask(__name__, static_folder=None)
    app.config.update(MAX_CONTENT_LENGTH=32000000)
    authenticate=accounts.install(app,database,origin,username,password)
    @lru_cache(maxsize=12)
    def private(uid):
        return Workspace(database,uid)

    @app.before_request
    def protect():
        if request.path == '/healthz' and request.method == 'GET':
            return Response('ok',headers={'X-Writer-Studio-Version':'4.3'})
        if request.host != url.netloc:
            return Response(status=403)
        if request.path=='/lang.js' and request.method=='GET':
            return send_from_directory(WEB,'lang.js')
        blocked=authenticate()
        if blocked is not None:return blocked
        if request.path=='/account':return
        if request.method == 'POST' and (request.headers.get('Origin') != origin or
                                         request.headers.get('X-Studio') != '1'):
            return Response(status=403)

    @app.after_request
    def headers(response):
        response.headers.update({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
            'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; font-src 'self' https://fonts.gstatic.com; style-src 'self' 'unsafe-inline'; frame-src https://*.browserbase.com https://browserbase.com; frame-ancestors 'none'; base-uri 'none'"})
        return response

    @app.get('/')
    @app.get('/<name>')
    def page(name='index.html'):
        if name not in {'index.html','style.css','app.js','shell.js','world.js','production.js','ai.js','studio.js'}:
            return Response(status=404)
        if name == 'index.html':
            return (WEB / name).read_text(encoding='utf8').replace(
                '<html lang="ko">', f'<html lang="ko" data-cloud="true" data-user="{g.uid}">').replace(
                '<b class="homeTab">작품 서재</b>',f'<form method="post" action="/account"><button name="op" value="out">{escape(g.name)} · 로그아웃</button></form>').replace(
                '이 컴퓨터에 자동 저장됩니다.', 'Render를 통해 MongoDB Atlas에 자동 저장됩니다.')
        return send_from_directory(WEB, name)

    @app.post('/publishing')
    def publishing():
        import publisher
        from datetime import datetime, timedelta
        try:
            data=json.loads(request.get_data())
            if data.get('op') in ('start','link'):
                if data.get('consent') is not True:return Response('외부 서비스 연결 동의가 필요합니다.',400)
                if not os.getenv('BROWSERBASE_API_KEY') or not os.getenv('BROWSERBASE_PROJECT_ID'):
                    return Response('운영자가 Browserbase 연재 연결을 설정해야 합니다.',400)
            if data.get('op') in ('link','finish','unlink','list','cancel','queue'):
                import delivery
                if data.get('op')=='queue':
                    def enqueue(db):
                        book=int(data['book'])
                        episode=int(data['episode'])
                        if not any(n['id']==episode and n['kind']=='회차' for n in production.tree(db,book)):
                            raise ValueError('현재 작품의 회차를 다시 선택하세요.')
                        return delivery.request(database,g.uid,data)
                    return private(g.uid).run(enqueue)
                return delivery.request(database,g.uid,data)
            data.pop('context',None)
            data.pop('persist',None)
            return publisher.handle(g.uid,data,database)
        except ValueError as e:return Response(str(e),400)
        except Exception:return Response('연재 연결에 실패했습니다.',503)

    @app.post('/<op>')
    def api(op):
        raw = request.get_data()
        def dispatch(db):
            if op.startswith('archive-'):
                return archive(db, op[8:], raw)
            if op == 'import':
                return extract(raw)
            payload = json.loads(raw)
            if op.startswith('prod-'):
                return production.handle(db, op[5:], payload)
            if op.startswith('ai-'):
                if g.uid!='owner':
                    # Members may chat via Groq only. Never fall back to a paid provider.
                    groq=assistant_api.provider()=='Groq'
                    if op=='ai-status':
                        status=assistant_api.status(db,payload['project'])
                        status.update(cloud=groq,provider='Groq' if groq else None,mac=False,
                                      model=status['model'] if groq else '',limits={},chatOnly=True)
                        return status
                    if op in ('ai-run','ai-book-step') and payload.get('engine')!='검색':
                        if not (groq and op=='ai-run' and payload.get('engine')=='Groq'
                                and payload.get('mode')=='AI 채팅'):
                            raise ValueError('회원 계정에서는 Groq 채팅과 기본 점검을 이용할 수 있습니다.')
                return assistant_api.handle(db, op, payload)
            if op=='delete':
                children=[r[0] for r in db.execute('''WITH RECURSIVE children(id) AS
                    (SELECT ? UNION ALL SELECT n.id FROM nodes n JOIN children c ON n.parent=c.id)
                    SELECT id FROM children''',(int(payload['id']),))]
                if database.publish_jobs.find_one(dict(uid=g.uid,episode={'$in':children},state={'$in':['queued','running','sending']})):
                    raise ValueError('진행 중인 연재가 있습니다. 자유연재에서 예약을 취소하거나 처리 완료 후 삭제하세요.')
            return action(db, op, payload)
        try:
            if op == 'export':
                return Response(docx(json.loads(raw)['body']), mimetype='application/octet-stream')
            result = private(g.uid).run(dispatch)
            if isinstance(result, bytes):
                return Response(result, mimetype='application/zip')
            return Response(json.dumps(result, ensure_ascii=False), mimetype='application/json')
        except ValueError as error:
            return Response(str(error), status=400)
        except Exception as error:
            app.logger.error('Workspace request failed (%s)', type(error).__name__)
            return Response('저장소 또는 요청 오류입니다. 원고를 복사하고 Atlas 연결을 확인하세요.', status=503)
    return app


def render_app():
    from pymongo import MongoClient
    import certifi
    uri = os.environ['MONGODB_URI']
    if not uri.startswith('mongodb+srv://'):
        raise RuntimeError('Atlas SRV 주소를 확인하세요.')
    try:
        client = MongoClient(uri, tls=True, tlsCAFile=certifi.where(), serverSelectionTimeoutMS=8000,
                             w='majority', appname='WriterStudio')
    except Exception:
        raise RuntimeError('Atlas 연결 문자열을 확인하세요.') from None
    origin = os.getenv('STUDIO_ORIGIN') or os.environ['RENDER_EXTERNAL_URL']
    return create_app(client[os.getenv('MONGODB_DB','writer_studio')], origin.rstrip('/'),
                      os.environ['STUDIO_USER'], os.environ['STUDIO_PASSWORD'])
