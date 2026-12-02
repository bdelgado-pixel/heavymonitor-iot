'use client';
import {useEffect,useRef,useState} from 'react';
import * as echarts from 'echarts';
import {request} from './modules';
import {lastReported,lastGases} from './telemetry-view';
export type Gas={gas:string;unit:string;value:number};
type GasLimit={gas:string;unit:string;warning:number;critical:number};
export type ExtraReading={operating_hours?:number|null;hydraulic_level_pct?:number|null;gas_readings?:Gas[];gps_fix?:boolean|null;gps_latitude?:number|null;gps_longitude?:number|null;gps_speed_kmh?:number|null;gps_altitude_m?:number|null;gps_accuracy_m?:number|null;gps_satellites?:number|null};
type Row=ExtraReading&{id:string;measured_at:string};
export const gasText=(rows:Gas[]|null|undefined)=>(rows||[]).map(g=>`${g.gas}: ${g.value.toLocaleString('es-PE',{maximumFractionDigits:3})} ${g.unit}`).join(' · ');
export function alertLabel(variable:string,fallback:Record<string,string>={}){if(variable.startsWith('gas:'))return 'Gas '+variable.split(':').slice(1).join(' · ');return ({hydraulic_level:'Nivel hidráulico',service_hours:'Mantenimiento por horómetro',gps_signal:'Señal GPS'} as Record<string,string>)[variable]||fallback[variable]||variable;}
function gasLevel(g:Gas,limits:any){const rule=(limits?.gas_limits as GasLimit[]|undefined)?.find(l=>l.gas===g.gas&&l.unit===g.unit);return !rule?'unknown':g.value>rule.critical?'critical':g.value>rule.warning?'warning':'normal';}
const levelText:Record<string,string>={unknown:'Sin límites',normal:'Normal',warning:'Advertencia',critical:'Crítico'};
export function GasCard({rows,limits}:{rows:Row[];limits:any}){const values=lastGases(rows);const levels=values.map(g=>gasLevel(g,limits));const level=levels.includes('critical')?'critical':levels.includes('warning')?'warning':levels.includes('unknown')?'unknown':values.length?'normal':'missing';return <article className="metric telemetry-card"><span className="metric-icon gas-icon">◌</span><div><h3>Emisiones de gases</h3>{values.length?<div className="gas-preview">{values.slice(0,3).map(g=><p key={g.gas+g.unit}><b>{g.gas}</b> {g.value.toLocaleString('es-PE')} <small>{g.unit}</small><small className="sample-time">{new Date(g.measured_at).toLocaleString('es-PE')}</small></p>)}{values.length>3&&<small>+{values.length-3} lecturas en el detalle</small>}</div>:<strong>—</strong>}<span className={'badge '+level}>{levelText[level]||'Sin datos'}</span></div></article>;}
export function GpsCard({row}:{row?:Row}){return <article className="metric telemetry-card"><span className="metric-icon gps-icon">⌖</span><div><h3>GPS · ubicación</h3>{row?.gps_fix===true?<p className="coordinates">{row.gps_latitude?.toFixed(6)}<br/>{row.gps_longitude?.toFixed(6)}</p>:<strong>—</strong>}<span className={'badge '+(row?.gps_fix===true?'normal':row?.gps_fix===false?'informational':'missing')}>{row?.gps_fix===true?'Posición válida':row?.gps_fix===false?'Sin señal':'Sin datos'}</span>{row&&<small className="sample-time">{new Date(row.measured_at).toLocaleString('es-PE')}</small>}</div></article>;}
export function ExtendedPanels({rows,limits}:{rows:Row[];limits:any}){
 const latest=lastReported(rows,'gps_fix'),gasValues=lastGases(rows),keys=[...new Set(rows.flatMap(r=>(r.gas_readings||[]).map(g=>g.gas+'|'+g.unit)))].sort(),[selected,setSelected]=useState(''),channel=keys.includes(selected)?selected:keys[0]||'',ref=useRef<HTMLDivElement>(null);
 const plot=useRef<echarts.ECharts|null>(null);
 useEffect(()=>{
   if(!ref.current||!channel)return;
   const chart=echarts.init(ref.current);
   plot.current=chart;
   const resize=new ResizeObserver(()=>chart.resize());
   resize.observe(ref.current);
   return ()=>{resize.disconnect();chart.dispose();plot.current=null;};
 },[channel]);
 useEffect(()=>{
   if(!plot.current||!channel)return;
   const [gas,unit]=channel.split('|');
   const samples=rows.flatMap(row=>{
     const reading=row.gas_readings?.find(g=>g.gas===gas&&g.unit===unit);
     return reading?[[Date.parse(row.measured_at),reading.value]]:[];
   }).sort((a,b)=>a[0]-b[0]);
   const end=samples.at(-1)?.[0];
   if(end==null)return;
   const start=end-120000;
   const data:Array<[number,number|null]>=[];
   for(const [t,v] of samples){
     if(t<start)continue;
     const prev=data.at(-1);
     if(prev&&t-prev[0]>30000)data.push([prev[0]+1,null]);
     data.push([t,v]);
   }
   plot.current.setOption({
     animationDurationUpdate:350,color:['#61d6d0'],tooltip:{trigger:'axis'},
     grid:{left:50,right:24,top:30,bottom:34},
     xAxis:{type:'time',min:start,max:end,axisLabel:{formatter:'{HH}:{mm}:{ss}',color:'#9eb4cf',hideOverlap:true}},
     yAxis:{type:'value',scale:true,name:unit,axisLabel:{color:'#9eb4cf',hideOverlap:true},splitLine:{lineStyle:{color:'#20364d'}}},
     series:[{name:gas+' ('+unit+')',type:'line',showSymbol:true,symbolSize:5,connectNulls:false,data}]
   });
 },[rows,channel]);
 const positions=rows.filter(r=>r.gps_fix===true&&r.gps_latitude!=null&&r.gps_longitude!=null),lat=positions.map(r=>r.gps_latitude!),lon=positions.map(r=>r.gps_longitude!),minX=Math.min(...lon),maxX=Math.max(...lon),minY=Math.min(...lat),maxY=Math.max(...lat),project=(r:Row)=>[20+(r.gps_longitude!-minX)/Math.max(.000001,maxX-minX)*360,160-(r.gps_latitude!-minY)/Math.max(.000001,maxY-minY)*140],points=positions.map(r=>project(r).join(',')).join(' '),last=positions.at(-1);
 return <div className="individual-charts extended-panels"><article><div className="panelheading"><h2>Emisiones de gases</h2>{keys.length>0&&<select aria-label="Gas de la gráfica" value={channel} onChange={e=>setSelected(e.target.value)}>{keys.map(k=><option key={k} value={k}>{k.replace('|',' · ')}</option>)}</select>}</div>{!keys.length&&<p className="muted">Esperando mediciones del analizador o sensor de gases.</p>}<div className="gas-readings">{gasValues.map(g=><div key={g.gas+g.unit}><span>{g.gas} <b>{g.value.toLocaleString('es-PE')} {g.unit}</b><small className="sample-time">Medido: {new Date(g.measured_at).toLocaleString('es-PE')}</small></span><span className={'badge '+gasLevel(g,limits)}>{levelText[gasLevel(g,limits)]}</span></div>)}</div>{channel&&<div ref={ref} className="chart smallchart"/>}<p className="chart-note">Últimos 2 minutos de lecturas · Cada punto corresponde a una medición recibida.</p></article><article><h2>GPS · posición y recorrido reciente</h2>{latest?.gps_fix===true?<><p className="sample-time">Medido: {new Date(latest.measured_at).toLocaleString('es-PE')}</p><p className="gps-position">Latitud {latest.gps_latitude?.toFixed(6)} · Longitud {latest.gps_longitude?.toFixed(6)}</p><dl className="gps-details"><dt>Velocidad</dt><dd>{latest.gps_speed_kmh?.toFixed(1)??'—'} km/h</dd><dt>Altitud</dt><dd>{latest.gps_altitude_m?.toFixed(1)??'—'} m</dd><dt>Precisión reportada</dt><dd>{latest.gps_accuracy_m?.toFixed(1)??'—'} m</dd><dt>Satélites</dt><dd>{latest.gps_satellites??'—'}</dd></dl></>:<p className="muted">{latest?.gps_fix===false?'El GPS reporta que no tiene una posición válida.':'Esperando posición del módulo GPS.'}</p>}{last&&<><svg viewBox="0 0 400 180" className="gps-track" role="img" aria-label="Recorrido relativo de posiciones GPS recientes"><path d="M20 20V160H380" stroke="#294963" fill="none"/>{positions.length>1&&<polyline points={points} fill="none" stroke="#53cba7" strokeWidth="2"/>}<circle cx={project(last)[0]} cy={project(last)[1]} r="5" fill="#f1bc42"/></svg><p className="chart-note">Trayectoria relativa sin mapa base · {positions.length} posiciones. Última posición recibida: {new Date(last.measured_at).toLocaleString('es-PE')}. No representa distancias a escala.</p></>}</article></div>;
}
export function ExtendedSettings({component,initial,editable,onSaved}:{component:string;initial:Record<string,any>;editable:boolean;onSaved:()=>void}){
 const [rules,setRules]=useState<GasLimit[]>(initial.gas_limits||[]),[message,setMessage]=useState('');useEffect(()=>{setRules(initial.gas_limits||[]);},[initial.gas_limits]);
 return <form className="extended-settings" onSubmit={async e=>{e.preventDefault();try{const form=new FormData(e.currentTarget),b:Record<string,any>={};for(const key of ['hydraulic_level_warning','hydraulic_level_critical','service_due_hours'])b[key]=form.get(key)===''?null:Number(form.get(key));b.gas_limits=rules;await request('thresholds/'+encodeURIComponent(component),b,'PUT');setMessage('Límites de nivel, horómetro y gases guardados.');onSaved();}catch(e){setMessage((e as Error).message);}}}><h3>Nivel hidráulico, horómetro y gases</h3><p className="muted">Los límites vacíos quedan desactivados. Valídalos con el fabricante y el responsable del equipo.</p>{[['hydraulic_level_warning','Nivel hidráulico bajo · advertencia %'],['hydraulic_level_critical','Nivel hidráulico bajo · crítico %'],['service_due_hours','Próximo mantenimiento · horómetro total h']].map(([key,label])=><label key={key}>{label}<input type="number" name={key} step="0.1" min="0" max={key==='service_due_hours'?10000000:100} defaultValue={initial[key]??''} disabled={!editable}/></label>)}<h3>Límites de gases</h3>{rules.map((rule,i)=><div className="gas-rule" key={i}><label>Gas<input value={rule.gas} pattern="[A-Z][A-Z0-9_]{0,23}" maxLength={24} placeholder="CO, CO2, NOX…" required disabled={!editable} onChange={e=>setRules(rules.map((r,j)=>j===i?{...r,gas:e.target.value.toUpperCase()}:r))}/></label><label>Unidad<select value={rule.unit} disabled={!editable} onChange={e=>setRules(rules.map((r,j)=>j===i?{...r,unit:e.target.value}:r))}>{['ppm','%vol','mg/m3'].map(u=><option key={u}>{u}</option>)}</select></label>{(['warning','critical'] as const).map(key=><label key={key}>{key==='warning'?'Advertencia':'Crítico'}<input type="number" required min="0" step="any" value={rule[key]} disabled={!editable} onChange={e=>setRules(rules.map((r,j)=>j===i?{...r,[key]:Number(e.target.value)}:r))}/></label>)}{editable&&<button type="button" onClick={()=>setRules(rules.filter((_,j)=>i!==j))}>Quitar límite</button>}</div>)}{!rules.length&&<p className="muted">Sin límites de gases configurados.</p>}{editable&&<><button type="button" disabled={rules.length>=16} onClick={()=>setRules([...rules,{gas:'',unit:'ppm',warning:0,critical:1}])}>Añadir límite de gas</button><button>Guardar límites adicionales</button></>}<p role="status">{message}</p></form>;
}
