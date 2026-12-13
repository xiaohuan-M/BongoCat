"""Additional R3 guard, fixed before either render. Pass R2 folder and R3 folder (contain source & evidence)."""
import json,subprocess,sys
from pathlib import Path
from PIL import Image,ImageChops,ImageStat
def count(p):
    return json.loads(subprocess.check_output(['node',Path(__file__).with_suffix('.cjs'),p/'source']))
a,b=map(Path,sys.argv[1:3])
x,y=count(a),count(b)
ok=y['large']==x['large'] and all(y[k]<=x[k]*.75 for k in ['desk','bench','portrait'])
r=dict(previous=x,candidate=y)
for f in ['small.png','phone.png']:
    d=ImageChops.difference(*[Image.open(p/'evidence'/f).convert('RGB') for p in (a,b)])
    mean=sum(ImageStat.Stat(d).mean)/3
    frac=sum(max(v)>32 for v in d.getdata())/(d.width*d.height)
    r[f]=dict(mean_rgb=mean,over32_fraction=frac)
    ok=ok and mean<=2 and frac<=.015
for f in ['startup.png','sleep.png','film.mp4','film.json']:
    r[f]=(a/'evidence'/f).read_bytes()==(b/'evidence'/f).read_bytes()
    ok=ok and r[f]
print(json.dumps(dict(passed=ok,**r),indent=2))
sys.exit(int(not ok))
