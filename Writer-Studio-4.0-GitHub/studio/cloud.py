"""Render entry point. No local manuscript or API key is needed to build."""
import json
import os
import secrets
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
    workspace = Workspace(database)

    @app.before_request
    def protect():
        if request.path == '/healthz' and request.method == 'GET':
            return Response('ok',headers={'X-Writer-Studio-Version':'4.0'})
        if request.host != url.netloc:
            return Response(status=403)
        auth = request.authorization
        if not auth or auth.type != 'basic' or not (
            secrets.compare_digest((auth.username or '').encode(), username.encode()) &
            secrets.compare_digest((auth.password or '').encode(), password.encode())
        ):
            return Response(status=401, headers={'WWW-Authenticate':'Basic realm="Writer Studio", charset="UTF-8"'})
        if request.method == 'POST' and (request.headers.get('Origin') != origin or
                                         request.headers.get('X-Studio') != '1'):
            return Response(status=403)

    @app.after_request
    def headers(response):
        response.headers.update({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
            'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"})
        return response

    @app.get('/')
    @app.get('/<name>')
    def page(name='index.html'):
        if name not in {'index.html','style.css','app.js','shell.js','world.js','production.js','ai.js','studio.js'}:
            return Response(status=404)
        if name == 'index.html':
            return (WEB / name).read_text(encoding='utf8').replace(
                '<html lang="ko">', '<html lang="ko" data-cloud="true">').replace(
                '이 컴퓨터에 자동 저장됩니다.', 'Render를 통해 MongoDB Atlas에 자동 저장됩니다.')
        return send_from_directory(WEB, name)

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
                return assistant_api.handle(db, op, payload)
            return action(db, op, payload)
        try:
            if op == 'export':
                return Response(docx(json.loads(raw)['body']), mimetype='application/octet-stream')
            result = workspace.run(dispatch)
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
