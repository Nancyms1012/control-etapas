const fs=require('fs'),vm=require('vm');
const src=fs.readFileSync(require('path').join(__dirname,'..','app.js'),'utf8');
const stub=()=>new Proxy(function(){},{get:(t,k)=>k==='value'?'':stub(),apply:()=>stub()});
function load(){const ctx={document:{addEventListener(){},querySelector:()=>stub(),querySelectorAll:()=>[]},localStorage:{getItem:()=>null,setItem(){}},console,window:{},confirm:()=>true,alert(){}};
vm.createContext(ctx); vm.runInContext(src+';this.__api={get estado(){return estado},calcularGeneral,calcularPosicionesEtapa,migrar};',ctx); return ctx.__api;}
const d=JSON.parse(fs.readFileSync('sancarlos.json'));
const SANC={1:{66:'1:00',121:'2:00'},2:{38:'0:30',49:'0:30',93:'0:30',88:'0:30'}};
// --- 1) San Carlos real ---
let api=load(); const roster={}; d.etapas['1'].forEach(r=>roster[r.dorsal]=r);
const e=api.estado; e.corredores=Object.keys(roster).sort((a,b)=>a-b).map(k=>({id:'c'+k,dorsal:k,nombre:roster[k].nombre,categoria:'',equipo:roster[k].equipo}));
e.etapas=[1,2,3].map(n=>{const res={};d.etapas[n].forEach(r=>{const t=r.tiempo,num=!isNaN(parseFloat(t));
 res['c'+r.dorsal]=num?{estado:'ok',tiempo:String(parseFloat(t)*86400),puntos:'',llegada:r.pos,sancion:(SANC[n]||{})[r.dorsal]||''}:{estado:t,tiempo:'',puntos:''};});
 return {id:'e'+n,numero:n,nombre:'Etapa '+n,tipo:'linea',resultados:res,metas:[],montana:[]};});
e.evento.tipo='tiempo';
// puestos de etapa = jueces
let pd=0;[1,2,3].forEach(n=>{const p=api.calcularPosicionesEtapa(e.etapas[n-1]);d.etapas[n].forEach(r=>{if(p['c'+r.dorsal]&&String(p['c'+r.dorsal])!==r.pos)pd++;});});
console.log('puestos de etapa distintos a los jueces:',pd);
const gen=api.calcularGeneral().filter(f=>f.posicion), xl=d.general['3'];
const dif=xl.map((r,i)=>[i+1,r.dorsal,gen[i]&&gen[i].corredor.dorsal]).filter(x=>x[1]!==x[2]);
console.log('General: iguales',xl.length-dif.length,'de',xl.length,'diferencias',JSON.stringify(dif));
gen.filter(f=>f.desempate).forEach(f=>console.log('  pos',f.posicion,'dorsal',f.corredor.dorsal,'suma',f.sumaPuestos,'->',f.desempate));
// --- 2) caso sintético: CRI fracciones, CRE y última etapa ---
api=load(); const s=api.estado; s.evento.tipo='tiempo';
s.corredores=['A','B','C','D'].map((x,i)=>({id:x,dorsal:String(i+1),nombre:x,categoria:'',equipo:''}));
const R=(t,l)=>({estado:'ok',tiempo:t,puntos:'',llegada:String(l)});
s.etapas=[
 {id:'p',tipo:'cri',resultados:{A:R('5:00.7',0),B:R('5:00.2',0),C:R('5:00.0',0),D:R('5:00.9',0)},metas:[],montana:[]},
 {id:'l',tipo:'linea',resultados:{A:R('3:00:00',1),B:R('3:00:00',2),C:R('3:00:00',3),D:R('3:00:00',4)},metas:[],montana:[]}];
// A,B,C,D total 3:05:00 todos. Fracciones: C .0 < B .2 < A .7 < D .9
console.log('CRI:',api.calcularGeneral().map(f=>f.corredor.nombre+'('+f.desempate+')').join(' '));
s.etapas[0].tipo='linea'; // ahora sin fracciones: suma puestos. Puestos etapa1 por llegada 0 => tiempo completo decide? 
s.etapas[0].resultados={A:R('5:00',2),B:R('5:00',1),C:R('5:00',4),D:R('5:00',3)};
s.etapas[1].resultados={A:R('3:00:00',2),B:R('3:00:00',3),C:R('3:00:00',1),D:R('3:00:00',4)};
// sumas: A4 B4 C5 D7 ; A vs B -> última etapa A2 < B3
console.log('Línea:',api.calcularGeneral().map(f=>f.corredor.nombre+'('+f.sumaPuestos+','+f.desempate+')').join(' '));
s.etapas[1].tipo='cre'; // CRE no suma puestos: sumas A2 B1 C4 D3
console.log('CRE:',api.calcularGeneral().map(f=>f.corredor.nombre+'('+f.sumaPuestos+','+f.desempate+')').join(' '));
// migrar pone tipo linea
api=load(); api.estado.etapas=[{id:'x',resultados:{}}]; api.migrar(); console.log('migrar tipo:',api.estado.etapas[0].tipo);
