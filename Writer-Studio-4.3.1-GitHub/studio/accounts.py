import hashlib, secrets, re, time
from datetime import datetime,timedelta
from flask import request,g,Response,redirect,render_template_string
from werkzeug.security import generate_password_hash,check_password_hash
from pymongo.errors import DuplicateKeyError

COOKIE='__Host-writer'
def digest(s):return hashlib.sha256(s.encode()).hexdigest()

def install(app,db,origin,owner,password):
    users=db.studio_accounts
    sessions=db.studio_sessions
    sessions.create_index('until',expireAfterSeconds=0)
    db.studio_limits.create_index('until',expireAfterSeconds=0)
    def page(message='',status=200):
        from pathlib import Path
        return render_template_string((Path(__file__).parent/'web/login.html').read_text(),error=message),status
    @app.post('/account')
    def account():
        op=request.form.get('op')
        if op=='out':
            sessions.delete_one({'_id':digest(request.cookies.get(COOKIE,''))})
            response=redirect('/',303)
            response.delete_cookie(COOKIE,secure=True,httponly=True,samesite='Lax')
            return response
        name=request.form.get('name','').strip()
        pw=request.form.get('pass','')
        now=datetime.utcnow()
        if not name or not pw or len(pw)>512:return page('아이디와 비밀번호를 확인하세요.',400)
        key=name.casefold()
        for prefix,ident,limit in [('user',key,15),('ip',request.remote_addr or '',100)]:
            bucket=prefix+digest(ident)+str(int(time.time()/300))
            attempts=db.studio_limits.find_one_and_update({'_id':bucket},{'$inc':{'n':1},'$set':{'until':now+timedelta(minutes=10)}},upsert=True,return_document=True)
            if attempts['n']>limit:return page('잠시 후 다시 시도하세요.',429)
        if op=='new':
            if not re.fullmatch('[a-zA-Z0-9가-힣_.-]{3,32}',name) or len(pw)<12 or pw!=request.form.get('repeat'):
                return page('아이디는 3~32자, 비밀번호는 12자 이상으로 두 번 똑같이 입력하세요.',400)
            if key==owner.casefold():return page('사용할 수 없는 아이디입니다.',409)
            user=dict(_id=key,uid=secrets.token_hex(16),hash=generate_password_hash(pw,method='pbkdf2:sha256:1000000'))
            try:users.insert_one(user)
            except DuplicateKeyError:return page('사용할 수 없는 아이디입니다.',409)
            uid=user['uid']
        elif op=='in':
            if key==owner.casefold():
                ok=secrets.compare_digest(pw.encode(),password.encode())
                uid='owner'
            else:
                user=users.find_one({'_id':key})
                ok=user and check_password_hash(user['hash'],pw)
                uid=user and user['uid']
            if not ok:return page('로그인 정보를 확인하세요.',401)
        else:return Response(status=400)
        sessions.delete_one({'_id':digest(request.cookies.get(COOKIE,''))})
        token=secrets.token_urlsafe(32)
        sessions.insert_one(dict(_id=digest(token),uid=uid,name=name,until=now+timedelta(days=7)))
        response=redirect('/?signed='+secrets.token_hex(6),303)
        response.set_cookie(COOKIE,token,secure=True,httponly=True,samesite='Lax',max_age=604800)
        return response
    def authenticate():
        if request.method=='POST' and request.headers.get('Origin')!=origin:return Response(status=403)
        if request.path=='/account':return
        session=sessions.find_one({'_id':digest(request.cookies.get(COOKIE,'')),'until':{'$gt':datetime.utcnow()}})
        if not session:
            if request.path in ('/','/index.html') and request.method=='GET':
                if 'signed' in request.args:
                    error='로그인 정보는 맞지만 세션이 만료됐습니다. 다시 로그인하세요.' if request.cookies.get(COOKIE) else '로그인 정보는 맞지만 브라우저가 로그인 쿠키를 보내지 않았습니다. 사이트 쿠키를 허용하고 일반 브라우저에서 다시 시도하세요.'
                    return page(error)
                return page()
            return Response('다시 로그인하세요.',status=401)
        g.uid=session['uid']
        g.name=session['name']
        if request.method=='POST' and request.headers.get('X-Account')!=g.uid:return Response('계정이 변경됐습니다. 새로고침하세요.',status=403)
    return authenticate
