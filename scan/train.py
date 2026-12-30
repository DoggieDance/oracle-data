# Learns the projection: directions where cards differ a lot but one card under bad light / wrong corners differs little.
import numpy as np, json, scipy.linalg as sl, sys, struct
o='cache/scan/'; m=json.load(open(o+'sample.json')); D=m['DIM']; A=m['N_AUG']; S=np.array(m['sample'])
X=np.fromfile(o+'clean.f32',np.float32).reshape(-1,D); G=np.fromfile(o+'aug.f32',np.float32).reshape(len(S),A,D)
tr=np.arange(len(S))%4!=0; te=~tr
mean=X.mean(0)
d=(G[tr]-X[S[tr]][:,None,:]).reshape(-1,D).astype(np.float64)
Sw=d.T@d/len(d); Xc=(X-mean).astype(np.float64); St=Xc.T@Xc/len(X)
print('n',len(X),'train',tr.sum())
# test set = nasty held-out shots
Q=G[te].reshape(-1,D); truth=np.repeat(S[te],A)
def evalu(P,mu,quant=True):
    a=(X-mu)@P.T; a/=np.linalg.norm(a,axis=1,keepdims=True)+1e-9
    if quant:
        sc=127/ (np.abs(a).max()); a=np.round(a*sc)/sc
    q=(Q-mu)@P.T; q/=np.linalg.norm(q,axis=1,keepdims=True)+1e-9
    r1=0; ts=[]; ns=[]
    for i in range(0,len(q),2000):
        s=q[i:i+2000]@a.T.astype(np.float32); t=truth[i:i+2000]; ix=np.arange(len(t)); true=s[ix,t].copy(); best=s.argmax(1); s[ix,t]=-9; r1+=(true>s.max(1)).sum(); ts.append(true); ns.append(s.max(1))
    ts=np.concatenate(ts); ns=np.concatenate(ns); return r1/len(q), ts, ns
for lam in (0.02,0.1):
    w,V=sl.eigh(St, Sw+lam*np.trace(Sw)/D*np.eye(D)); V=V[:,::-1]; w=w[::-1]
    for dims in (64,96,128,192):
        P=V[:,:dims].T.astype(np.float32); r,ts,ns=evalu(P,mean)
        print('lam',lam,'dims',dims,'top1 %.4f'%r,'true pct1/5/50 %.2f %.2f %.2f'%tuple(np.percentile(ts,[1,5,50])),'runner-up pct50/99 %.2f %.2f'%tuple(np.percentile(ns,[50,99])))
P=V[:,:256].T.astype(np.float32); P.tofile(o+"P.f32"); mean.astype(np.float32).tofile(o+"mean.f32")
