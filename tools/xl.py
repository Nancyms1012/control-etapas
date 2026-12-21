import zipfile,re,sys,xml.etree.ElementTree as ET
NS={'m':'http://schemas.openxmlformats.org/spreadsheetml/2006/main','r':'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}
z=zipfile.ZipFile(sys.argv[1])
ss=[]
if 'xl/sharedStrings.xml' in z.namelist():
    for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si',NS):
        ss.append(''.join(t.text or '' for t in si.iter('{%s}t'%NS['m'])))
wb=ET.fromstring(z.read('xl/workbook.xml'))
rels=ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))
rmap={r.get('Id'):r.get('Target') for r in rels}
sheets=[(s.get('name'),'xl/'+rmap[s.get('{%s}id'%NS['r'])].lstrip('/').replace('xl/','')) for s in wb.find('m:sheets',NS)]
def read(path):
    root=ET.fromstring(z.read(path)); rows=[]
    for row in root.iter('{%s}row'%NS['m']):
        cells={}
        for c in row.findall('m:c',NS):
            v=c.find('m:v',NS); f=c.find('m:f',NS); t=c.get('t')
            val=None
            if v is not None:
                val=v.text
                if t=='s': val=ss[int(val)]
            elif t=='inlineStr':
                val=''.join(x.text or '' for x in c.iter('{%s}t'%NS['m']))
            col=re.match(r'[A-Z]+',c.get('r')).group()
            cells[col]=(val,f.text if f is not None else None)
        rows.append((int(row.get('r')),cells))
    return rows
