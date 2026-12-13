"""Create an inert, reviewable plan from two trusted local product snapshots."""
from lab import *
import argparse
def make(src,candidate,folder):
    folder.mkdir(parents=True,exist_ok=False)
    names=diff(src,candidate,folder/'changes.patch')
    if not names:raise ValueError('no approved edits')
    result={}
    for name in names:
        a,b=src/name,candidate/name
        lines,updated=a.read_text().splitlines(True),b.read_text().splitlines(True)
        result[name]=dict(before=digest(a),after=digest(b),changes=[
            [i,j,''.join(updated[k:l])] for kind,i,j,k,l in difflib.SequenceMatcher(None,lines,updated,autojunk=False).get_opcodes() if kind!='equal'])
    write(folder/'proposed.json',result)
    print('Inspect changes.patch. No recipe installed.')
if __name__=='__main__':
    p=argparse.ArgumentParser()
    for name in ('baseline','candidate','destination'):p.add_argument(name,type=Path)
    args=p.parse_args();make(*(p.resolve() for p in vars(args).values()))
