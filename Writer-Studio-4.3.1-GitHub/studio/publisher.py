"""Short-lived isolated browsers. No cookies, credentials or live URLs in MongoDB."""
import json
import os
import secrets
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

lock = threading.RLock()
active = {}
sites = ('munpia.com','novelpia.com')

def allowed(url,site):
    try:
        u=urlsplit(url)
        return (site in sites and u.scheme=='https' and u.port in (None,443)
                and not u.username and not u.password and u.hostname
                and (u.hostname==site or u.hostname.endswith('.'+site)))
    except ValueError:
        return False

def remote(path='',data=None):
    req=Request('https://api.browserbase.com/v1/sessions'+path,
                headers={'X-BB-API-Key':os.environ['BROWSERBASE_API_KEY'],'Content-Type':'application/json'},
                data=None if data is None else json.dumps(data).encode())
    with urlopen(req,timeout=18) as response:
        return json.loads(response.read() or '{}')

def unique_field(page,selector):
    found=[]
    for frame in page.frames:
        if frame!=page.main_frame and frame.url not in ('about:blank','about:srcdoc') and urlsplit(frame.url).hostname!=urlsplit(page.url).hostname:
            continue
        found.extend(x for x in frame.locator(selector).all() if x.is_visible() and x.is_editable())
    if len(found)!=1:raise ValueError('입력칸을 구분하지 못했습니다. 화면에서 해당 칸을 클릭하고 개별 입력하세요.')
    return found[0]

def read(field):
    return field.evaluate("e => e.isContentEditable ? e.innerText : e.value").replace('\r','')

class FreeLimit(ValueError):
    pass

def reserve(db,requested):
    """Reserve session duration across web workers and cron, including in-flight sessions."""
    from datetime import datetime,timedelta
    from urllib.parse import quote
    try:
        project=os.environ['BROWSERBASE_PROJECT_ID']
        req=Request('https://api.browserbase.com/v1/projects/'+quote(project,safe='')+'/usage',
                    headers={'X-BB-API-Key':os.environ['BROWSERBASE_API_KEY']})
        with urlopen(req,timeout=10) as response:
            used=json.load(response)['browserMinutes']
        if type(used)!=int or used<0:raise ValueError()
        # Keep a minute for rounding. Count reservations until the provider has had time to update.
        leases=db.browser_reservations
        leases.update_one({'_id':project},{'$setOnInsert':{'leases':[]}},upsert=True)
        for _ in range(8):
            now=datetime.utcnow()
            old=leases.find_one({'_id':project})['leases']
            live=[x for x in old if x['until']>now]
            seconds=min(requested,(59-used)*60-sum(x['seconds'] for x in live))
            if seconds<60:raise FreeLimit('Browserbase 무료 시간 부족 또는 사용 중입니다. 사용량을 확인하세요.')
            live.append(dict(seconds=seconds,until=now+timedelta(seconds=seconds+120)))
            if leases.update_one({'_id':project,'leases':old},{'$set':{'leases':live}}).matched_count:
                return seconds
    except FreeLimit:raise
    except Exception:pass
    raise FreeLimit('Browserbase 무료 사용량을 확인할 수 없어 연결하지 않았습니다.')

class Room:
    def __init__(self,site,url):
        self.site,self.url=site,url
        self.pool=ThreadPoolExecutor(max_workers=1)
        self.key=secrets.token_hex(20)
        self.ready=None
        self.sent=False
        self.deadline=time.monotonic()+600

    def start(self):
        from playwright.sync_api import sync_playwright
        settings=dict(recordSession=False,logSession=False,viewport=dict(width=1200,height=800))
        if getattr(self,'context',None):
            settings['context']=dict(id=self.context,persist=getattr(self,'persist',False))
        self.seconds=reserve(self.db,120 if getattr(self,'background',False) else 600)
        data=remote('',dict(projectId=os.environ['BROWSERBASE_PROJECT_ID'],proxies=False,timeout=self.seconds,
            browserSettings=settings))
        self.sid=data['id']
        self.pw=sync_playwright().start()
        self.browser=self.pw.chromium.connect_over_cdp(data['connectUrl'],timeout=25000)
        self.page=self.browser.contexts[0].pages[0]
        self.page.set_default_timeout(6000)
        self.page.goto(self.url,wait_until='commit',timeout=20000)
        if getattr(self,'background',False):return
        live=remote('/'+self.sid+'/debug')['debuggerFullscreenUrl']
        if not allowed_live(live):raise ValueError('연재 화면 주소를 확인할 수 없습니다.')
        return dict(live=live,key=self.key)

    def close(self):
        for fn in [lambda:self.browser.close(),lambda:self.pw.stop(),
                   lambda:remote('/'+self.sid,dict(projectId=os.environ['BROWSERBASE_PROJECT_ID'],status='REQUEST_RELEASE'))]:
            try:fn()
            except Exception:pass

        if getattr(self,'persist',False) and not getattr(self,'linked',False):
            from delivery import discard
            discard(self.context)

    def execute(self,p):
        page=self.page
        op=p['op']
        if op=='return':
            self.ready=None
            page.goto(self.url,wait_until='commit',timeout=20000)
            return dict(message='글쓰기 화면을 다시 열었습니다.')
        if not allowed(page.url,self.site):
            raise ValueError('해당 플랫폼에 로그인하고 글쓰기 페이지로 이동하세요.')
        marker=p['marker'].strip()
        title=p['title'].strip()
        text=p['text'].replace('\r','')
        if not marker or not title or not text.strip() or marker not in page.locator('body').inner_text():
            raise ValueError('작품명과 화면이 일치하지 않거나 원고가 비어 있습니다.')
        if op=='fill':
            self.ready=None
            a=unique_field(page,'input[placeholder*="제목"], input[name*="title" i], input[id*="title" i], input[name*="subject" i]')
            b=unique_field(page,'textarea:not([placeholder*="댓글"]):not([placeholder*="작가"]), [contenteditable=true]')
            if read(a).strip() or read(b).strip() or b.locator('img,video').count():
                raise ValueError('기존 내용이 있어 자동 입력하지 않았습니다.')
            a.fill(title)
            b.fill(text)
            if read(a)!=title or read(b)!=text:raise ValueError('입력 결과가 달라 자동 등록을 중단했습니다.')
            self.ready=(page.url,marker,title,text,a,b)
            return dict(message='입력 완료 · 화면에서 계정, 작품, 문단을 확인하세요.',ready=True)
        if op in ('title','body'):
            self.ready=None
            field=unique_field(page,'input[type=text]:focus,input:not([type]):focus,textarea:focus,[contenteditable=true]:focus')
            if read(field).strip() or field.locator('img,video').count():raise ValueError('빈 입력칸을 선택하세요.')
            field.fill(title if op=='title' else text)
            return dict(message='입력했습니다. 등록은 아래 연재 화면에서 진행하세요.')
        if op!='submit' or p.get('confirm') is not True or self.sent or not self.ready:
            raise ValueError('자동 입력 후 한 번만 등록할 수 있습니다.')
        url,m,t,v,a,b=self.ready
        if (page.url,marker,title,text)!=(url,m,t,v) or read(a)!=title or read(b)!=text:
            raise ValueError('화면 또는 입력한 원고가 변경되어 중단했습니다.')
        import re
        buttons=[x for x in page.get_by_role('button',name=re.compile(r'^(회차 등록|등록|발행|연재하기|회차 발행|등록하기|게시하기)$')).all() if x.is_visible() and x.is_enabled()]
        if len(buttons)!=1:raise ValueError('등록 버튼을 구분하지 못했습니다. 아래 화면에서 직접 등록하세요.')
        self.sent=True
        page.once('dialog',lambda dialog:dialog.dismiss())
        buttons[0].click(timeout=5000,no_wait_after=True)
        return dict(message='등록 버튼을 눌렀습니다. 최종 등록 여부를 아래 화면에서 확인하세요. 추가 확인창이 닫혔다면 사이트에서 직접 등록하세요.')

def allowed_live(url):
    u=urlsplit(url)
    return u.scheme=='https' and u.hostname and (u.hostname=='browserbase.com' or u.hostname.endswith('.browserbase.com'))

def end(uid,room):
    with lock:
        if active.get(uid) is room:
            active.pop(uid)
            room.pool.submit(room.close)
            room.pool.shutdown(wait=False)

def handle(uid,p,db=None):
    op=p.get('op')
    with lock:
        room=active.get(uid)
        if op=='start':
            if not all(os.getenv(k) for k in ('BROWSERBASE_PROJECT_ID','BROWSERBASE_API_KEY')):
                raise ValueError('운영자가 Render에 Browserbase 설정을 추가해야 합니다.')
            if not allowed(p['url'],p['site']):raise ValueError('플랫폼 글쓰기 주소를 확인하세요.')
            if room or len(active)>=int(os.getenv('PUBLISH_SLOTS','1')):raise ValueError('연재 브라우저가 사용 중입니다. 최대 10분 뒤 다시 시도하세요.')
            room=Room(p['site'],p['url'])
            room.db=db
            room.context=p.get('context')
            room.persist=p.get('persist',False)
            active[uid]=room
            timer=threading.Timer(600,end,args=(uid,room))
            timer.daemon=True
            timer.start()
            job=room.pool.submit(room.start)
        else:
            if not room or p.get('key')!=room.key:raise ValueError('연재 연결이 만료되었습니다.')
            if op=='close':
                end(uid,room)
                return {}
            job=room.pool.submit(room.execute,p)
    try:return job.result(timeout=85)
    except Exception as exc:
        if op=='start':end(uid,room)
        if isinstance(exc,FreeLimit):raise
        if isinstance(exc,ValueError) and op!='start':raise
        raise ValueError('연재 연결 또는 양식 처리 실패. 중복 등록을 피하려면 사이트에서 결과부터 확인하세요.') from None
