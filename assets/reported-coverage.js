import {AshbyPlot, enclosure, esc, range} from './plot.js';

const pairRoles = new Set(['shot_pair', 'xml_shot_pair']);
const markers = {shot_pair:'diamond', xml_shot_pair:'open-diamond', scalar_summary:'square'};
const roleLabels = {
  shot_pair:'PDF-checked same-shot pair', xml_shot_pair:'XML-reviewed same-shot pair',
  scalar_summary:'Published summary', summary_range:'Reported study range',
  marginal:'Independent reported values', zero_spall:'Reported zero spall',
};

function reportedMarks(records, minimumSpan) {
  const groups = new Map();
  const marks = records.map(record => {
    const {role, helMin, helMax, spallMin, spallMax, interval} = record;
    if (pairRoles.has(role)) {
      const key = JSON.stringify([record.class, record.material]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(record);
    }
    const marker = markers[role];
    const label = record.evidenceLabel || (interval ? 'Independent interval envelope' : roleLabels[role]);
    return {...record, marker, hel:marker?helMin:null, spall:marker?spallMin:null,
      marginal:role==='marginal', zero:role==='zero_spall', segment:role==='summary_range',
      evidenceLabel:record.evidenceLabel?label:`${label} · ${record.citation}`, alpha:.065,
      boundary:interval?enclosure([helMin,helMax,spallMin,spallMax],minimumSpan):null};
  });
  for (const [key, group] of groups) {
    if (new Set(group.map(r => `${r.helMin},${r.spallMin}`)).size < 2) continue;
    const {material, class: materialClass, color} = group[0];
    const helMin = Math.min(...group.map(r => r.helMin)), helMax = Math.max(...group.map(r => r.helMax));
    const spallMin = Math.min(...group.map(r => r.spallMin)), spallMax = Math.max(...group.map(r => r.spallMax));
    marks.push({id:`paired-cloud:${key}`, material, class:materialClass, color,
      helMin, helMax, spallMin, spallMax, count:group.length, alpha:.095,
      evidenceLabel:`${group.length} same-shot records in this envelope`,
      members:group, boundary:enclosure([helMin,helMax,spallMin,spallMax],minimumSpan)});
  }
  return marks;
}

function matchesEvidence(record, filter) {
  if (filter === 'pairs') return pairRoles.has(record.role);
  if (filter === 'summaries') return record.role === 'scalar_summary' || record.role === 'summary_range' || record.evidenceGroup === 'compiled_ceramic_ranges';
  if (filter === 'zero') return record.role === 'zero_spall';
  return !filter || record.role === filter;
}

export function initReportedCoverage(section, data, {renderRecord, sourceBlock}) {
  if (!Array.isArray(data.reportedOverlay)) return;
  const get = selector => section.querySelector(selector);
  const plotContainer = get('#reported-plot');
  if (!plotContainer) return;
  const search = get('#reported-search'), classFilter = get('#reported-class');
  const evidence = get('#reported-evidence'), labels = get('#reported-labels');
  const panel = get('#reported-selection');
  const recordById = new Map(data.records.map(record => [record.id,record]));
  const sourceById = new Map(data.sources.map(source => [source.source_id,source]));
  const records = data.reportedOverlay.flatMap(mark => {
    const record = recordById.get(mark.id);
    return record ? [{...record, ...mark}] : [];
  });
  for (const materialClass of [...new Set(records.map(record => record.class))].sort()) {
    classFilter.add(new Option(materialClass,materialClass));
  }
  let selected = '', marks = [];
  const plot = new AshbyPlot(plotContainer, {marginals:true, ratios:data.meta.reportedRatioGuides, onSelect:select});
  plot.svg.setAttribute('aria-label','Reported Spall Strength and HEL, logarithmic axes in GPa');

  function selectionMarkup(mark) {
    if (!mark) return '<p>Select a point, envelope or strip measurement to inspect its source.</p>';
    if (!mark.members) return renderRecord(recordById.get(mark.id),false,roleLabels[mark.role]);
    const sourceCounts = new Map();
    for (const record of mark.members) sourceCounts.set(record.sourceId,(sourceCounts.get(record.sourceId)||0)+1);
    const publications = [...sourceCounts].map(([id,count])=>sourceBlock(id,count)).join('');
    const observations = mark.members.map(record => `<button type="button" class="record-link" data-reported-record="${esc(record.id)}">${esc(record.citation)} · ${esc(record.id)}<small>${esc(record.state)} · HEL ${esc(range(record.helMin,record.helMax))} GPa · spall ${esc(range(record.spallMin,record.spallMax))} GPa</small></button>`).join('');
    return `<button type="button" class="detail-close" data-close aria-label="Clear selection">×</button>
      <p class="eyebrow">${esc(mark.class)} · paired-data envelope</p><h2>${esc(mark.material)}</h2>
      <div class="property-grid"><div><small>Reported HEL range</small><strong>${esc(range(mark.helMin,mark.helMax))}</strong><span class="unit">GPa</span></div><div><small>Reported spall range</small><strong>${esc(range(mark.spallMin,mark.spallMax))}</strong><span class="unit">GPa</span></div></div>
      <div class="detail-section"><h3>Publications in this envelope</h3>${publications}</div>
      <div class="detail-section"><h3>Same-shot records</h3>${observations}</div>`;
  }

  function select(id) {
    selected = id;
    panel.innerHTML = selectionMarkup(marks.find(mark => mark.id === id));
    panel.scrollTop = 0;
    plot.setData(marks,{reset:false,labels:labels.checked,selected});
  }

  function render() {
    const query = search.value.trim().toLocaleLowerCase();
    const visible = records.filter(record => {
      const source = sourceById.get(record.sourceId);
      const text = `${record.material} ${record.state} ${record.citation} ${record.id} ${record.sourceId} ${source?.title||''}`;
      return (!classFilter.value || record.class === classFilter.value) && matchesEvidence(record,evidence.value) &&
        (!query || text.toLocaleLowerCase().includes(query));
    });
    marks = reportedMarks(visible,data.meta.minimumSpanDecades);
    selected = '';
    panel.innerHTML = selectionMarkup();
    const sources = new Set(visible.map(record => record.sourceId));
    get('#reported-count').textContent = `${visible.length} reported records · ${sources.size} publications`;
    const ceramicKey=get('#reported-ceramic-key');
    if(ceramicKey)ceramicKey.hidden=!visible.some(record=>record.evidenceGroup==='compiled_ceramic_ranges');
    plot.setData(marks,{labels:labels.checked});
  }

  search.addEventListener('input',render);
  classFilter.addEventListener('change',render);
  evidence.addEventListener('change',render);
  labels.addEventListener('change',()=>plot.setData(marks,{reset:false,labels:labels.checked,selected}));
  get('#reported-clear').addEventListener('click',()=>{search.value='';classFilter.value='';evidence.value='';render();});
  get('#reported-zoom-in').addEventListener('click',()=>plot.zoom(1/1.4));
  get('#reported-zoom-out').addEventListener('click',()=>plot.zoom(1.4));
  get('#reported-zoom-reset').addEventListener('click',()=>plot.reset());
  get('#reported-export').addEventListener('click',()=>plot.download('reported-spall-strength-and-hel.svg'));
  panel.addEventListener('click',event=>{
    const record = event.target.closest('[data-reported-record]');
    if (record) select(record.dataset.reportedRecord);
    if (event.target.closest('[data-close]')) select('');
  });
  get('.reported-interactive').hidden = false;
  get('.reported-static').hidden = true;
  render();
}
