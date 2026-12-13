"""Isolate a known project snapshot, apply reviewed edits and replay a fixed assay."""
from pathlib import Path
import os,json,hashlib,re,sys,time,subprocess as sp,signal,shutil,uuid,difflib
HERE=Path(__file__).resolve().parent
ROOT=HERE.parent
def read(p):return json.loads(p.read_text(encoding='utf8'))
def write(p,data):
    tmp=p.with_name(p.name+'.'+uuid.uuid4().hex+'.tmp')
    tmp.write_text(json.dumps(data,ensure_ascii=False,indent=2,allow_nan=False)+'\n',encoding='utf8')
    os.replace(tmp,p)
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def fingerprint(d):return hashlib.sha256(json.dumps(d,sort_keys=True).encode()).hexdigest()
def config():
    c=read(HERE/'config.json')
    if any(c[k] for k in ('allow_auto_merge','allow_remote_push','allow_auto_release','allow_test_threshold_changes','max_cost','max_model_calls')) or not (c['require_evidence'] and c['require_regression_tests']):raise ValueError('offline contract required')
    return c
def contract():
    files=[p for p in HERE.rglob('*') if p.is_file() and p.suffix in ('.py','.cpp','.cjs','.json','.txt') and '__pycache__' not in p.parts]
    return {str(p.relative_to(HERE)):digest(p) for p in sorted(files)}
def members(src):
    # Never copy personal files, .git, build directories or a dependency tree.
    for name in read(ROOT/'docs/loop-engineering/provenance.json')['files']:
        if Path(name).is_absolute() or '..' in Path(name).parts or not re.fullmatch(r'[a-zA-Z0-9_./-]+',name):
            raise ValueError('unsafe member')
        path=src/name
        if not path.is_file() or path.resolve()!=path.absolute() or src not in path.resolve().parents:
            raise ValueError('missing or unsafe source '+name)
        yield name,path
def identity(src):return {name:digest(f) for name,f in members(src)}
def snap(src,dst):
    dst.mkdir(parents=True,exist_ok=False)
    for name,f in members(src):
        target=dst/name;target.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(f,target)
    return identity(dst)
allow={'web/star/'+f+'.js' for f in ['idle','pet','app','studio-view']}
def implement(task,src,dst):
    recipe=read(HERE/'recipes'/(task['id']+'.json'))
    if not recipe or not set(recipe)<=allow.intersection(task['files']): raise ValueError('outside allowed production modules')
    files=identity(src)
    if any(files[name]!=v['before'] for name,v in recipe.items()):raise ValueError('source mismatch: request a new reviewed recipe')
    snap(src,dst)
    for name,v in recipe.items():
        p=dst/name;lines=p.read_text().splitlines(True)
        for i,j,s in reversed(v['changes']):
            if not 0<=i<=j<=len(lines):raise ValueError('invalid edit')
            lines[i:j]=[s]
        p.write_text(''.join(lines))
        if digest(p)!=v['after']:raise ValueError('result mismatch')
    return diff(src,dst,dst.parent/'changes.patch')
def diff(a,b,patch):
    before,after=identity(a),identity(b)
    names=[k for k in before if before[k]!=after[k]]
    if set(names)-allow:raise ValueError('candidate changed protected files')
    patch.write_text(''.join(''.join(difflib.unified_diff((a/k).read_text().splitlines(True),(b/k).read_text().splitlines(True),fromfile='a/'+k,tofile='b/'+k)) for k in names))
    return names
def bounded(cmd,cwd,log,deadline,allowed=(0,)):
    if time.time()>=deadline:raise TimeoutError('time budget')
    with log.open('ab') as out:
        p=sp.Popen(cmd,cwd=cwd,stdout=out,stderr=sp.STDOUT,start_new_session=True,env={**os.environ,'NO_COLOR':'1','npm_config_offline':'true'})
        try:r=p.wait(max(.05,deadline-time.time()))
        except BaseException:
            try:os.killpg(p.pid,signal.SIGKILL)
            except ProcessLookupError:pass
            p.wait();raise
    if r not in allowed:raise RuntimeError(f'{log.name} exit {r}')
    return r
def checkbrowser(out,deadline,request):
    # Opt in only on a dedicated test workstation. Never attach to a live user's browser.
    if request:bounded([sys.executable,HERE/'browser.py',out],out,out/'web.log',deadline,(0,1,2))
    else:write(out/'browser.json',dict(status='blocked',reason='No live browser run requested. Enable --browser on a provisioned test host.',checks={},evidence=[]))
def run(src,out,deadline,browser=False):
    out.mkdir(parents=True,exist_ok=True)
    before=identity(src);write(out/'source.json',before)
    run=lambda args,log,ok=(0,): bounded(args,src,out/log,deadline,ok)
    run(['node','tools/build-studio.cjs',out/'studio.html',out/'star.html'],'build.log')
    test_exit=run(['npm','test'],'tests.log',(0,1))
    replay_exit=run(['npm','run','reference:check'],'replay.log',(0,1))
    write(out/'exit.json',{'tests':test_exit,'replay':replay_exit})
    for test in ('trace','vitality','rest','story','cable'):
        run(['node',HERE/(test+'.cjs'),src,out],'logic.log')
    checkbrowser(out,deadline,browser)
    run([sys.executable,HERE/'capture.py',src,out],'capture.log')
    if identity(src)!=before:raise ValueError('product mutated during test')
    seal(out)
def seal(out):
    hashes={p.name:digest(p) for p in out.iterdir() if p.is_file() and p.name not in ['manifest.json','review.json']}
    write(out/'manifest.json',hashes)
