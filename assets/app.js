import {AshbyPlot, esc, fmt, range, methodName, filteredClouds} from './plot.js';
import {loadConnectedSources, initConnections, renderConnectionStatus} from './connections.js';
import {initReportedCoverage} from './reported-coverage.js';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const safeUrl = value => {try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)?u.href:'';}catch{return '';}};
const external = (url,label,cls='') => safeUrl(url)?`<a class="${cls}" href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`:'';
const split = value => [...new Set(String(value||'').split(';').map(v=>v.trim()).filter(Boolean))];
const swatch = color => `<i class="swatch" style="--color:${/^#[0-9a-f]{6}$/i.test(color)?color:'#6e6e73'}" aria-hidden="true"></i>`;
let data,sourceMap,recordMap,connected={sources:[],records:[],clouds:[],classes:[],meta:{counts:{records:0,clouds:0,plotted:0}}};
function refreshEvidenceMaps(){
  sourceMap=new Map(data.sources.map(s=>[s.source_id,s]));
  for(const s of connected.sources)sourceMap.set(`EXP-SOURCE-${s.id}`,{...s,connected:true});
  recordMap=new Map([...data.records,...connected.records].map(r=>[r.id,r]));
}
function toast(message){const el=$('#toast');el.textContent=message;el.classList.add('visible');setTimeout(()=>el.classList.remove('visible'),2600);}
function property(value,lo,hi){return Number.isFinite(value)?fmt(value):range(lo,hi);}
function compiledCeramicContext(item){
  return item?.evidenceGroup==='compiled_ceramic_ranges'?`<div class="detail-section"><h3>${esc(item.evidenceLabel)}</h3><p>${esc(item.evidenceNote)}</p><a class="text-link" href="methods.html#ceramic-ranges">How to read these ranges →</a></div>`:'';
}
function compiledCeramicNote(){
  const source=data.sources.find(s=>s.evidenceGroup==='compiled_ceramic_ranges'),c=data.meta.counts;
  if(!source||!c.compiledCeramicSummaries)return '';
  return `<strong>${esc(source.evidenceLabel)}.</strong> The ${c.compiledCeramicSummaries} summary records are included in the catalogue and cloud totals, separately from the ${c.metallicReportedPairs} paired metallic entries. ${esc(source.evidenceNote)} <a href="sources.html#${esc(source.source_id)}">Source and records →</a>`;
}
function recordMetrics(r,plot=false){return `<div class="property-grid"><div><small>${plot?'HEL used on map':'Reported HEL'}</small><strong>${plot?range(r.plotHelMin,r.plotHelMax):property(r.hel,r.helMin,r.helMax)}</strong><span class="unit">GPa</span></div><div><small>${plot?'Spall used on map':'Reported spall'}</small><strong>${plot?range(r.plotSpallMin,r.plotSpallMax):property(r.spall,r.spallMin,r.spallMax)}</strong><span class="unit">GPa</span></div></div>`;}
function recordProvenance(r,compact=false){
  const readable=value=>String(value||'').replaceAll('_',' ');
  const rows=[['Observation',r.observationKind],['Experimental basis',r.evidenceBasis],['Source review',r.sourceReviewStatus]].filter(([,v])=>v);
  if(!rows.length&&!r.stressDefinition&&!r.reportedDerivation&&!(r.connected&&(r.reportedValues||r.sourceSha256)))return '';
  const definition=r.stressDefinition?`<p><strong>Stress definition</strong><br>${esc(r.stressDefinition)}</p>`:'';
  if(compact)return `${rows.length?`<p>${rows.map(([k,v])=>`${esc(k)}: ${esc(readable(v))}`).join(' · ')}</p>`:''}${definition}`;
  const units=r.sourceUnits?`<p>Original units: ${esc(typeof r.sourceUnits==='object'?JSON.stringify(r.sourceUnits):r.sourceUnits)}</p>`:'';
  const original=r.connected&&r.reportedValues?`<p><strong>Values as reported</strong></p><pre class="connected-reported-values">${esc(typeof r.reportedValues==='object'?JSON.stringify(r.reportedValues,null,2):r.reportedValues)}</pre>`:'';
  const hash=r.connected&&r.sourceSha256?`<p class="connected-source-hash"><strong>Source SHA-256</strong><br>${esc(r.sourceSha256)}</p>`:'';
  const reduction=r.reportedDerivation&&r.reportedDerivation!==r.stressDefinition?`<p>${esc(r.reportedDerivation)}</p>`:'';
  return `<div class="detail-section"><h3>Measurement definitions and source review</h3>${definition}<dl>${rows.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(readable(v))}</dd>`).join('')}</dl>${units}${original}${hash}${reduction}</div>`;
}
function coverageRows(){const c=data.meta.counts;return [['Registered sources',c.registeredSources],['Sources with dynamic records',c.dynamicSources],['Reported positive same-shot rows',c.reportedPairs],['Visually verified same-shot pairs',c.verifiedPairs],['Summary records',c.summaryRecords],['Plotted records with reported coordinates',c.reportedCloudRecords],['Plotted records with inferred coordinates',c.inferredCloudRecords],['Records missing a counterpart',c.unresolved],['Reported zero spall',c.zero],['Reviewed exclusions',c.excluded],['All dynamic evidence records',c.records]].map(([label,n])=>`<div class="ledger-row"><span>${label}</span><strong>${n}</strong></div>`).join('');}
function coverageNote(){const c=data.coverage.counts;return `${c.metallicRecords.toLocaleString()} of ${c.records.toLocaleString()} dynamic records (${c.metallicRecordSharePercent}%) belong to metallic classes, including ${c.metallicVerifiedPairs.toLocaleString()} of ${c.verifiedPairs.toLocaleString()} visually verified pairs. Class coverage is uneven. Registering a paper, recording a summary or filling a missing coordinate does not add a same-shot measurement.`;}
function coverageTable(){return `<div class="coverage-table-wrap"><table class="coverage-table"><caption>Dynamic records by material class. A source may cover more than one class.</caption><thead><tr><th scope="col">Class</th><th scope="col">Registered sources</th><th scope="col">Sources with dynamic records</th><th scope="col">Dynamic records</th><th scope="col">Reported same-shot rows</th><th scope="col">Visually verified pairs</th><th scope="col">Summary records</th><th scope="col">Plotted records with inferred coordinates</th></tr></thead><tbody>${data.coverage.classes.map(c=>`<tr><th scope="row">${esc(c.class)}</th>${['registeredSources','dynamicSources','records','reportedPairs','verifiedPairs','summaryRecords','inferredCloudRecords'].map(k=>`<td>${c[k].toLocaleString()}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;}
function recordConditions(r,compact=false){
  const quantity=(value,unit)=>Number.isFinite(value)?`${fmt(value)} ${unit}`:null;
  const conditions=[['Loading',r.loading],['Temperature',quantity(r.temperatureC,'°C')],['Peak shock stress',quantity(r.peakStressGPa,'GPa')],['Pulse duration',quantity(r.pulseDurationNs,'ns')],['Compression strain rate',quantity(r.compressionStrainRate,'s⁻¹')],['Tensile strain rate',quantity(r.strainRate,'s⁻¹')],['Unloading strain rate (as reported)',quantity(r.unloadingStrainRate,'s⁻¹')],['Target thickness',quantity(r.targetThicknessMm,'mm')],['Flyer thickness',quantity(r.flyerThicknessMm,'mm')]];
  if(r.noSpallObserved)conditions.unshift(['Spall outcome','No spall observed; strength not measured']);
  if(compact)return `<p>${conditions.filter(([,v])=>v).map(([k,v])=>`${esc(k)}: ${esc(v)}`).join(' · ')}</p>`;
  const definitions=[['Reported rate definition',r.strainRateDefinition],['Compression rate definition',r.compressionStrainRateDefinition],['Unloading rate definition',r.unloadingStrainRateDefinition]].filter(([,v])=>v);
  return `<dl>${conditions.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v||'Unreported')}</dd>`).join('')}</dl>${definitions.map(([k,v])=>`<p>${esc(k)}: ${esc(v)}</p>`).join('')}`;
}

async function boot(){
  const menu=$('.menu-button');menu.addEventListener('click',()=>{const open=menu.getAttribute('aria-expanded')!=='true';menu.setAttribute('aria-expanded',open);$('#main-nav').classList.toggle('open',open);});
  try{
    const response=await fetch(new URL('../data/catalogue.json',import.meta.url),{cache:'no-cache'});
    if(!response.ok)throw new Error(`Data request returned ${response.status}`);
    data=await response.json();
    if($('#main-plot')||$('#connection-form'))connected=await loadConnectedSources();
    refreshEvidenceMaps();
    renderConnectionStatus(connected);
    initConnections(connected);
    $$('[data-count]').forEach(el=>el.textContent=data.meta.counts[el.dataset.count]?.toLocaleString()??'—');
    $$('[data-coverage-note]').forEach(el=>el.textContent=coverageNote());
    $$('[data-compiled-ceramic-note]').forEach(el=>{const note=compiledCeramicNote();el.innerHTML=note;el.hidden=!note;});
    if($('#source-coverage'))$('#source-coverage').innerHTML=coverageTable();
    $$('[data-minimum-span]').forEach(el=>el.textContent=data.meta.minimumSpanDecades);
    $$('[data-build-note]').forEach(el=>el.textContent=`Literature review: ${data.meta.reviewDate} · Data revision ${data.meta.dataHash.slice(0,10)} · ${data.meta.counts.records} original records · Literature only`);
    if($('#hero-plot')){
      const plot=new AshbyPlot($('#hero-plot'),{preview:true,onSelect:id=>{location.href=`explore.html?material=${encodeURIComponent(data.clouds.find(c=>c.id===id).material)}`;}});
      plot.setData(data.clouds);
    }
    if($('#main-plot'))initExplorer();
    if($('#reported-coverage')){
      initReportedCoverage($('#reported-coverage'),data,{renderRecord,sourceBlock});
      if(location.hash==='#reported-coverage')$('#reported-coverage').scrollIntoView();
    }
    if($('#source-list'))initSources();
    if($('#methods-coverage')){
      $('#methods-coverage').innerHTML=coverageRows();
      $('#model-summary').innerHTML=data.models.map(m=>`<details><summary>${esc(m.Model_ID)} · ${esc(m.Proxy_Material)}</summary><p>Yield-strength input: ${fmt(m.Yield_Min_MPa)}–${fmt(m.Yield_Max_MPa)} MPa. HEL estimated under this model: ${range(m.HEL_Estimate_Min_GPa,m.HEL_Estimate_Max_GPa)} GPa.</p><p>${esc(m.Limitations)}</p>${external(m.Yield_URL,`${m.Yield_Citation} — yield input`)}${external(m.Nu_URL,`${m.Nu_Citation} — elastic input`)}</details>`).join('');
    }
    document.documentElement.dataset.ready='true';
  }catch(error){
    const notice=document.createElement('div');notice.className='load-error page-width';notice.setAttribute('role','alert');
    notice.innerHTML='<strong>The literature data could not be loaded.</strong><br>For a local copy, build the site and serve it over HTTP, then reload. Run <code>python scripts/build_website.py</code> and <code>python -m http.server 8000 --directory _site</code>.';
    $('#main').prepend(notice);console.error(error);
  }
}

function initExplorer(){
  const params=new URLSearchParams(location.search);
  const state={layer:['literature','connected','both'].includes(params.get('layer'))?params.get('layer'):'literature',view:params.get('view')==='pairs'?'pairs':'clouds',class:params.get('class')||'',evidence:params.get('evidence')||'all',q:params.get('q')||'',source:params.get('source')||'',material:params.get('material')||'',selected:params.get('record')||'',labels:true};
  if(!['all','reported','inferred'].includes(state.evidence))state.evidence='all';
  let objects=[],activeRecords=[];
  const plot=new AshbyPlot($('#main-plot'),{onSelect:select});
  const classFilter=$('#class-filter');
  let classRows=[];
  function updateClasses(){
    classRows=[...new Map([...data.classes,...connected.classes].map(c=>[c.Material_Class,c])).values()];
    classFilter.replaceChildren(new Option('All material classes',''));
    for(const c of classRows)classFilter.append(new Option(c.Material_Class,c.Material_Class));
    if(!classRows.some(c=>c.Material_Class===state.class))state.class='';
    classFilter.value=state.class;
  }
  updateClasses();
  const connectedPlotData=()=>({...connected,meta:{...connected.meta,minimumSpanDecades:data.meta.minimumSpanDecades}});
  $('#data-layer').value=state.layer;classFilter.value=state.class;$('#evidence-filter').value=state.evidence;$('#plot-search').value=state.q;
  if(state.material&&!state.q)$('#plot-search').value=state.material;
  function syncUrl(){
    const p=new URLSearchParams();if(state.layer!=='literature')p.set('layer',state.layer);if(state.view==='pairs')p.set('view','pairs');if(state.class)p.set('class',state.class);if(state.evidence!=='all')p.set('evidence',state.evidence);if(state.q)p.set('q',state.q);if(state.source)p.set('source',state.source);if(state.material)p.set('material',state.material);if(state.selected){if(state.view==='pairs'||recordMap.has(state.selected))p.set('record',state.selected);else{const c=objects.find(c=>c.id===state.selected);if(c)p.set('material',c.material);}}
    history.replaceState(null,'',location.pathname+(p.size?'?'+p.toString():'')+location.hash);
  }
  function matches(r){
    if(state.class&&r.class!==state.class||state.source&&r.sourceId!==state.source||state.material&&r.material!==state.material)return false;
    if(state.evidence==='reported'&&r.inferred||state.evidence==='inferred'&&!r.inferred)return false;
    const q=state.q.toLocaleLowerCase().trim();if(q&&!`${r.material} ${r.state} ${r.citation} ${r.id} ${r.sourceId}`.toLocaleLowerCase().includes(q))return false;
    return true;
  }
  function render({reset=true}={}){
    const layerRecords=state.layer==='literature'?data.records:state.layer==='connected'?connected.records:[...data.records,...connected.records];
    activeRecords=layerRecords.filter(r=>r.status==='positive_cloud'&&matches(r));
    if(state.view==='pairs'){
      const colors=new Map(classRows.map(c=>[c.Material_Class,c.Color_Hex]));
      objects=activeRecords.filter(r=>r.verified&&r.hel>0&&r.spall>0).map(r=>({...r,color:colors.get(r.class)}));
    }else objects=[...(state.layer==='connected'?[]:filteredClouds(data,activeRecords.filter(r=>!r.connected))),...(state.layer==='literature'?[]:filteredClouds(connectedPlotData(),activeRecords.filter(r=>r.connected)))];
    if(state.material&&!state.selected){const c=objects.find(o=>o.material===state.material);if(c)state.selected=c.id;}
    if(state.selected&&!objects.some(o=>o.id===state.selected)&&!activeRecords.some(r=>r.id===state.selected))state.selected='';
    plot.setData(objects,{reset,labels:state.labels,selected:recordMap.has(state.selected)&&state.view==='clouds'?recordMap.get(state.selected).cloudId:state.selected});
    $$('[data-view]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===state.view));
    $('#evidence-filter').disabled=state.view==='pairs';
    $('[data-view="pairs"]').textContent=state.layer==='literature'?'Verified pairs':'Same-experiment pairs';
    const count=state.view==='pairs'?`${objects.length} ${state.layer==='literature'?'verified same-shot':'same-experiment'} pairs`:`${objects.length} material clouds · ${activeRecords.length} original records`;
    $('#map-count').textContent=count+(state.source?` · source ${state.source}`:'');
    const layerNote=$('#connected-layer-note');layerNote.hidden=state.layer==='literature';
    layerNote.innerHTML=state.layer==='literature'?'':`<strong>Connected experiments are a separate data layer.</strong> ${connected.records.length?'Each record retains its collection, material state and source. Literature totals and machine-learning analyses use the literature layer.':'No approved experimental pairs are currently available. Sources and held records are listed below.'} <a href="#connected-status-section">View collection status ↓</a>`;
    $('#result-title').textContent=state.view==='pairs'?'Measurements in view':'Materials in view';$('#result-count').textContent=`${objects.length} selectable ${state.view==='pairs'?'records':'materials'}`;
    $('#material-results').innerHTML=objects.length?objects.map(o=>`<button class="material-row" type="button" data-select="${esc(o.id)}" aria-pressed="${o.id===state.selected}">${swatch(o.color)}<span><strong>${esc(o.material)}</strong><small>${state.view==='pairs'?`${esc(o.citation)} · ${esc(o.id)} · HEL ${fmt(o.hel)}, spall ${fmt(o.spall)} GPa`:`${o.connected?'Connected · ':''}${esc(o.class)} · ${o.count} records · ${o.sourceIds.length} sources${o.inferred?` · ${o.inferred} inferred`:''}`}</small></span></button>`).join(''):'<p class="no-results">No supported data match these filters. Change the class or clear the search. Records with missing counterparts remain in the source library.</p>';
    $('#class-legend').innerHTML=classRows.map(c=>`<button class="legend-button" type="button" data-class="${esc(c.Material_Class)}" aria-pressed="${state.class===c.Material_Class}">${swatch(c.Color_Hex)}${esc(c.Material_Class)}</button>`).join('');
    renderSelection();syncUrl();
  }
  function renderSelection(){
    const panel=$('#selection-panel');
    if(!state.selected){
      panel.innerHTML=`<div class="empty-selection"><svg viewBox="0 0 90 65" aria-hidden="true"><path d="M10 5v48h70" stroke="#bcbcc4" fill="none"/><ellipse cx="44" cy="29" rx="27" ry="12" transform="rotate(-28 44 29)" fill="#e4ecf4" stroke="#7b9ab7"/><path d="m63 29 8 20 3-8 9-2Z" fill="#fafafb" stroke="#52525b"/></svg><h2>Inspect a cloud or measurement</h2><p>Select a ${state.view==='pairs'?'measurement':'material cloud'} to see its values, material state and sources.</p><button class="quiet-button" id="select-example" type="button">${objects.length?'Open the first result →':'Clear filters →'}</button></div>`;return;
    }
    const record=recordMap.get(state.selected);
    if(record){panel.innerHTML=renderRecord(record,state.view==='clouds');return;}
    const cloud=objects.find(o=>o.id===state.selected);if(!cloud){state.selected='';renderSelection();return;}
    const members=cloud.recordIds.map(id=>recordMap.get(id)).filter(Boolean);
    const donors=[...new Set(members.flatMap(r=>split(r.helDonors).concat(split(r.spallDonors))).map(id=>id.replace('LIT:','')))];
    const donorSources=[...new Set(donors.map(id=>recordMap.get(id)?.sourceId).filter(Boolean))].filter(id=>!cloud.sourceIds.includes(id));
    panel.innerHTML=`<button class="detail-close" type="button" data-close aria-label="Clear selection">×</button><p class="eyebrow">${esc(cloud.class)} · ${esc(cloud.id)}</p><h2>${esc(cloud.material)}</h2><p class="state-text">${cloud.connected?'Connected experimental collection':'HEL and spall ranges across the records in this cloud'}</p><div class="property-grid"><div><small>HEL range</small><strong>${range(cloud.helMin,cloud.helMax)}</strong><span class="unit">GPa</span></div><div><small>Spall range</small><strong>${range(cloud.spallMin,cloud.spallMax)}</strong><span class="unit">GPa</span></div></div><div class="detail-stat">${cloud.count} original records · ${cloud.sourceIds.length} direct sources<br>${cloud.verified} ${cloud.connected?'same-experiment':'verified'} pairs · ${cloud.inferred} records with inferred coordinates</div><span class="detail-badge">${cloud.basis==='yield_model'?'Includes HEL estimated from yield strength':cloud.basis==='matched_or_substituted'?'Includes matched or substituted coordinates':'Reported coordinates'}</span>${cloud.padded?'<span class="detail-badge">Minimum drawing width applied</span>':''}${compiledCeramicContext(members.find(r=>r.evidenceGroup==='compiled_ceramic_ranges'))}<div class="detail-section"><h3>${cloud.connected?'Collections in this cloud':'Publications in this cloud'}</h3>${cloud.sourceIds.map(id=>sourceBlock(id,members.filter(r=>r.sourceId===id).length)).join('')}</div>${donorSources.length?`<div class="detail-section"><h3>Donor sources for missing values</h3>${donorSources.map(id=>sourceBlock(id)).join('')}</div>`:''}<div class="detail-section"><h3>Records in this cloud</h3>${members.map(r=>`<button class="record-link" data-record="${esc(r.id)}" type="button">${esc(r.id)} · ${esc(r.citation)}<small>${esc(r.state||'Material state unreported')} · ${esc(r.connected?'Same-experiment measurement':methodName(r.completion))}</small></button>`).join('')}</div><div class="detail-section"><p>The ranges above describe the input values. The ellipse may extend beyond them to enclose the bounds. It does not represent a confidence region.</p><a class="text-link" href="methods.html#geometry">Cloud geometry →</a></div>`;
  }
  function select(id){state.selected=id;plot.selected=recordMap.has(id)&&state.view==='clouds'?recordMap.get(id).cloudId:id;plot.draw();renderSelection();$$('[data-select]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.select===id));syncUrl();}
  function clear(){Object.assign(state,{class:'',q:'',source:'',material:'',evidence:'all',selected:''});classFilter.value='';$('#plot-search').value='';$('#evidence-filter').value='all';render();}
  $('#selection-panel').addEventListener('click',event=>{
    const r=event.target.closest('[data-record]');if(r){select(r.dataset.record);$('#selection-panel').scrollTop=0;return;}
    if(event.target.closest('[data-close]')){state.selected='';render({reset:false});}
    const back=event.target.closest('[data-back-cloud]');if(back)select(back.dataset.backCloud);
    if(event.target.closest('#select-example')){objects.length?select(objects[0].id):clear();}
  });
  $('#material-results').addEventListener('click',event=>{const b=event.target.closest('[data-select]');if(b){select(b.dataset.select);if(innerWidth<850)$('#selection-panel').scrollIntoView({behavior:'smooth',block:'nearest'});}});
  $('#data-layer').addEventListener('change',()=>{state.layer=$('#data-layer').value;state.selected='';state.source='';state.material='';render();});
  classFilter.addEventListener('change',()=>{state.class=classFilter.value;state.selected='';render();});
  $('#evidence-filter').addEventListener('change',()=>{state.evidence=$('#evidence-filter').value;state.selected='';render();});
  $('#plot-search').addEventListener('input',()=>{state.q=$('#plot-search').value;state.material='';state.selected='';render();});
  $('#class-legend').addEventListener('click',event=>{const b=event.target.closest('[data-class]');if(b){state.class=state.class===b.dataset.class?'':b.dataset.class;classFilter.value=state.class;state.selected='';render();}});
  $$('[data-view]').forEach(b=>b.addEventListener('click',()=>{state.view=b.dataset.view;state.selected='';if(state.view==='pairs')state.evidence='all';$('#evidence-filter').value=state.evidence;render();}));
  $('#clear-filters').addEventListener('click',clear);
  $('#show-labels').addEventListener('change',()=>{state.labels=$('#show-labels').checked;plot.labels=state.labels;plot.draw();});
  $('#zoom-in').addEventListener('click',()=>plot.zoom(1/1.4));$('#zoom-out').addEventListener('click',()=>plot.zoom(1.4));$('#zoom-reset').addEventListener('click',()=>plot.reset());
  $('#share-view').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(location.origin+location.pathname+location.search);toast('Link copied, including filters and selection.');}catch{toast('Copy the current address to share this view.');}});
  $('#export-svg').addEventListener('click',()=>plot.download(`dynamic-ashby-${state.view}.svg`));
  $('#coverage-ledger').innerHTML=coverageRows()+`<div class="detail-section"><h3>Material class · clouds / total records</h3>${data.classes.map(c=>`<div class="coverage-class"><span>${swatch(c.Color_Hex)}${esc(c.Material_Class)}</span><span>${c.N_Material_Clouds} / ${c.N_Original_Records}</span></div>`).join('')}</div>`;
  document.addEventListener('ashby-connected-update',event=>{
    const updated=event.detail;
    if(updated.generatedAt===connected.generatedAt&&!updated.loadError)return;
    connected=updated;refreshEvidenceMaps();updateClasses();render({reset:false});
  });
  render();
}

function sourceBlock(id,count){
  const s=sourceMap.get(id);if(!s)return '';
  if(s.connected)return `<div class="detail-source">${external(s.url,s.label||s.id,'citation-link')}<small>Connected collection · ${esc(s.id)}</small><small>Status: ${esc(String(s.status||'unconfigured').replaceAll('_',' '))}</small>${s.lastSuccess?`<small>Last successful update: ${esc(new Date(s.lastSuccess).toLocaleString())}</small>`:''}<a href="contribute.html#connected-source-${encodeURIComponent(s.id)}" class="text-link">Collection status →</a></div>`;
  return `<div class="detail-source">${external(s.url,s.citation_label||`${s.authors} (${s.year})`,'citation-link')}<small>${esc(s.source_id)}${count?` · ${count} records in this view`:''}</small><a href="sources.html#${encodeURIComponent(id)}" class="text-link" style="font-size:10px">Publication details →</a></div>`;
}

function renderRecord(r,showBack=false,reportedLabel=''){
  let inference='';
  if(r.inferred&&!reportedLabel){
    inference=`<div class="detail-section"><h3>Inferred coordinates used on the map</h3>${recordMetrics(r,true)}<p>${esc(r.assumptions||'See the donor records and model inputs below.')}</p>${['hel','spall'].map(metric=>`<h3>${metric==='hel'?'HEL':'Spall'} basis: ${esc((r[metric+'Basis']||'').replaceAll('_',' '))}</h3><p>${esc(r[metric+'Citations'])}<br>${esc(r[metric+'Locators'])}</p>${split(r[metric+'Urls']).map(url=>external(url,'Open input source','citation-link')).join('')}${split(r[metric+'Donors']).map(id=>`<button type="button" class="record-link" data-record="${esc(id.replace('LIT:',''))}">View donor record ${esc(id)}</button>`).join('')}`).join('')}${r.modelId?`<p>Model: ${esc(r.modelId)}. <a href="methods.html#completion">Assumptions and limitations →</a></p>`:''}</div>`;
  }
  return `${showBack&&r.cloudId?`<button type="button" class="back-link" data-back-cloud="${esc(r.cloudId)}">← Back to material cloud</button>`:''}<button class="detail-close" type="button" data-close aria-label="Clear selection">×</button><p class="eyebrow">${esc(r.class)} · ${esc(r.id)}</p><h2>${esc(r.material)}</h2><p class="state-text">${esc(r.state||'Material state unreported')}</p><span class="detail-badge">${esc(r.evidenceLabel||reportedLabel||(r.connected?'Connected experimental measurement':methodName(r.completion)))}</span>${r.shot?`<span class="detail-badge">Shot ${esc(r.shot)}</span>`:''}${recordMetrics(r)}${compiledCeramicContext(r)}<div class="detail-section"><h3>${r.connected?'Experimental data source':'Original publication'}</h3>${sourceBlock(r.sourceId)}${r.connected?external(r.url,'Open this dataset','citation-link'):''}<p><strong>Location in source</strong><br>${esc(r.locator||'Unreported')}</p><p>${esc(r.extraction||'')}</p></div>${recordProvenance(r)}${inference}<div class="detail-section"><h3>Test conditions</h3>${recordConditions(r)}</div><div class="detail-section"><h3>Reported uncertainty</h3><p>HEL: ${Number.isFinite(r.helUncertainty)?`±${fmt(r.helUncertainty)} GPa`:'unreported'}<br>Spall: ${Number.isFinite(r.spallUncertainty)?`±${fmt(r.spallUncertainty)} GPa`:'unreported'}</p><p>${esc(r.uncertaintyDefinition||'Definition unreported')}</p></div>${r.notes?`<div class="detail-section"><h3>Record notes</h3><p>${esc(r.notes)}</p></div>`:''}`;
}

function initSources(){
  const search=$('#source-search'),status=$('#source-status'),classFilter=$('#source-class');
  [...new Set([...data.classes.map(c=>c.Material_Class),...data.sources.flatMap(s=>s.material_classes||[])])].sort().forEach(name=>classFilter.append(new Option(name,name)));
  const params=new URLSearchParams(location.search);search.value=params.get('q')||'';
  if([...status.options].some(o=>o.value===params.get('status')))status.value=params.get('status');
  function render(){
    const q=search.value.toLocaleLowerCase().trim(),kind=status.value,cls=classFilter.value;
    const sources=data.sources.filter(s=>{
      const materials=data.records.filter(r=>r.sourceId===s.source_id).map(r=>`${r.material} ${r.state}`).join(' ');
      return (!q||`${s.title} ${s.authors} ${s.citation_label} ${s.doi} ${s.source_id} ${s.material_classes?.join(' ')} ${materials} ${(s.properties||[]).join(' ')}`.toLocaleLowerCase().includes(q))&&(!cls||s.material_classes?.includes(cls)||data.records.some(r=>r.sourceId===s.source_id&&r.class===cls))&&(kind==='all'||kind==='extracted'&&(s.records>0||s.propertyValues>0)||kind==='dynamic'&&s.records>0||kind==='paired'&&s.evidenceCounts.reportedPairs>0||kind==='verified'&&s.verified>0||kind==='properties'&&s.propertyValues>0||kind==='no-dynamic'&&s.records===0||kind==='pending'&&s.records===0&&!(s.propertyValues>0));
    }).sort((a,b)=>(b.year||0)-(a.year||0)||a.source_id.localeCompare(b.source_id));
    $('#source-count').textContent=`${sources.length} of ${data.sources.length} registered sources`;
    $('#source-list').innerHTML=sources.length?sources.map(s=>{
      const records=data.records.filter(r=>r.sourceId===s.source_id);
      const propertyEvidence=s.propertyValues>0?`<p class="source-note">${esc(s.propertyValues)} reviewed property values. ${esc((s.properties||[]).join('; '))}.</p><p class="source-note"><a href="static-dynamic.html">Compare static and dynamic properties →</a> · <a href="data/experimental-properties.csv" download>Download reviewed properties ↓</a></p>`:'';
      return `<article class="source-item" id="${esc(s.source_id)}"><div class="source-id"><span class="source-year">${esc(s.year||'—')}</span>${esc(s.source_id)}</div><div><h2>${esc(s.title)}</h2><p class="source-citation">${esc(s.citation_label||s.authors)}${s.doi?` · DOI ${esc(s.doi)}`:''}</p><div class="source-tags">${(s.material_classes||[]).map(c=>`<span>${esc(c)}</span>`).join('')}<span>${s.records} dynamic evidence records</span>${s.propertyValues>0?`<span>${esc(s.propertyValues)} reviewed property values</span>`:''}${s.verified?`<span>${s.verified} visually verified pairs</span>`:''}</div>${compiledCeramicContext(s)}${records.length?`<details><summary>View extracted dynamic records (${records.length})</summary><div class="source-records">${records.map(r=>`<div class="source-record"><span>${esc(r.id)}</span><div><strong>${esc(r.material)}</strong> · ${esc(r.state||'State unreported')}<p>Reported HEL: ${property(r.hel,r.helMin,r.helMax)} GPa · Spall: ${property(r.spall,r.spallMin,r.spallMax)} GPa</p><p>${esc(r.locator)} · Pairing: ${esc(String(r.pairKind||'Unreported').replaceAll('_',' '))} · ${esc(methodName(r.completion))}</p>${recordConditions(r,true)}${recordProvenance(r,true)}${r.status!=='positive_cloud'?`<p>${esc(r.status.replaceAll('_',' '))}: ${esc(r.unresolved||r.exclusion||r.notes)}</p>`:`<a href="explore.html?${r.verified?'view=pairs&record='+encodeURIComponent(r.id):'material='+encodeURIComponent(r.material)+'&record='+encodeURIComponent(r.id)}">Show this record on the map →</a>`}</div></div>`).join('')}</div></details>`:`<p class="source-note">No dynamic records extracted. ${esc(s.next_action||'Check its extraction status and any reviewed property values below.')}</p>`}${propertyEvidence}</div><div class="source-actions">${external(s.url,'Open paper')}${s.full_text_url&&s.full_text_url!==s.url?external(s.full_text_url,'Full text'):''}${records.some(r=>r.status==='positive_cloud')?`<a href="explore.html?source=${encodeURIComponent(s.source_id)}">Show on map →</a>`:''}<small>${esc(String(s.status||'Registered').replaceAll('_',' '))}</small></div></article>`;
    }).join(''):'<p class="no-results">No papers match these filters. Try another author, material or extraction status.</p>';
  }
  search.addEventListener('input',render);status.addEventListener('change',render);classFilter.addEventListener('change',render);render();
  if(location.hash){const el=document.getElementById(decodeURIComponent(location.hash.slice(1)));if(el)el.scrollIntoView();}
}

boot();
