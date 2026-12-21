import sys; sys.argv=[None,sys.argv[1]]
import os; exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'xl.py')).read())
for n,p in sheets:
    r=read(p); print(n,p,len(r),'filas')
