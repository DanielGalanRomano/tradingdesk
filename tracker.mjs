// Escanea futuros de Binance, registra cada señal con su veredicto y la puntúa:
// toca target = +1 (win, +2R) · toca stop = -1 (loss, -1R) · sin resolver en MAX_AGE_H = expired.
import fs from 'node:fs';
const BASE=process.env.BINANCE_FAPI||'https://fapi.binance.com/fapi/v1/';
const TOP=+process.env.TOP_N||100,MAX_H=+process.env.MAX_AGE_H||48,FILE='data/signals.json',M5=300000;
async function j(p){const r=await fetch(BASE+p);if(!r.ok){const e=new Error('HTTP '+r.status+' en '+p.split('?')[0]);e.status=r.status;throw e}return r.json()}
function jev(menu,lg){const m=Math.max(...lg),e=lg.map(x=>Math.exp(x-m)),s=e.reduce((a,b)=>a+b,0),p=e.map(x=>x/s),i=p.indexOf(Math.max(...p)),probs={};menu.forEach((k,n)=>probs[k]=+p[n].toFixed(2));return{choice:menu[i],probs,conf:+p[i].toFixed(2)}}
function checkSignal(dir,ev,conf){const M=['accept','verify_more','reject'];
 if(ev.volRatio<0.6)return jev(M,[-2,3,0]);
 let s=ev.volRatio>1.2?1.2:ev.volRatio>1?0.4:-0.8;
 s+=Math.abs(ev.funding)<0.0003?0.6:-0.8;s+=conf.length?-1.4*conf.length:0.5;s+=dir==='long'&&ev.atrPct>0.03?-0.5:0;
 return jev(M,[s*1.5,0.3-Math.abs(s)*0.4,-s*1.2])}
async function chart(sym){const k=await j(`klines?symbol=${sym}&interval=4h&limit=60`);
 const c=k.slice(0,-1).map(x=>({t:+x[0],h:+x[2],l:+x[3],c:+x[4],v:+x[5]}));if(c.length<30)return null;
 const last=c[c.length-1],w=c.slice(-22,-2),hi=Math.max(...w.map(x=>x.h)),lo=Math.min(...w.map(x=>x.l));
 const va=c.slice(-21,-1).reduce((a,x)=>a+x.v,0)/20,tr=[];
 for(let i=c.length-14;i<c.length;i++)tr.push(Math.max(c[i].h-c[i].l,Math.abs(c[i].h-c[i-1].c),Math.abs(c[i].l-c[i-1].c)));
 const atr=tr.reduce((a,b)=>a+b,0)/14,dir=last.c>hi?'long':last.c<lo?'short':null;
 return dir&&va>0?{dir,t:last.t,atr,volRatio:last.v/va}:null}
function finish(s,st,px,t){s.status=st;s.exit=px;s.closedAt=t;s.r=st==='win'?2:st==='loss'?-1:s.r}
async function resolve(s,now){
 const k=await j(`klines?symbol=${s.sym}&interval=5m&startTime=${s.from}&limit=500`),L=s.dir==='long';let lastC=null;
 for(const x of k){const t=+x[0],h=+x[2],l=+x[3];if(t+M5>now)break;
  if(L?l<=s.stop:h>=s.stop)return finish(s,'loss',s.stop,t+M5); // si stop y target caen en la misma vela, cuenta como pérdida
  if(L?h>=s.target:l<=s.target)return finish(s,'win',s.target,t+M5);
  s.from=t+M5;lastC=+x[4]}
 if(now-s.ts>MAX_H*3600e3){const risk=Math.abs(s.entry-s.stop);s.r=lastC?+(((L?lastC-s.entry:s.entry-lastC)/risk)).toFixed(2):0;finish(s,'expired',lastC,now)}}
async function main(){
 const db=fs.existsSync(FILE)?JSON.parse(fs.readFileSync(FILE,'utf8')):{signals:[]},before=JSON.stringify(db.signals),now=Date.now();
 for(const s of db.signals.filter(x=>x.status==='open')){try{await resolve(s,now)}catch(e){console.log('resolve',s.sym,e.message);if([403,451].includes(e.status))throw e}}
 const[marks,ei,tk]=await Promise.all([j('premiumIndex'),j('exchangeInfo'),j('ticker/24hr')]);
 const MK={};marks.forEach(x=>MK[x.symbol]={p:+x.markPrice,fr:+x.lastFundingRate});
 const vol={};tk.forEach(x=>vol[x.symbol]=+x.quoteVolume);
 const uni=ei.symbols.filter(x=>x.status==='TRADING'&&x.contractType==='PERPETUAL'&&x.quoteAsset==='USDT').map(x=>x.symbol).sort((a,b)=>(vol[b]||0)-(vol[a]||0)).slice(0,TOP);
 const btcWeak=MK.BTCUSDT.p<+(await j('klines?symbol=BTCUSDT&interval=1d&limit=1'))[0][1];
 const open=new Set(db.signals.filter(s=>s.status==='open').map(s=>s.sym)),keys=new Set(db.signals.map(s=>s.key));
 let i=0,added=0;
 await Promise.all(Array.from({length:5},async()=>{while(i<uni.length){const sym=uni[i++];if(open.has(sym)||!MK[sym])continue;
  try{const ch=await chart(sym);if(!ch)continue;const key=sym+':'+ch.t;if(keys.has(key))continue;
   const e=MK[sym].p,sg=ch.dir==='long'?-1:1,conf=[];
   if(sym!=='BTCUSDT'){if(ch.dir==='long'&&btcWeak)conf.push('BTC bajo su apertura diaria');if(ch.dir==='short'&&!btcWeak)conf.push('BTC sobre su apertura diaria')}
   const ev={volRatio:ch.volRatio,funding:MK[sym].fr,atrPct:ch.atr/e},v=checkSignal(ch.dir,ev,conf);
   db.signals.push({id:key+':'+now,key,sym,dir:ch.dir,ts:now,from:now,entry:e,stop:e+sg*1.5*ch.atr,target:e-sg*3*ch.atr,verdict:v.choice,probs:v.probs,conf:v.conf,volRatio:+ch.volRatio.toFixed(2),funding:MK[sym].fr,conflicts:conf,status:'open'});
   keys.add(key);added++}catch(e){if([403,418,429,451].includes(e.status))throw e}}}));
 db.signals=db.signals.filter(s=>now-s.ts<120*864e5);
 console.log(`pares=${uni.length} nuevas=${added} abiertas=${db.signals.filter(s=>s.status==='open').length}`);
 if(JSON.stringify(db.signals)!==before){db.updated=new Date().toISOString();fs.mkdirSync('data',{recursive:true});fs.writeFileSync(FILE,JSON.stringify(db))}}
main().catch(e=>{console.error(e.message);if([403,451].includes(e.status))console.error('Binance bloquea la IP de este servidor (común en servidores de EE.UU.). Probá correrlo en tu PC o en un VPS fuera de EE.UU.');process.exit(1)});
