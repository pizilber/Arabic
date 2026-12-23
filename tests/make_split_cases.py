import sys, json, numpy as np, re, os
sys.path.insert(0,'.'); import speech
rng=np.random.default_rng(33); W=json.load(open('../docs/data/week1.json')); bare=lambda s: re.sub(r'[\u064B-\u0652\u0670]','',s)
t=lambda c: c.get('t') or bare(c['ar'])
batches=[]
for d in W['days']:
    batches.append(('s',[t(x) for x in d['s']],'ar')); w=d['drill']+[f for s in d['s'] for f in s['f']]
    for i in range(0,len(w),10): batches.append(('w',[t(x) for x in w[i:i+10]],'ar'))
    batches.append(('h',[x['he'] for x in d['s']],'he'))
for p in W['story']['p']: batches.append(('p',[t(x) for x in p['s']],'ar'))
os.makedirs('cases',exist_ok=True); meta=[]
def build(texts,lang,gap,room):
    out=[np.zeros(int(24000*rng.uniform(.1,.5)))]; truth=[]
    for i,x in enumerate(texts):
        y=speech.say(x,lang)*rng.uniform(.5,1.2); y=np.trim_zeros(np.where(np.abs(y)<2e-4,0,y)); n=sum(map(len,out)); truth.append([n,n+len(y)]); out.append(y)
        out.append(np.zeros(int(24000*(gap(i) if i<len(texts)-1 else .4))))
    z=np.concatenate(out).astype(np.float32); return z+rng.standard_normal(len(z)).astype(np.float32)*room, truth
for k,(kind,tx,lang) in enumerate(batches):
    z,tr=build(tx,lang,lambda i: rng.uniform(.8,1.8),10**rng.uniform(-4.2,-2.9)); z.astype('<f4').tofile(f'cases/ok{k}.f32'); meta.append(dict(f=f'ok{k}',kind=kind,n=len(tx),letters=[len(re.sub(r'[^\u0590-\u05FF\u0621-\u064A]','',x)) for x in tx],truth=tr,expect=True))
    if k%3==0 and len(tx)>2:
        bad=int(rng.integers(0,len(tx)-1)); z,tr=build(tx,lang,lambda i: .22 if i==bad else rng.uniform(.8,1.8),1e-4); z.astype('<f4').tofile(f'cases/merge{k}.f32'); meta.append(dict(f=f'merge{k}',kind=kind,n=len(tx),letters=meta[-1]['letters'],truth=tr,expect=False))
        drop=int(rng.integers(0,len(tx))); z,tr=build([x for i,x in enumerate(tx) if i!=drop],lang,lambda i: rng.uniform(.8,1.8),1e-4); z.astype('<f4').tofile(f'cases/drop{k}.f32'); meta.append(dict(f=f'drop{k}',kind=kind,n=len(tx),letters=meta[-1]['letters'],truth=tr,expect=False))
json.dump(meta,open('cases/meta.json','w')); print(len(meta),'cases')
