import sys,json; sys.argv=[None,'../VUELTA FEMENINA 2025.xlsx']
import os; exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'xl.py')).read()); S=dict(sheets)
def g(c,k): return c[k][0] if k in c else None
et={}
for n,sh in ((1,'ETAPA1'),(2,'ETAPA2')):
    et[n]=[{'pos':g(c,'A'),'dorsal':g(c,'B'),'nombre':g(c,'D'),'cat':g(c,'E'),'equipo':g(c,'G'),'tiempo':g(c,'H')} for rn,c in read(S[sh]) if 13<=rn<=95 and g(c,'B') not in (None,'','0')]
gen=[{'pos':g(c,'A'),'dorsal':g(c,'B'),'tiempo':g(c,'H'),'sumpos':g(c,'I'),'poshoy':g(c,'J')} for rn,c in read(S['ETAPA2']) if 105<=rn<=200 and g(c,'B') not in (None,'','0')]
json.dump({'etapas':et,'general':gen},open('femenina.json','w'),ensure_ascii=False)
for n in et: print('etapa',n,len(et[n]),'estados',sorted({r['tiempo'] for r in et[n] if r['tiempo'] and not r['tiempo'][0].isdigit()}),'sin tiempo',sum(1 for r in et[n] if not r['tiempo']))
print('general',len(gen))
