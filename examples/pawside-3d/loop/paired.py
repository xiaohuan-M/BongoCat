"""Counterbalance order when a throughput gate trips. Preserve every observation."""
from pathlib import Path
import sys,statistics
from capture import capture
from lab import config,read,write
def paired(roots,out):
    plan=['A','B','B','A','A','B']
    trials={k:[] for k in 'AB'}
    conditions=None
    for n,k in enumerate(plan):
        folder=out/(str(n)+k)
        folder.mkdir(parents=True,exist_ok=False)
        capture(roots[k],folder,True)
        perf=read(folder/'perf.json')
        if conditions and conditions!=perf['conditions']: raise ValueError('different environments')
        conditions=perf['conditions']
        trials[k].append(perf['trials'][0])
    med={k:{m:statistics.median(t[m] for t in group) for m in group[0] if m!='readback_times_s'} for k,group in trials.items()}
    write(out/'pairs.json',dict(conditions=conditions,order=plan,median=med))
if __name__=='__main__':
    a,b,out=[Path(p).resolve() for p in sys.argv[1:]]
    paired({'A':a,'B':b},out)
