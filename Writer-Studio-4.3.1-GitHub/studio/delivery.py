"""One durable delivery per account, book, episode and destination."""
import os, secrets, threading, time, re
from datetime import datetime, timedelta
from urllib.request import Request,urlopen
import json
from pymongo.errors import DuplicateKeyError
import publisher as pub

DEST={'munpia.com':'문피아','novelpia.com':'노벨피아'}
def now(): return datetime.utcnow()
def connected(db,uid,site):
    return db.publish_users.find_one({'_id':uid+':'+site})
def context():
    req=Request('https://api.browserbase.com/v1/contexts',
        headers={'X-BB-API-Key':os.environ['BROWSERBASE_API_KEY'],'Content-Type':'application/json'},
        data=json.dumps({'projectId':os.environ['BROWSERBASE_PROJECT_ID']}).encode())
    with urlopen(req,timeout=20) as r:return json.load(r)['id']

def discard(ctx):
    try:
        req=Request('https://api.browserbase.com/v1/contexts/'+ctx,method='DELETE',
                    headers={'X-BB-API-Key':os.environ['BROWSERBASE_API_KEY']})
        with urlopen(req,timeout=12):pass
    except Exception:pass

def link(db,uid,p):
    site=p['site']
    if site not in DEST or p.get('consent') is not True:raise ValueError('연동 동의가 필요합니다.')
    if p['op']=='link':
        if not pub.allowed(p['url'],site):raise ValueError('글쓰기 주소 오류')
        ctx=context()
        try:return pub.handle(uid,dict(op='start',site=site,url=p['url'],context=ctx,persist=True))
        except Exception:
            discard(ctx)
            raise
    with pub.lock:
        r=pub.active.get(uid)
        if not r or p.get('key')!=r.key or r.site!=site or not getattr(r,'context',None):raise ValueError('연결을 다시 시작하세요.')
        def check():
            if not pub.allowed(r.page.url,site) or r.page.url!=r.url:raise ValueError('로그인 후 처음 지정한 글쓰기 주소로 돌아가세요.')
            fields(r.page,p['marker'])
        r.pool.submit(check).result(timeout=20)
        previous=connected(db,uid,site)
        r.linked=True
        pub.end(uid,r)
    db.publish_users.replace_one({'_id':uid+':'+site},dict(ctx=r.context,ready=now()+timedelta(seconds=15)),upsert=True)
    if previous:
        db.publish_jobs.update_many(dict(uid=uid,site=site,state='queued',ctx=previous['ctx']),{'$set':{'state':'cancelled'},'$unset':{'text':''}})
        discard(previous['ctx'])
    return {'ok':True}

def fields(page,marker):
    if not marker.strip() or marker not in page.locator('body').inner_text():
        raise ValueError('작품명 확인 실패')
    a=pub.unique_field(page,'input[placeholder*="제목"], input[name*="title" i], input[id*="title" i], input[name*="subject" i]')
    b=pub.unique_field(page,'textarea:not([placeholder*="댓글"]):not([placeholder*="작가"]), [contenteditable=true]')
    if pub.read(a).strip() or pub.read(b).strip() or b.locator('img,video').count():raise ValueError('빈 양식이 아닙니다.')
    return a,b

def button(page):
    opts=page.get_by_role('button',name=re.compile(r'^(회차 등록|등록|발행|연재하기|회차 발행|등록하기|게시하기|연재 등록)$'))
    found=[x for x in opts.all() if x.is_visible() and x.is_enabled()]
    if len(found)!=1:raise ValueError('등록 버튼 확인 실패')
    return found[0]

def request(db,uid,p):
    jobs=db.publish_jobs
    op=p['op']
    if op in ('link','finish'):return link(db,uid,p)
    if op=='unlink':
        site=p['site']
        old=db.publish_users.find_one_and_delete({'_id':uid+':'+site})
        if old:discard(old['ctx'])
        jobs.update_many(dict(uid=uid,site=site,state='queued'),{'$set':{'state':'cancelled'},'$unset':{'text':''}})
        return {}
    if op=='cancel':
        if not jobs.update_one(dict(uid=uid,_id=p['id'],state='queued'),{'$set':{'state':'cancelled'},'$unset':{'text':''}}).matched_count:raise ValueError('이미 처리 중이거나 종료되었습니다.')
        return {}
    book=int(p['book'])
    base=dict(uid=uid,book=book)
    if op=='list':
        result=[]
        for j in jobs.find(base,{'site':1,'title':1,'state':1,'due':1,'note':1,'episode':1}).sort('due',-1):
            j['due']=j['due'].isoformat()+'Z'
            result.append(j)
        return dict(jobs=result,sites=[s for s in DEST if connected(db,uid,s)],
            profiles={x['site']:[x['url'],x['marker']] for x in db.publish_books.find(base)},
            cron=bool(db.publish_clock.find_one({'_id':'cron','at':{'$gte':now()-timedelta(minutes=5)}})))
    if op!='queue' or p.get('confirm') is not True:raise ValueError('발행 확인이 필요합니다.')
    due=datetime.utcfromtimestamp(p['due']/1000) if p.get('due') else now()
    if due>now()+timedelta(days=365):raise ValueError('예약은 1년 이내로 선택하세요.')
    if jobs.count_documents(dict(uid=uid,state='queued'))+len(p['targets'])>50:raise ValueError('대기 중인 연재는 최대 50건입니다.')
    if p.get('due') and (due<=now() or not db.publish_clock.find_one({'_id':'cron','at':{'$gte':now()-timedelta(minutes=5)}})):
        raise ValueError('미래 시간과 예약 작업 연결을 확인하세요.')
    if not p['title'].strip() or not p['text'].strip() or len(p['text'])>300000:raise ValueError('제목과 본문을 확인하세요. 최대 30만 자입니다.')
    if not p['targets'] or not set(p['targets']).issubset(DEST):raise ValueError('연재처를 선택하세요.')
    todo=[]
    for site,(url,marker) in p['targets'].items():
        user=connected(db,uid,site)
        if not user or not marker.strip() or not pub.allowed(url,site):raise ValueError(DEST[site]+' 연결과 작품 정보를 확인하세요.')
        episode=int(p['episode'])
        ident=f'{uid}:{book}:{episode}:{site}'
        todo.append(dict(**base,_id=ident,episode=episode,site=site,url=url,marker=marker.strip(),ctx=user['ctx'],
            title=p['title'].strip(),text=p['text'].replace('\r',''),due=max(due,user['ready']),state='queued',stamp=secrets.token_hex(16)))
    skipped=[]
    for j in todo:
        try:
            jobs.replace_one({'_id':j['_id'],'state':{'$in':['failed','cancelled']}},j,upsert=True)
        except DuplicateKeyError:
            skipped.append(DEST[j['site']]);continue
        db.publish_books.replace_one(dict(**base,site=j['site']),dict(**base,site=j['site'],url=j['url'],marker=j['marker']),upsert=True)
    if not p.get('due') and len(skipped)<len(todo):
        threading.Thread(target=wake,args=(db,[j['_id'] for j in todo],max(j['due'] for j in todo)),daemon=True).start()
    return dict(skipped=skipped)

def wake(db,ids,due):
    time.sleep(max(0,(due-now()).total_seconds()))
    drain(db,ids)

def submit(db,j,room):
    room.start()
    page=room.page
    page.wait_for_load_state('domcontentloaded',timeout=20000)
    page.wait_for_timeout(1400)
    if page.url!=j['url']:raise ValueError('주소 변경 또는 로그인 만료')
    a,b=fields(page,j['marker'])
    a.fill(j['title']);b.fill(j['text'])
    page.wait_for_timeout(750)
    submitter=button(page)
    def verify():
        if (page.url!=j['url'] or j['marker'] not in page.locator('body').inner_text() or
            pub.read(a)!=j['title'] or pub.read(b)!=j['text']):raise ValueError('입력 내용 변경')
    verify()
    if not connected(db,j['uid'],j['site']) or connected(db,j['uid'],j['site'])['ctx']!=j['ctx']:raise ValueError('재연동 필요')
    if not db.publish_jobs.update_one(dict(_id=j['_id'],stamp=j['stamp'],state='running'),{'$set':dict(state='sending')}).matched_count:raise ValueError('요청 만료')
    verify()
    def confirm(dialog):
        if dialog.type=='confirm' and re.fullmatch(r'(?:이 )?(?:회차를 |글을 )?(?:등록|발행|연재|게시)하시겠습니까[?？]',dialog.message.strip()):
            dialog.accept()
        else:dialog.dismiss()
    page.on('dialog',confirm)
    submitter.click(timeout=8000)
    page.wait_for_timeout(3500)
    if (page.url!=j['url'] and pub.allowed(page.url,j['site']) and j['marker'] in page.locator('body').inner_text()
        and page.get_by_role('link',name=j['title'],exact=True).count()==1):
        return 'published','이동한 화면에서 회차 제목 링크 확인'
    return 'unknown','등록 시도 후 결과 미확인 · 플랫폼에서 확인하세요.'

def process(db,ident):
    jobs=db.publish_jobs
    j=jobs.find_one_and_update(dict(_id=ident,state='queued',due={'$lte':now()}),{'$set':dict(state='running',started=now())})
    if not j:return
    ref=dict(_id=ident,stamp=j['stamp'])
    room=pub.Room(j['site'],j['url'])
    room.context=j['ctx']
    room.background=True
    try:
        if (connected(db,j['uid'],j['site']) or {}).get('ctx')!=room.context:raise ValueError('계정 연동 변경')
        if now()-j['due']>timedelta(minutes=30):raise ValueError('예약 시간 30분 경과')
        day=now()
        for key,limit in [(j['uid'],int(os.getenv('DELIVERY_PER_USER','8'))),('all',int(os.getenv('DELIVERY_TOTAL','24')))]:
            record=db.publish_limits.find_one_and_update({'_id':'post-'+key+day.strftime('%Y%m%d')},
                {'$inc':{'n':1},'$set':{'expires':day+timedelta(days=2)}},upsert=True,return_document=True)
            if record['n']>limit:raise ValueError('발행 한도')
        state,note=submit(db,j,room)
    except Exception:
        if jobs.find_one(dict(**ref,state='sending')):state,note='unknown','등록 결과 확인 필요'
        else:state,note='failed','제출 전 중단 · 로그인, 양식, 주소, 연결 한도를 확인하세요.'
    finally:
        room.close()
        room.pool.shutdown(wait=False)
    jobs.update_one(ref,{'$set':dict(state=state,note=note),'$unset':{'text':''}})

def drain(db,ids=None):
    from concurrent.futures import ThreadPoolExecutor
    query={'state':'queued','due':{'$lte':now()}}
    if ids is not None:query['_id']={'$in':ids}
    db.publish_jobs.update_many({'state':{'$in':['running','sending']},'started':{'$lt':now()-timedelta(minutes=15)}},
        {'$set':dict(state='unknown',note='작업 중단 · 사이트 확인 필요'),'$unset':{'text':''}})
    pending=[x['_id'] for x in db.publish_jobs.find(query,{'_id':1}).sort('due',1).limit(8)]
    with ThreadPoolExecutor(max_workers=2) as pool:list(pool.map(lambda i:process(db,i),pending))

if __name__=='__main__':
    import certifi
    from pymongo import MongoClient
    with MongoClient(os.environ['MONGODB_URI'],tls=True,tlsCAFile=certifi.where(),serverSelectionTimeoutMS=8000,w='majority') as client:
        db=client[os.getenv('MONGODB_DB','writer_studio')]
        db.publish_clock.update_one({'_id':'cron'},{'$set':{'at':now()}},upsert=True)
        drain(db)
