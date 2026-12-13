"""Evaluate immutable evidence. A relative improvement cannot waive a release gate."""
from lab import *
from PIL import Image
cfg=config()
scenes={'S%02d'%k for k in range(1,15)}
axes=cfg['weights']
def need(ok,reason):
    if not ok: raise ValueError(reason)
def observation(out):
    manifest=read(out/'manifest.json')
    for k,h in manifest.items():
        f=out/k
        need(Path(k).name==k and not f.is_symlink() and f.is_file() and digest(f)==h,'corrupt evidence '+k)
    required={'trace.json','screens.json','vitality.json','rest.json','story.json','film.mp4','film.json','source.json',
              'tests.log','replay.log','star.html','studio.html','perf.json','browser.json','render.log'}
    required.update(f'trace-{n}.jsonl' for n in scenes-{'S12','S14'})
    required.update('f%03d.png'%n for n in [24,32,34,36,81,85,89,93,129,133,138,144,247,281,300])
    if 'cable.json' in manifest:need(read(out/'cable.json')['geometry'] is True,'cable mismatch')
    need(required<=manifest.keys(),'missing evidence '+str(sorted(required-manifest.keys())))
    src=read(out/'source.json')
    t=read(out/'trace.json')
    need(all(src['web/'+k]==v for k,v in t['sources'].items()),'trace and source identities differ')
    need(t['evaluatorSHA256']==digest(HERE/'trace.cjs'),'wrong test version')
    scenarios=t['scenarios']
    need(set(scenarios)==scenes-{'S12','S14'},'scenario set changed')
    for k,s in scenarios.items():
        need(s['checks'] and s['pass']==all(b is True for b in s['checks'].values()),k+' invalid checks')
    screens=read(out/'screens.json')
    need(len(read(out/'film.json'))==357 and (out/'film.mp4').stat().st_size>8192,'missing continuous evidence')
    valid=True
    for name,size in [('startup',(960,720)),('phone',(390,844)),('small',(320,240)),('sleep',(640,540))]:
        need(name+'.png' in manifest,'missing '+name)
        with Image.open(out/(name+'.png')) as image:
            valid &= image.size==size and screens[name]['pass_pixels']
            image.verify()
    scenarios['S12']=dict(pass_pixels=valid,**{'pass':valid},scope='EGL raster dimensions and contrast. Browser layout tested separately.')
    tests=(out/'tests.log').read_text()
    nums={k:int(n) for k,n in re.findall(r'(tests|pass|fail|cancelled|skipped|todo)\s+(\d+)',tests)}
    replay=(out/'replay.log').read_text()
    reg=nums.get('pass',0)>=cfg['min_tests'] and nums['pass']==nums.get('tests') and all(nums.get(k)==0 for k in ('fail','skipped','cancelled','todo')) and all(c+' ' in replay for c in ['ink','chestnut']) and replay.count('收爪坐好')==2
    if 'exit.json' in manifest:reg=reg and read(out/'exit.json')==dict(tests=0,replay=0)
    scenarios['S14']={'pass':reg,'tests':nums}
    ext={x:read(out/(x+'.json')) for x in ['vitality','rest','story']}
    gates={k:s['pass'] for k,s in scenarios.items()}
    for key,d in ext.items():
        need(d['checks'] and all(type(v)==bool for v in d['checks'].values()),key+' incomplete')
        if key=='story':gates['story']=all(d['checks'].values())
        else:gates.update(d['checks'])
    need(set(gates)==scenes|{'story','earTiming','blinkTiming','sleepEars','lids','breath','spin','exit','gaze'},'gate list changed')
    web=read(out/'browser.json')
    if web['status']=='pass':
        need(web['checks'] and all(v is True for v in web['checks'].values()) and any(p.endswith('.webm') for p in web['evidence']) and all(p in manifest for p in web['evidence']),'web evidence missing')
        for p in ['star.html','studio.html']:need(web['metrics'][p+'SHA256']==manifest[p],'wrong web version')
    limits=['EGL 离屏渲染和逻辑回放无法验证桌面输入权限、置顶窗口、真实显示延迟、硬件 GPU、八小时稳定性及付费意愿。']
    if web['status']!='pass':limits.append('浏览器 '+web['status']+' · '+web.get('reason','检查未通过'))
    perf=read(out/'perf.json')
    need(len(perf['trials'])==3 and all(len(t['readback_times_s'])==100 for t in perf['trials']),'performance data incomplete')
    return dict(source=fingerprint(src),gates=gates,failed=[k for k,v in gates.items() if not v],
                perf=perf['median'],conditions=perf['conditions'],browser=web['status'],limitations=limits,
                measurements={x:d['metrics'] for x,d in ext.items()},scenarios=scenarios,manifest=digest(out/'manifest.json'))
def perf_compare(a,b,paired=None):
    if a['conditions']!=b['conditions']:return {'incomparable':True}
    if paired:
        need(paired['order']==list('ABBAAB'),'pair order')
        need({**paired['conditions'],'trials':3}==a['conditions'],'pair settings')
        x,y=paired['median']['A'],paired['median']['B']
    else:x,y=a['perf'],b['perf']
    return {k:round(y[k]/x[k]-1,5) for k in cfg['max_relative_regression']}
def slow(delta):
    return [k for k,v in delta.items() if k=='incomparable' or (-v if k=='readback_fps' else v)>cfg['max_relative_regression'][k]]
def ratings(out,obs):
    score={k:None for k in axes};score['total']=None
    if not (out/'review.json').is_file():return score,False,False
    rev=read(out/'review.json')
    need(rev['manifest']==obs['manifest'],'review does not match evidence')
    evidence=read(out/'manifest.json')
    for dim,v in rev.get('ratings',{}).items():
        refs=v['refs']
        need(dim in axes and v['reason'].strip() and refs and all(f in evidence for f in refs),'unreferenced score')
        need(type(v['score']) in (int,float) and 0<=v['score']<=100,'invalid score')
        if dim=='visual':need(any(f.endswith('.png') for f in refs),'image required')
        if dim=='animation':need('film.mp4' in refs and 'film.json' in refs,'temporal evidence required')
        if dim=='performance':need('perf.json' in refs,'performance evidence required')
        score[dim]=v['score']
    if all(score[k]!=None for k in axes):score['total']=round(sum(axes[k]*score[k] for k in axes)/100,2)
    signed=rev.get('human_approval') is True and isinstance(rev.get('reviewer'),str) and bool(rev['reviewer'].strip()) and rev.get('kind')=='human'
    return score,signed,rev.get('critical',False)
def select(obs,objective):
    return next((x for x in sorted(read(HERE/'backlog.json'),key=lambda x:x['order'])
                 if (objective in ('improve_pet_vitality',x['id']) or (objective=='staged' and x['id'] in ('tracking','rest','story'))) and set(x['when'])&set(obs['failed'])),None)
def decide(a,b,delta,score,human,critical,device=False):
    regress=sorted(set(b['failed'])-set(a['failed']))
    gains=sorted(set(a['failed'])-set(b['failed']))
    if not b['gates']['S14'] or b['browser']=='fail':return 'repair',False
    if regress or slow(delta) or critical:return 'reject',False
    if b['failed']:return ('continue' if gains else 'stagnant'),False
    if b['browser']!='pass' or not (human and device) or score['total'] is None:return 'unverified',False
    if not gains and a['source']==b['source']:return 'no_change',False
    return ('target' if score['total']>=cfg['target_score'] else 'accepted'),True
