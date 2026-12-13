#!/usr/bin/env python3
"""Local, bounded observe -> patch -> render -> verify loop. No remote or LLM adapter is enabled."""
import argparse, contextlib, datetime, math
from verify import *
HOME=ROOT/'artifacts/loop-runs'
def src_id(src):
    h=read(ROOT/'docs/loop-engineering/provenance.json')
    for name,f in members(src):
        data=f.read_bytes()
        if hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()!=h['files'][name]:return None
    return h['source']
def desktop_status(out, source):
    """Describe evidence for each desktop separately, never infer it from local tests.

    observation() has already verified the sealed manifest before summary calls us.
    """
    both = lambda status: dict(windows=status, macos=status)
    record = out / 'device.json'
    if not record.is_file():
        return both('missing')
    manifest = read(out / 'manifest.json')
    if record.name not in manifest:
        return both('unsealed')
    try:
        dev = read(record)
    except (OSError, ValueError):
        return both('unverified')
    if (not isinstance(dev, dict) or dev.get('source') != source
            or dev.get('signed_off') is not True or not isinstance(dev.get('reviewer'), str)
            or not dev['reviewer'].strip()):
        return both('unverified')

    def platform_status(platform):
        run = dev.get(platform)
        if run is None:
            return 'missing'
        if not isinstance(run, dict):
            return 'unverified'
        if run.get('ok') is False:
            return 'failed'
        hours = run.get('hours')
        refs = run.get('refs')
        if (run.get('ok') is not True or type(hours) not in (int, float)
                or not 0 <= hours < math.inf or not isinstance(refs, list) or not refs
                or not all(isinstance(ref, str) and ref in manifest and re.fullmatch(
                    platform + r'-[a-zA-Z0-9_-]{1,64}\.(csv|json|png|mp4|txt)', ref)
                           for ref in refs)):
            return 'unverified'
        return 'attested' if hours >= 8 else 'incomplete'

    return {p: platform_status(p) for p in ('windows', 'macos')}

def summary(before,after,folder,task,i,objective,source=None,base_source=None):
    a,b=observation(before),observation(after)
    need(all(a['conditions'][k]==b['conditions'][k] for k in ('script','sink')),'renderer changed')
    for p,d in ((base_source,a),(source,b)):
        if p:need(fingerprint(identity(p))==d['source'],'source snapshot mismatch')
    delta=perf_compare(a,b); paired=None
    pair=folder/'recheck/pairs.json'
    if pair.is_file():
        paired=read(pair)
        for j,letter in enumerate('ABBAAB'):
            v=read(pair.parent/(str(j)+letter)/'perf.json')
            need(v['conditions']==paired['conditions'],'retest settings changed')
        import statistics as st
        for k in 'AB':
            vals=[read(pair.parent/(str(j)+l)/'perf.json')['trials'][0] for j,l in enumerate('ABBAAB') if k==l]
            for metric in paired['median'][k]:need(st.median(v[metric] for v in vals)==paired['median'][k][metric],'retest mismatch')
    adjudicated=perf_compare(a,b,paired)
    score,human,critical=ratings(after,b)
    desktop = desktop_status(after, b['source'])
    device = all(status == 'attested' for status in desktop.values())
    decision,passed=decide(a,b,adjudicated,score,human,critical,device)
    gains=sorted(set(a['failed'])-set(b['failed']));losses=sorted(set(b['failed'])-set(a['failed']))
    # A paired run permits diagnosis, never silent erasure of a previous performance failure.
    if slow(delta) and not slow(adjudicated) and decision in ['target','accepted']:
        decision,passed='unverified',False
    nxt=select(b,objective)
    if decision in ('repair','reject'):next_tasks=['隔离候选，复查回归项和配对性能，再重跑同一组门禁。']
    elif nxt:next_tasks=[nxt['goal']]
    else:next_tasks=['在配置好 Chromium 的测试机执行浏览器检查和双平台桌面验收，随后独立复核证据。']
    scope=task.get('when',[]) if task else []
    report=dict(iteration=i,objective=objective,task=task,baseline_commit=src_id(base_source) if base_source else None,
        candidate_commit=src_id(source) if source else None,baseline_snapshot=a['source'],candidate_snapshot=b['source'],
        issues_found=a['failed'],changes=diff(base_source,source,folder/'changes.patch') if base_source and source else [],
        acceptance=scope,improved=gains,regressed=losses,remaining=b['failed'],
        evaluation=score,desktop_evidence=desktop,hard_gates_passed=passed,regression_tests_passed=b['gates']['S14'],
        local_gates_passed=not b['failed'] and not slow(delta) and not slow(adjudicated),performance_delta=delta,retest=paired,
        perf_flags=slow(adjudicated),before=a,after=b,evidence=[os.path.relpath(p,folder) for p in (before,after)],
        limitations=b['limitations'],decision=decision,next_tasks=next_tasks,
        lessons=['只比较同一场景和固定规则。保留首次异常与复验。','已改善 '+', '.join(gains) if gains else '未证明新收益，保留旧版。'])
    write(folder/'report.json',report)
    def labels(xs):return '、'.join(xs) or '无'
    lines=[f'# 第 {i} 轮 · '+(task['goal'] if task else '只评测'),'',f"**{decision}**　综合评分 {score['total'] if score['total'] is not None else '未给分'}",
      '',f"目标为 {objective}。基线 {a['source'][:12]}，候选 {b['source'][:12]}。两者是本地快照指纹。",'',
      '发现的问题为 '+labels(a['failed'])+'。',task['plan'] if task else '保持产品文件不变。','本轮目标检查为 '+labels(scope)+'。门槛见同目录 JSON 和冻结脚本。',
      '实际变更为 '+labels(report['changes'])+'。','', '## 逐项结果','', '| 检查 | 基线 | 候选 |','|---|---|---|']
    for k in sorted(b['gates']):lines.append(f"| {k} | "+' | '.join('通过' if d['gates'][k] else '失败' for d in (a,b))+' |')
    status_zh = {'missing': '缺少记录', 'unsealed': '未封存', 'unverified': '证据无效',
                 'failed': '未通过', 'incomplete': '不足 8 小时', 'attested': '已人工签认'}
    lines += ['', '## 验收范围', '',
              '本地回归是合成输入，不代表浏览器运行、系统输入或硬件性能。',
              f"浏览器：{b['browser']}；Windows：{status_zh[desktop['windows']]}；macOS：{status_zh[desktop['macos']]}。"]
    lines+=['','## 同条件离屏测量','','| 指标 | 基线 | 候选 |','|---|---:|---:|']
    for k in a['perf']:lines.append(f"| {k} | {a['perf'][k]} | {b['perf'][k]} |")
    lines+=['','试验为 384×320，4× MSAA，4 线程 Mesa，3 组各 100 帧，帧间隔去前 10 帧。CPU 含启动，RSS 为两进程采样和。显示帧率与硬件 GPU 未测。','初测超界项为 '+labels(slow(delta))+'。']
    if paired:lines+=['复测 ABBAAB 后超界项为 '+labels(slow(adjudicated))+'。数值及原始分组见 recheck/pairs.json。']
    for role,p in zip(['基线','候选'],report['evidence']):
        lines+=['',f'[{role}影片]({p}/film.mp4) · [轨迹]({p}/trace.json) · [动作]({p}/vitality.json) · [待机]({p}/rest.json) · [互动]({p}/story.json) · [性能]({p}/perf.json) · [回归]({p}/tests.log)',
                '',f'![{role}落星]({p}/f034.png)']
    lines+=['','## 决策与后续','',*report['lessons'],'仍未达标的检查为 '+labels(b['failed'])+'。',*b['limitations'],*next_tasks]
    (folder/'report.md').write_text('\n'.join(lines)+'\n')
    return report

def budget(job,state):
    if time.time()>=state['deadline']:raise TimeoutError('time_limit')
    need(0<=state['iterations']<=cfg['max_iterations'] and 1<=state['iteration']<=state['iterations']+1,'iteration budget')
    need(state.get('cost',0)==state.get('calls',0)==0,'external budget')
    need(re.fullmatch(r'baseline|round-0[1-5]',state['current']),'invalid prior folder')
    need(state['deadline']-state.get('started',time.time())<=cfg['max_wall_seconds']+.01,'extended budget')
    if sum(f.stat().st_size for f in job.rglob('*') if f.is_file())>cfg['max_output_MiB']*1048576:raise TimeoutError('artifact_limit')
    need(contract()==state['contract'],'frozen harness changed')
def stage(job,state,label):
    state['stage']=label;write(job/'state.json',state)
    with (job/'events.jsonl').open('a') as fp:fp.write(json.dumps([time.time(),state['iteration'],label])+'\n')
def folder_for(old):
    if old.exists():
        moved=old.with_name(old.name+'-partial-'+uuid.uuid4().hex[:6])
        old.rename(moved)
    return old
def assess(job,state,folder):
    src=folder/'source';out=folder/'evidence'
    if (out/'manifest.json').exists():
        obs=observation(out);need(fingerprint(identity(src))==obs['source'],'source changed');return obs
    while True:
        budget(job,state)
        stage(job,state,'build_run_capture')
        try:
            run(src,folder_for(out),state['deadline'],state['browser'])
            budget(job,state)
            return observation(out)
        except (RuntimeError,ValueError,OSError,sp.SubprocessError) as e:
            state['failures'].append([folder.name,str(e)[:220]])
            stage(job,state,'run_failed')
            if sum(f[0]==folder.name for f in state['failures'])>cfg['max_retries_per_task']:raise
def drive(job,s):
    if s.get('terminal'):
        need(contract()==s['contract'],'frozen harness changed')
        need((job/'baseline/evidence/manifest.json').exists(),'missing evidence')
        for folder in [job/'baseline',*sorted(job.glob('round-[0-9][0-9]'))]:
            if s['terminal']=='review_required' and not (folder/'source.json').exists():continue
            obs=observation(folder/'evidence')
            need(fingerprint(identity(folder/'source'))==obs['source'],'source changed')
            if (folder/'report.json').exists():
                report=read(folder/'report.json')
                if report['evidence'][-1]=='attested':
                    obs=observation(folder/'attested')
                    need(obs['source']==fingerprint(identity(folder/'source')),'attestation source changed')
                need(report['after']['manifest']==obs['manifest'],'manifest changed')
        return s['terminal']
    budget(job,s)
    baseline=job/'baseline'
    if not (baseline/'source.json').exists():
        stage(job,s,'observe')
        write(baseline/'source.json',snap(Path(s['root']),folder_for(baseline/'source')))
    need(identity(baseline/'source')==read(baseline/'source.json'),'snapshot changed')
    obs=assess(job,s,baseline)
    if not s['iterations']:
        summary(baseline/'evidence',baseline/'evidence',baseline,None,0,s['objective'],baseline/'source',baseline/'source')
        return 'evaluation_only'
    while s['iteration']<=s['iterations']:
        budget(job,s)
        i=s['iteration'];prev=job/s['current'];folder=job/('round-%02d'%i)
        obs=observation(prev/'evidence');task=select(obs,s['objective'])
        stage(job,s,'diagnose_plan')
        if not task:
            write(job/'next.json',dict(objective=s['objective'],remaining=obs['failed'],limitations=obs['limitations'],
                   reason='no_applicable_recipe',source=obs['source']))
            if not (prev/'report.json').exists():summary(prev/'evidence',prev/'evidence',prev,None,0,s['objective'],prev/'source',prev/'source')
            return 'platform_or_review_required' if not obs['failed'] else 'no_applicable_recipe'
        folder.mkdir(exist_ok=True)
        write(folder/'plan.json',dict(task=task,issues=obs['failed'],source=obs['source'],criteria=s['contract']))
        stage(job,s,'implement')
        try:
            if not (folder/'source.json').exists():
                implement(task,prev/'source',folder_for(folder/'source'))
                write(folder/'source.json',identity(folder/'source'))
            need(identity(folder/'source')==read(folder/'source.json'),'candidate changed')
        except ValueError as e:
            write(folder/'request.json',dict(reason=str(e),mode='offline_developer_review',files=task['files']))
            return 'review_required'
        current=assess(job,s,folder)
        stage(job,s,'verify')
        if slow(perf_compare(obs,current)) and not (folder/'recheck/pairs.json').exists():
            stage(job,s,'paired_recheck')
            bounded([sys.executable,HERE/'paired.py',prev/'source',folder/'source',folder_for(folder/'recheck')],ROOT,folder/'retry.log',s['deadline'])
            budget(job,s)
        r=summary(prev/'evidence',folder/'evidence',folder,task,i,s['objective'],folder/'source',prev/'source')
        stage(job,s,'decide')
        if r['hard_gates_passed']:s['best_verified']=folder.name
        if r['decision'] in ('reject','repair'):
            write(folder/'request.json',dict(reason=r['decision'],remaining=r['remaining'],regressed=r['regressed'],
                   perf_flags=r['perf_flags'],keep=prev.name,action='developer repair from previous snapshot'))
            return r['decision']
        s['stale']=0 if r['improved'] else s['stale']+1
        if r['decision'] in ('target','unverified','accepted','no_change'):return r['decision']
        if s['stale']>=cfg['stagnation_patience']:return 'stagnation'
        s['current']=folder.name;s['iteration']+=1
        stage(job,s,'learn_next')
    return 'iteration_limit'
def main():
    p=argparse.ArgumentParser()
    p.add_argument('mode',choices=['run','eval','resume','history','compare','review'])
    p.add_argument('paths',nargs='*',type=Path)
    p.add_argument('--source',type=Path,default=ROOT)
    p.add_argument('--objective',choices=['improve_pet_vitality','staged','vitality','tracking','rest','story'],default=cfg['objective'])
    p.add_argument('--iterations',type=int,choices=range(1,cfg['max_iterations']+1),default=cfg['max_iterations'])
    p.add_argument('--browser',action='store_true')
    args=p.parse_args()
    if args.mode=='history':
        for f in sorted(HOME.glob('**/report.json')):
            r=read(f);print(f.relative_to(HOME),r['decision'],r['candidate_snapshot'][:12],r['remaining'])
        return
    if args.mode=='compare':
        need(len(args.paths)==2 and all(HOME in f.resolve().parents for f in args.paths),'expected two local evidence paths')
        x,y=[observation(f.resolve()) for f in args.paths]
        print(json.dumps(dict(fixed=sorted(set(x['failed'])-set(y['failed'])),lost=sorted(set(y['failed'])-set(x['failed'])),perf_delta=perf_compare(x,y)),indent=2));return
    if args.mode=='review':
        folder=args.paths[0].resolve();job=folder.parent
        need(job.parent==HOME and re.fullmatch(r'round-0[1-5]',folder.name),'not a trial folder')
        s=read(job/'state.json')
        need(s['contract']==contract(),'changed harness')
        plan=read(folder/'plan.json');before=next(x for x in job.iterdir() if (x/'source.json').exists() and fingerprint(read(x/'source.json'))==plan['source'])
        signed=folder/'attested'
        if signed.is_dir():
            previous=read(folder/'evidence/manifest.json')
            need(all(read(signed/'manifest.json').get(k)==v for k,v in previous.items()),'original evidence cannot change')
        else:signed=folder/'evidence'
        r=summary(before/'evidence',signed,folder,plan['task'],int(folder.name.split('-')[-1]),s['objective'],folder/'source',before/'source')
        if r['hard_gates_passed']:s['best_verified']=folder.name
        elif s['best_verified']==folder.name:s['best_verified']=None
        s['terminal']=r['decision'];stage(job,s,'reviewed');print(s['terminal']);return 0 if r['hard_gates_passed'] else 2
    if args.mode=='resume':
        job=args.paths[0].resolve();need(job.parent==HOME,'run path outside lab')
        s=read(job/'state.json')
    else:
        job=HOME/(datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ-')+uuid.uuid4().hex[:6])
        job.mkdir(parents=True);(job/'baseline').mkdir()
        s=dict(iteration=1,objective=args.objective,root=str(args.source.resolve()),contract=contract(),
            iterations=0 if args.mode=='eval' else args.iterations,browser=args.browser,current='baseline',
            started=time.time(),deadline=time.time()+cfg['max_wall_seconds'],best_verified=None,stale=0,failures=[],calls=0,cost=0)
        stage(job,s,'created')
    print(job,flush=True)
    # Automatically releases the OS lock even after a crash.
    import fcntl
    with (job/'lock').open('w') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        try:stop=drive(job,s)
        except KeyboardInterrupt:
            stage(job,s,'paused');raise
        except (Exception,TimeoutError) as e:
            write(job/'blocked.json',dict(stage=s['stage'],error=str(e)[:320],hard_gates_passed=False))
            stage(job,s,'blocked');raise
        s['terminal']=stop;stage(job,s,'stopped');print(stop)
        if stop in ('reject','repair','unverified','review_required','platform_or_review_required','no_applicable_recipe','iteration_limit','stagnation'):return 2
if __name__=='__main__':sys.exit(main())
