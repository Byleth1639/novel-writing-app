"""Offline multilingual E5 inference. No downloads or model code execution at runtime."""
import hashlib
import logging
import os
from pathlib import Path
import sqlite3
import sys
import threading
from contextlib import closing

ROOT=Path(__file__).resolve().parent/'data'
MODEL=ROOT/'e5'
VERSION='e5-small-fp16-761b726-v1'
LOCK=threading.Lock()
_encoder=None
_progress={}

def available():
    return (MODEL/'model_fp16.onnx').is_file() and (MODEL/'tokenizer.json').is_file() and os.getenv('WRITER_E5','1')!='0'

class Encoder:
    def __init__(self):
        sys.path.append(str(ROOT/'ai-lib'))
        import numpy as np
        import onnxruntime as ort
        from tokenizers import Tokenizer
        self.np=np
        options=ort.SessionOptions()
        options.intra_op_num_threads=3
        options.inter_op_num_threads=1
        self.session=ort.InferenceSession(str(MODEL/'model_fp16.onnx'),options,providers=['CPUExecutionProvider'])
        self.tokenizer=Tokenizer.from_file(str(MODEL/'tokenizer.json'))
        self.tokenizer.enable_truncation(max_length=512,stride=32)
        self.tokenizer.enable_padding(pad_id=1,pad_token='<pad>')

    def encode(self,texts,query=False):
        np=self.np
        prefix='query: ' if query else 'passage: '
        encoded=self.tokenizer.encode_batch([prefix+t for t in texts])
        inputs=[(i,window) for i,item in enumerate(encoded) for window in [item,*item.overflowing]]
        result=np.zeros((len(texts),384),dtype=np.float32)
        for start in range(0,len(inputs),8):
            batch=inputs[start:start+8]
            ids=np.asarray([x.ids for _,x in batch],dtype=np.int64)
            mask=np.asarray([x.attention_mask for _,x in batch],dtype=np.int64)
            hidden=self.session.run(None,dict(input_ids=ids,attention_mask=mask,token_type_ids=np.zeros_like(ids)))[0]
            pooled=(hidden*mask[:,:,None].astype('float32')).sum(axis=1)
            for j,(i,_) in enumerate(batch):result[i]+=pooled[j]
        return result/np.maximum(np.linalg.norm(result,axis=1,keepdims=True),1e-12)

def cache_path(db):
    path=db.execute('PRAGMA database_list').fetchone()[2]
    return str(Path(path).with_suffix('.semantic.sqlite')) if path else ':memory:'

def progress(project):
    return _progress.get(project,{})

def rank(db,project,query,docs):
    if not available() or not query.strip() or not docs:return {},'기본 검색'
    global _encoder
    try:
        with LOCK,closing(sqlite3.connect(cache_path(db))) as cache:
            _progress[project]=dict(done=0,total=len(docs))
            try:
                if _encoder is None:_encoder=Encoder()
                return _rank(cache,project,query,docs,_encoder),'E5'
            finally:
                _progress.pop(project,None)
    except Exception as e:
        logging.warning('E5 unavailable (%s)',type(e).__name__)
        return {},'E5 실행 실패 · 기본 검색'

def _rank(cache,project,query,docs,encoder):
    np=encoder.np
    cache.execute('CREATE TABLE IF NOT EXISTS vectors(project INTEGER, key TEXT, vector BLOB, PRIMARY KEY(project,key))')
    keys=[]
    texts={}
    for d,_ in docs:
        text=d['text']
        key=hashlib.sha256((VERSION+text).encode()).hexdigest()
        keys.append(key)
        texts[key]=text
    values={k:np.frombuffer(b,dtype='<f4') for k,b in cache.execute('SELECT key,vector FROM vectors WHERE project=?',(project,)) if len(b)==1536}
    stale=set(values)-texts.keys()
    with cache:
        cache.executemany('DELETE FROM vectors WHERE project=? AND key=?',[(project,k) for k in stale])
    missing=sorted(texts.keys()-values.keys(),key=lambda k:(len(texts[k]),k))
    for start in range(0,len(missing),8):
        chunk=missing[start:start+8]
        matrix=encoder.encode([texts[k] for k in chunk])
        values.update(zip(chunk,matrix))
        with cache:
            cache.executemany('INSERT OR REPLACE INTO vectors VALUES(?,?,?)',
                              [(project,k,values[k].astype('<f4').tobytes()) for k in chunk])
        _progress[project]=dict(done=start+len(chunk),total=len(missing))
    q=encoder.encode([query[:1800]],query=True)[0]
    scores=np.stack([values[k] for k in keys])@q
    return {id(d):round(float(score),5) for (d,_),score in zip(docs,scores)}
