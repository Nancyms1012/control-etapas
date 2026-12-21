import sys,json; f=sys.argv[1]; sys.argv=[None,f]
import os; exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'xl.py')).read())
S=dict(sheets); out={}
for i in range(1,5):
    rows=[]
    for rn,c in read(S[f'RES_ETAPA{i}']):
        if 13<=rn<=135 and 'B' in c and c['B'][0] not in (None,''):
            rows.append({'pos':c.get('A',(None,))[0],'dorsal':c['B'][0],'nombre':c.get('D',(None,))[0],'equipo':c.get('E',(None,))[0],'tiempo':c.get('F',(None,))[0]})
    out[i]=rows
gen={}
for i,(a,b) in {1:(181,294),2:(191,302),3:(188,300),4:(191,302)}.items():
    rows=[]
    for rn,c in read(S[f'RES_ETAPA{i}']):
        if a<=rn<=b and 'B' in c and c['B'][0] not in (None,'','0'):
            rows.append({'pos':c['A'][0],'dorsal':c['B'][0],'tiempo':c.get('F',(None,))[0],'sumpos':c.get('G',(None,))[0],'poshoy':c.get('H',(None,))[0]})
    gen[i]=rows
json.dump({'etapas':out,'general':gen},open('sancarlos.json','w'),ensure_ascii=False,indent=0)
for i in out:
    st={}
    for r in out[i]:
        t=r['tiempo']; k=t if t and not t.replace('.','',1).replace('E-','').isdigit() else 'num'
        st[k]=st.get(k,0)+1
    print('etapa',i,len(out[i]),st,' general filas',len(gen[i]))
print('etapa4==etapa2:',[(r['dorsal'],r['tiempo']) for r in out[4]]==[(r['dorsal'],r['tiempo']) for r in out[2]])
