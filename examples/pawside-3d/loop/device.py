"""Import a human-reviewed desktop evidence package into a new sealed evidence copy."""
from verify import *
import argparse
def attach(src,pack,dest):
    obs=observation(src);dev=read(pack/'device.json')
    need(dev.get('source')==obs['source'] and dev.get('reviewer','').strip() and dev.get('signed_off') is True,'missing identity or sign off')
    files=['device.json']
    for platform in ['windows','macos']:
        run=dev[platform]
        need(run.get('ok') is True and run['hours']>=8 and run['refs'],'not verified for '+platform)
        for k in run['refs']:
            need(re.fullmatch(platform+r'-[a-zA-Z0-9_-]{1,64}\.(csv|json|png|mp4|txt)',k),'unexpected reference')
            files.append(k)
    need(not dest.exists() and src not in dest.parents,'destination must be an unused sibling')
    for k in files:
        f=pack/k
        need(f.is_file() and not f.is_symlink() and 0<f.stat().st_size<40*1024*1024,'unsafe attachment')
    need(sum((pack/k).stat().st_size for k in files)<80*1024*1024,'attachment limit')
    dest.mkdir()
    for k in read(src/'manifest.json'):shutil.copyfile(src/k,dest/k)
    for k in files:shutil.copyfile(pack/k,dest/k)
    seal(dest)
    observation(dest)
    print('Review fingerprint',digest(dest/'manifest.json'))
if __name__=='__main__':
    p=argparse.ArgumentParser()
    for name in ['evidence','pack','destination']:p.add_argument(name,type=Path)
    a=p.parse_args();attach(*(x.resolve() for x in vars(a).values()))
