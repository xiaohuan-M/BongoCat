"""Export real Pet.draw submissions and consume real framebuffer readbacks, independently of browser timing."""
import hashlib, json, os, platform, statistics as st, subprocess as sp, sys, time, tempfile
from pathlib import Path
from PIL import Image, ImageStat
import psutil
here=Path(__file__).resolve().parent
def dump(path,data): path.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def capture(root,out,bench_only=False):
    log=out/'render.log'
    env=dict(os.environ,LP_NUM_THREADS='4',LIBGL_ALWAYS_SOFTWARE='1',OMP_NUM_THREADS='1')
    with tempfile.TemporaryDirectory(dir=out) as tmp,log.open('wb') as err:
        exe=Path(tmp)/'egl'
        sp.run(['g++','-O3',here/'egl.cpp','-o',exe,'-l:libGLESv2.so.2','-l:libEGL.so.1'],check=True,stderr=err)
        def run(mode,w,h,n,rep=''):
            label=mode+str(rep)
            start=time.monotonic()
            generator=sp.Popen(['node',here/'render.cjs',root,out/(label+'.json'),mode,str(w),str(h)],env=env,stdout=sp.PIPE,stderr=err)
            sink=sp.Popen([exe],env=env,stdin=generator.stdout,stdout=sp.PIPE,stderr=err)
            generator.stdout.close()
            proc=[psutil.Process(p.pid) for p in [generator,sink]]
            video=None
            if mode=='film':
                video=sp.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgba','-s',f'{w}x{h}','-r','30','-i','-','-an','-c:v','libx264','-pix_fmt','yuv420p','-crf','15','-threads','2','-preset','veryfast','-movflags','+faststart',out/'film.mp4'],stdin=sp.PIPE,stderr=err)
            frames=[];peak=0;cpu=0;deviation=[]
            try:
                for j in range(n):
                    raw=sink.stdout.read(w*h*4)
                    if len(raw)!=w*h*4: raise ValueError(f'{label}: short read at {j}/{n}')
                    frames.append(time.monotonic()-start)
                    if mode=='bench':
                        rss=0
                        for p in proc:
                            try:rss+=p.memory_info().rss
                            except psutil.Error:pass
                        peak=max(peak,rss)
                        continue
                    if video: video.stdin.write(raw)
                    if not video or j in [0,24,32,34,36,39,44,45,81,85,89,93,97,126,129,131,133,138,144,214,247,270,281,300,341,356]:
                        im=Image.frombytes('RGBA',(w,h),raw).convert('RGB')
                        im.save(out/(f'f{j:03}.png' if video else label+'.png'))
                        deviation.append(min(ImageStat.Stat(im).stddev))
                if sink.stdout.read(1): raise ValueError('unexpected frames')
                for p in proc:
                    try:
                        a=p.cpu_times();cpu+=a.user+a.system
                    except psutil.Error:pass
                if video:video.stdin.close()
                for p in [generator,sink,video]:
                    if p and p.wait(timeout=15): raise RuntimeError(f'{label}: pipeline failed')
            finally:
                for p in [generator,sink,video]:
                    if p and p.poll() is None:
                        p.kill();p.wait()
            if mode=='bench':
                ms=[(b-a)*1000 for a,b in zip(frames[9:],frames[10:])]
                return dict(readback_fps=1000/st.mean(ms),frame_p95_ms=sorted(ms)[int(len(ms)*.95)],cpu_seconds=cpu,
                            cpu_percent_one_core=100*cpu/frames[-1],peak_rss_sum_MiB=peak/1048576,wall_s=frames[-1],readback_times_s=frames)
            return dict(frames=n,width=w,height=h,wall_s=frames[-1],min_stddev=min(deviation),pass_pixels=min(deviation)>10)
        # Warm up Mesa separately before the 3 independent trials.
        screens={'startup':run('startup',960,720,1)}
        trials=[run('bench',384,320,100,r) for r in range(1 if bench_only else 3)]
        renderer=next(l for l in log.read_text().splitlines() if l.startswith('Renderer')).rsplit(',',1)[0]
        cpu_name=next((l.split(':',1)[-1].strip() for l in Path('/proc/cpuinfo').read_text().splitlines() if 'model name' in l),platform.machine())
        settings=dict(renderer=renderer,platform=platform.platform(),cpu=cpu_name,cores=os.cpu_count(),node=sp.check_output(['node','-v'],text=True).strip(),
               threads=4,msaa=4,width=384,height=320,frames=100,warmup=10,trials=len(trials),seed=0,script=sha(here/'render.cjs'),sink=sha(here/'egl.cpp'))
        summary={k:round(st.median(t[k] for t in trials),4) for k in trials[0] if k!='readback_times_s'}
        dump(out/'perf.json',dict(conditions=settings,median=summary,trials=trials,hardware_gpu_percent=None,display_fps=None,
             input_to_display_ms=None,leak_free=None,scope='Offline software EGL. Producer + sink CPU and sampled sum RSS, shared pages may overlap. Wall and CPU include startup. Throughput and P95 exclude first 10 frames. No capture/encoding in measured pipe.'))
        if bench_only:return
        for mode,w,h in [('small',320,240),('phone',390,844),('sleep',640,540)]: screens[mode]=run(mode,w,h,1)
        screens['film']=run('film',720,600,357)
        if any(l.startswith(('draw ','gl:','GL /')) for l in log.read_text().splitlines()):raise RuntimeError('graphics errors')
        dump(out/'screens.json',screens)
        sp.run(['ffmpeg','-xerror','-v','error','-i',out/'film.mp4','-f','null','-'],check=True,stderr=err)
if __name__=='__main__': capture(*[Path(s).resolve() for s in sys.argv[1:]])
