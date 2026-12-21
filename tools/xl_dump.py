import sys; f=sys.argv[1]; name=sys.argv[2]; a=int(sys.argv[3]); b=int(sys.argv[4]); showf=len(sys.argv)>5
sys.argv=[None,f]
import os; exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'xl.py')).read())
p=dict(sheets)[name]
for rn,cells in read(p):
    if a<=rn<=b:
        out=[]
        for k,(v,fo) in cells.items():
            if v is None and not fo: continue
            out.append(f"{k}={v}"+(f"[{fo}]" if showf and fo else ""))
        if out: print(rn,' | '.join(out))
