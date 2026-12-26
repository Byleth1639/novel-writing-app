"""GroqCloud chat completions. Never retry with a different provider."""
import json
import time
import os
import urllib.error
import urllib.request

MODEL = 'openai/gpt-oss-120b'


_limits = {}

def capture_limits(headers):
    global _limits
    if not headers:
        return
    snapshot = {}
    for field in ('requests','tokens'):
        left=headers.get('x-ratelimit-remaining-'+field)
        limit=headers.get('x-ratelimit-limit-'+field)
        if left and limit and left.isdigit() and limit.isdigit():
            snapshot[field]=[int(left),int(limit)]
    if snapshot:
        _limits=dict(snapshot,at=int(time.time()))

def limits():
    return _limits if key() else {}

def key():
    return os.getenv('GROQ_API_KEY', '').strip()


def generate(task, schema):
    if not key():
        raise ValueError('Render 환경 변수 GROQ_API_KEY를 확인하세요.')
    payload = dict(model=MODEL, reasoning_effort='low', max_completion_tokens=2200,
                   messages=[dict(role='system',content=task['instructions']),
                             dict(role='user',content=task['input'])],
                   response_format=dict(type='json_schema',json_schema={k:schema[k] for k in ('name','strict','schema')}))
    request = urllib.request.Request('https://api.groq.com/openai/v1/chat/completions',
            json.dumps(payload).encode(), {'Authorization':'Bearer '+key(),'Content-Type':'application/json',
                                          'User-Agent':'WriterStudio/1.0'})
    try:
        with urllib.request.urlopen(request,timeout=90) as stream:
            capture_limits(getattr(stream,'headers',None))
            res=json.load(stream)
        choice=res['choices'][0]
        if choice.get('finish_reason')=='length':
            raise ValueError('Groq 응답이 잘렸습니다. 요청을 더 짧게 작성하세요.')
        raw=choice['message']['content']
        usage=res.get('usage',{})
        return raw,dict(input_tokens=usage.get('prompt_tokens',0),output_tokens=usage.get('completion_tokens',0))
    except urllib.error.HTTPError as e:
        capture_limits(e.headers)
        hint={401:'GROQ_API_KEY를 확인하세요.',403:'Groq 프로젝트의 모델 권한을 확인하세요.',
              413:'입력이 너무 깁니다. 짧은 구간을 선택하세요.',
              429:'사용 한도에 도달했습니다. Groq Limits에서 한도를 확인하고 나중에 이어서 실행하세요.',
              400:'모델 설정 또는 응답 형식을 확인하세요.'}.get(e.code,'잠시 후 다시 시도하세요.')
        raise ValueError('Groq HTTP '+str(e.code)+' · '+hint) from None
    except (OSError,KeyError,IndexError,TypeError,json.JSONDecodeError):
        raise ValueError('Groq 연결 또는 응답 오류입니다. 잠시 후 다시 시도하세요.') from None
