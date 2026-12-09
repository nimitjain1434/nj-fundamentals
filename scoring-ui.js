"use strict";
const escape = (v) => String(v ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const stocks = stockSeeds.map(([symbol,name,sector])=>({symbol,name,sector,model:NJScoring.modelFor({symbol,sector})}));
const byName = (a,b)=>a.name.localeCompare(b.name);
const $ = (id)=>document.getElementById(id);
const filingTools = $("filing-tools");
filingTools.hidden = Boolean(window.NJ_HOSTED && !window.NJ_LOCAL_PREVIEW);
const detailBody=$("detail-body"), detail=$("detail"), method=$("method");
const storageKey=`nj-scoring-v${NJScoring.version}`;
let records={}, storageError="";
try {const saved=JSON.parse(localStorage.getItem(storageKey)||"{}");if(saved&&typeof saved==="object"&&!Array.isArray(saved))records=saved;} catch {storageError="Saved inputs could not be read.";}
function recordFor(s){const r=records[s.symbol];return r&&typeof r==="object"?r:{};}
function modelFor(s){const m=recordFor(s).model;return NJScoring.profiles[m]?m:s.model;}
const automaticPayloads = new Map();
const automaticResults = new Map();
const automaticRequests = new Map();
const automaticErrors = new Map();
let stopAutomaticDownloads = false;
let filingEvidence = null, filingError = "", filingRequest;
function resultFor(s){return automaticResults.get(s.symbol)||NJAutoScore.evaluate(s,{});}
function screenerResult(s, now = evaluationTime()) {
  const fundamentals = resultFor(s);
  const outlook = NJOutlook.evaluateReviewed(s, now);
  const final = NJRanking.evaluate(s, automaticPayloads.get(s.symbol), fundamentals, outlook,
    {now, record:window.NJ_HOSTED ? undefined : recordFor(s), evidence:filingEvidence});
  return {...s, fundamentals, outlook, final};
}
function evaluationTime() { return window.NJ_HOSTED && NJSite.publishedAt || Date.now()/1000; }
const descending = (getScore) => (a,b) => (getScore(b) ?? -1) - (getScore(a) ?? -1) || byName(a,b);
const num=(n)=>Number(n.toFixed(2)).toString();
const tone=(n)=>n>=70?"high":n>=55?"mid":"low";
function filingLink(source) {
  return `<a href="${escape(source.url)}" target="_blank" rel="noopener noreferrer">${escape(source.title)} ↗</a>`;
}
function badge(s){return `<span class="stock-mark" data-sector="${escape(s.sector)}" aria-hidden="true">${escape(s.symbol.slice(0,2))}</span>`;}
function scoreBadge(score, pending = "Pending") {
  return score === null ? `<span class="unscored">${escape(pending)}</span>`
    : `<span class="score ${tone(score)}">${score}<small>/100</small></span>`;
}
function render(){
  const q=$("search").value.trim().toLowerCase();
  const now = evaluationTime();
  const results = stocks.map((stock) => screenerResult(stock, now));
  const ranking = results.filter((s) => s.final.score !== null).sort(descending((s) => s.final.score));
  const ranks = new Map(ranking.map((s,i) => [s.symbol,i+1]));
  const compare = window.NJ_LOCAL_PREVIEW && $("compare-weights").checked;
  const previousRanks = compare
    ? new Map(results.filter((s) => s.final.previousScore !== null).sort(descending((s) => s.final.previousScore)).map((s,i)=>[s.symbol,i+1]))
    : null;
  const visible=results.filter((s)=>(!$("sector").value||s.sector===$("sector").value)&&`${s.name} ${s.symbol}`.toLowerCase().includes(q));
  const categorySorts = Object.fromEntries(NJRanking.scoreDefinitions.map(({id}) =>
    [id,descending((s) => s.final.pillars.find((item) => item.id === id).grade)]));
  visible.sort({
    high: descending((s) => s.final.score),
    low: (a,b) => (a.final.score ?? Infinity) - (b.final.score ?? Infinity) || byName(a,b),
    name: byName, ...categorySorts
  }[$("sort").value]);
  $("stock-rows").innerHTML=visible.map((s) => {
    const {fundamentals: r, outlook, final} = s;
    const downloaded = automaticPayloads.has(s.symbol), loading = automaticRequests.has(s.symbol);
    const pending = loading ? "Loading…" : downloaded ? "Data pending" : "Awaiting download";
    const rank = ranks.get(s.symbol);
    const previousRank = previousRanks?.get(s.symbol);
    const labels = {outlook:outlook.basis, governance:final.governance.risk === "unknown" ? (final.governance.filed ? "Partial review" : "Unreviewed")
      : final.governance.risk === "clear" ? "Reviewed" : "Concern"};
    const note = automaticErrors.get(s.symbol);
    return `<tr data-symbol="${escape(s.symbol)}">
      <td class="company-cell"><div class="company">${badge(s)}<div><button class="company-name" type="button" data-stock="${escape(s.symbol)}" aria-label="Open scorecard for ${escape(s.name)}">${escape(s.name)}</button><div class="company-meta">${escape(s.symbol)} · ${escape(s.model)}</div>${r.price?.value>0?`<div class="price-inline">₹${num(r.price.value)} <small>${window.NJ_HOSTED?"at publication":"latest traded"}</small></div>`:""}${note ? '<div class="data-meta">Data issue</div>' : ""}</div></div></td>
      ${final.pillars.map(({id,grade}) => `<td class="category-cell ${id}-cell">${scoreBadge(grade, pending)}${labels[id] ? `<div class="data-meta">${escape(labels[id])}</div>` : ""}</td>`).join("")}
      <td class="final-cell">${scoreBadge(final.score)}${rank ? `<div class="data-meta">#${rank}${final.provisional ? " · Provisional" : ""}</div>` : ""}
      ${previousRank ? `<div class="data-meta previous-score">Previous ${final.previousScore} · #${previousRank}</div>` : ""}</td></tr>`;
  }).join("");
  $("empty").hidden=visible.length>0;
  $("row-count").textContent=`Showing ${visible.length} of ${results.length} companies`;
  if (!filingTools.hidden) {
    const figures = new Set(results.flatMap(({final}) => final.pillars.flatMap((item) =>
      (item.metrics || []).flatMap((metric) => metric.filings || []))));
    const pendingReviews = results.filter(({final}) => final.governance.risk === "unknown").length;
    $("filing-status").textContent = filingError || `${figures.size} figures from filings used · ${pendingReviews} Governance reviews pending`;
  }
}
function showManualDetail(s,notice=""){
  const record=recordFor(s),r=NJScoring.evaluate(modelFor(s),record),p=NJScoring.profiles[r.model];
  detailBody.innerHTML=`<div class="detail-name">${badge(s)}<div><h2 id="detail-title">${escape(s.name)}</h2><p>Analyst worksheet · ${escape(s.symbol)}</p></div></div><p class="dialog-intro">${escape(p.rationale)}</p><div class="data-actions"><button type="button" data-financials="${s.symbol}">View Upstox financials</button></div>
  <h3>Source-reviewed scoring inputs</h3><p class="dialog-intro">Use consistent consolidated accounts unless the model requires a segment or regulated entity. Enter 15 for 15%, and 2.5 for a 2.5× multiple. Multi-year dates refer to the latest period end. Valuation also requires a current price date.</p>
  <form id="score-form" data-symbol="${s.symbol}"><label class="score-label" for="score-model">Business model</label><select id="score-model">${Object.keys(NJScoring.profiles).map((n)=>`<option${n===r.model?" selected":""}>${escape(n)}</option>`).join("")}</select><p class="data-meta">Save before switching model. The editor keeps saved values shared by both models.</p>
  <div class="score-defaults"><label>Default reporting date<input type="date" id="score-date" value="${escape(record.defaultDate||"")}"></label><label>Price / market-cap date<input type="date" id="price-date" value="${escape(record.priceDate||"")}"></label></div><label class="score-label">Default source reference<input id="score-source" type="text" placeholder="Annual report URL and pages; results presentation and pages" value="${escape(record.defaultSource||"")}"></label>
  ${NJScoring.pillars.map((name,i)=>`<fieldset class="score-pillar"><legend>${name} · ${p.weights[i]}%</legend>${r.rows.filter((m)=>m.pillar===i).map((m)=>{const input=record.inputs?.[m.id]||{};return `<div class="score-input-row"><label for="metric-${m.id}">${escape(m.label)}${m.critical?" *":""}<small>${num(m.weight)}% weight · ${escape(m.unit)}</small></label><input id="metric-${m.id}" type="number" step="any" inputmode="decimal" value="${escape(input.value??"")}" placeholder="Missing"><p class="data-meta">${escape(m.definition)}</p><p class="anchor-line">0 / 25 / 50 / 75 / 100 score at: ${m.anchors.map(num).join(" / ")} ${escape(m.unit)}</p><details><summary>Source and date override · ${escape(m.reason||"Reviewed")}</summary><label>Source<input id="source-${m.id}" type="text" value="${escape(input.source||"")}" placeholder="Uses default if blank"></label><label>Period end<input id="date-${m.id}" type="date" value="${escape(input.date||"")}"></label></details></div>`;}).join("")}</fieldset>`).join("")}
  <label class="review-check"><input id="inputs-reviewed" type="checkbox" required> I checked every entered value, its definition, source, dates, units, positive denominators and comparable history. * Critical metrics are mandatory for a score.</label>
<div class="data-actions"><button type="submit">Save worksheet inputs</button><button type="button" id="clear-score">Clear saved inputs</button></div><p id="score-message" role="status">${escape(notice||storageError)}</p><p class="dialog-foot">Saved in this browser on this computer. No score is inferred from demo data or an unverified provider ratio.</p></form>`;
  $("score-form").addEventListener("submit",saveInputs);
  $("score-model").addEventListener("change",(event)=>{records[s.symbol]={...record,model:event.target.value};showManualDetail(s);});
  $("clear-score").addEventListener("click",()=>{records[s.symbol]={governance:record.governance};persist();render();showManualDetail(s,"Worksheet inputs cleared.");});
  if(!detail.open)detail.showModal();
}
function persist(){try{localStorage.setItem(storageKey,JSON.stringify(records));storageError="";}catch{storageError="Browser storage unavailable. Changes are kept for this session only.";}}
function saveInputs(event){
  event.preventDefault();const s=stocks.find((s)=>s.symbol===event.currentTarget.dataset.symbol),model=$("score-model").value;
  const value=(id)=>$(id).value.trim(),defaultDate=value("score-date"),defaultSource=value("score-source");
  const inputs=Object.fromEntries(NJScoring.profiles[model].metrics.map((m)=>[m.id,{value:value(`metric-${m.id}`),source:value(`source-${m.id}`)||defaultSource,date:value(`date-${m.id}`)||defaultDate,verified:$("inputs-reviewed").checked}]));
  records[s.symbol]={...recordFor(s),model,inputs,defaultDate,defaultSource,priceDate:value("price-date")};
  persist();render();showManualDetail(s,storageError||"Worksheet inputs saved.");detail.scrollTop=0;
}

function showGovernance(s) {
  activeAutomaticSymbol = null;
  const saved = recordFor(s).governance || {};
  const choices = {unknown:"Unreviewed",clear:"Reviewed · no serious issue found",concern:"Documented concern",severe:"Serious governance failure"};
  detailBody.innerHTML = `<h2 id="detail-title">Governance review · ${escape(s.name)}</h2>
    <p class="dialog-intro">Record what the filings say about financial reporting, board oversight or conflicts of interest. Saved reviews stay in this browser.</p>
    <form id="governance-form">
      <label class="score-label">Finding<select id="governance-finding">${Object.entries(choices).map(([key,label]) =>
        `<option value="${key}"${saved.risk === key ? " selected" : ""}>${label}</option>`).join("")}</select></label>
      <label class="score-label">Review date<input id="governance-date" type="date" max="${NJScoring.todayIST()}" value="${escape(saved.reviewDate || NJScoring.todayIST())}"></label>
      <label class="score-label">Source and explanation<input id="governance-source" type="text" value="${escape(saved.riskSource || "")}" placeholder="Filing link and what it says"></label>
      <div class="data-actions"><button type="submit">Save governance review</button><button type="button" id="back-to-score">Back to score</button></div>
      <p id="governance-message" role="status"></p>
    </form>`;
  $("back-to-score").addEventListener("click",()=>showDetail(s));
  $("governance-form").addEventListener("submit",(event)=>{
    event.preventDefault();
    const risk = $("governance-finding").value;
    const governance = {risk, riskVerified:true, reviewDate:$("governance-date").value, riskSource:$("governance-source").value.trim()};
    if (risk !== "unknown" && NJScoring.reviewedRisk(governance) === "unknown") {
      $("governance-message").textContent = "Enter a source and a review date within the last 100 days.";
      return;
    }
    records[s.symbol] = {...recordFor(s), governance:risk === "unknown" ? undefined : governance};
    persist();
    render();
    showDetail(s);
  });
  detail.scrollTop = 0;
}

function rankingHTML({fundamentals, final}) {
  const currency = (value) => "₹" + value.toLocaleString("en-IN",{maximumFractionDigits:0});
  const date = (seconds) => seconds ? new Date(seconds*1000).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}) + " IST" : "unavailable";
  const value = final.value;
  const fmtPoints = (points) => points === null ? "—" : Number(points.toFixed(3)).toString();
  const status = final.score === null ? "Pending" : final.provisional ? "Provisional" : "";
  const calculation = final.score === null ? "NJ Score is pending. The available scores are shown below."
    : `${final.pillars.map(({points}) => fmtPoints(points)).join(" + ")} = ${fmtPoints(final.unrounded)}${final.unrounded === final.score ? " out of 100" : ` → ${final.score} out of 100`}`;
  return `<div class="detail-score"><div><div class="eyebrow">NJ SCORE</div><strong>${final.score ?? "—"}<small> / 100</small></strong></div>${status ? `<span class="demo-pill">${status}</span>` : ""}</div>
  <h3>How we calculated the score</h3>
  <div class="method-table"><table class="score-math"><thead><tr><th scope="col">What we score</th><th scope="col">Weight</th><th scope="col">Score</th><th scope="col">Points toward NJ Score</th></tr></thead>
  <tbody>${final.pillars.map(({label,weight,grade,points}) => `<tr><th scope="row">${escape(label)}</th><td>${weight}%</td><td>${grade ?? "—"}</td><td>${fmtPoints(points)}</td></tr>`).join("")}</tbody></table></div>
  <p class="score-calculation">${calculation}</p>
  ${window.NJ_LOCAL_PREVIEW && $("compare-weights").checked && final.previousScore !== null
    ? `<p class="dialog-intro">Previous weights · ${final.previousScore} out of 100 using the same evidence.</p>` : ""}
  ${final.pending.length ? `<ul class="risk-flags">${final.pending.map((reason) => `<li>${escape(reason)}</li>`).join("")}</ul>` : ""}
  ${final.strongest ? `<p class="dialog-intro">Highest score · ${escape(final.strongest.label)} at ${final.strongest.grade} out of 100.</p>` : ""}
  ${final.warnings.length ? `<ul class="risk-flags">${final.warnings.map((reason) => `<li>${escape(reason)}</li>`).join("")}</ul>` : ""}
  ${final.governance.review ? `<p class="dialog-intro"><strong>Governance review</strong> · ${escape(final.governance.review.riskSource)} · ${escape(final.governance.review.reviewDate)}</p>` : ""}
  ${final.governance.filed ? `<div class="auto-metric"><strong>Governance findings from filings</strong><p class="dialog-intro">${escape(final.governance.filed.detail)}</p>
    ${final.governance.filed.sources.map((source) => `<p class="outlook-source">${filingLink(source)} · ${escape(source.published)}</p>`).join("")}</div>` : ""}
  <details class="model-spec"><summary>What the five scores mean</summary>
  ${final.pillars.map(({label,meaning,method})=>`<div class="auto-metric"><strong>${escape(label)}</strong><p class="data-meta">${escape(meaning)} ${escape(method)}</p></div>`).join("")}</details>
  <details class="model-spec"><summary>Valuation figures and price date</summary>
  <div class="auto-metric"><div class="pillar-title"><strong>${escape(value.method)}</strong><span>${value.multiplier === undefined ? "Unavailable" : num(value.multiplier) + "×"}</span></div>
  <p class="data-meta">${escape(value.assumptions || value.reason)}${value.period ? ` Period ended ${escape(value.period)}.` : ""}</p>
  ${value.range ? `<p class="data-meta">Valuation anchor range · ${currency(value.range[0])}–${currency(value.range[1])}</p>` : ""}</div>
  <p class="data-meta">Upstox quote last traded ${escape(date(fundamentals.price.tradeAt))}. Financial year ended ${escape(final.fiscalPeriod || "unavailable")}.</p>
  ${final.q ? `<p class="data-meta">Four quarters ended ${escape(final.q.period)} · reported net profit ${num(final.q.profit)} ${escape(final.q.units || "provider units")}${final.q.revenue === null ? "" : ` · reported revenue ${num(final.q.revenue)} ${escape(final.q.units || "provider units")}`}</p>` : '<p class="data-meta">Four comparable recent quarters are unavailable.</p>'}
  </details>
  <details class="model-spec"><summary>Business Quality and Financial Resilience figures</summary>${final.pillars.filter((item)=>item.metrics?.length).map((item) =>
    `<h4>${escape(item.label)} · ${item.coverage}% of figures available</h4>${item.metrics.map((metric) =>
    `<div class="auto-metric"><div class="pillar-title"><strong>${escape(metric.label)} · ${metric.weight}% of this score</strong><span>${metric.value === null ? "Unavailable" : `${num(metric.value)} ${escape(metric.unit)}`}</span></div><p class="data-meta">${metric.grade === null ? "Adds no points" : `Score ${num(metric.grade)} / 100`}${metric.period ? ` · ${escape(metric.period)}` : ""}</p>
    ${(metric.filings || []).map((item) => `<p class="data-meta">${escape(item.detail)} ${num(item.value)} ${escape(item.unit)} · period ended ${escape(item.period)}</p><p class="outlook-source">${filingLink(item.source)} · ${escape(item.source.published)}</p>`).join("")}</div>`).join("")}`).join("")}</details>`;
}

function outlookHTML({outlook}) {
  const link = ({url,label}) => `<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(label)} ↗</a>`;
  return `<h3>Future Perspective · ${outlook.score} / 100</h3>
  <p class="data-meta">3–5 year outlook · ${outlook.coverage}% company evidence${outlook.evidence ? ` · Evidence cutoff ${escape(outlook.evidence.date)}` : ""}</p>
  ${window.NJ_LOCAL_PREVIEW && $("compare-weights").checked
    ? `<p class="data-meta">Previous outlook weights · ${outlook.previousScore} out of 100.</p>` : ""}
  ${outlook.factors.map((factor) => `<div class="auto-metric"><div class="pillar-title"><strong>${escape(factor.label)} · ${factor.weight}%</strong><span>${num(factor.grade)} / 100</span></div><p class="data-meta">${escape(factor.basis)} · ${escape(factor.detail)}</p>${factor.adjustment ? `<p class="data-meta">${escape(factor.adjustment)}</p>` : ""}</div>`).join("")}
  ${outlook.trigger ? `<p class="dialog-intro"><strong>What would change the score</strong> ${escape(outlook.trigger)}</p>` : ""}
  ${outlook.sources.map((item) => `<p class="outlook-source">${link(item)}</p>`).join("")}
  ${outlook.industry ? `<p class="outlook-source">${link(outlook.industry.source)} · ${escape(outlook.industry.date)}</p>` : ""}
  ${outlook.evidence?.source ? `<p class="outlook-source">${link(outlook.evidence.source)}</p>` : ""}
  ${outlook.sectorSource ? `<p class="outlook-source">${link(outlook.sectorSource)}</p>` : ""}`;
}
let activeAutomaticSymbol=null;
function showDetail(s){
  activeAutomaticSymbol=s.symbol;
  const result = screenerResult(s);
  detailBody.innerHTML=`<div class="detail-name">${badge(s)}<div><h2 id="detail-title">${escape(s.name)}</h2><p>${escape(s.symbol)} · ${escape(s.model)}</p></div></div><p class="data-error" role="status">${escape(automaticErrors.get(s.symbol)||storageError||"")}</p>${automaticRequests.has(s.symbol)?'<p role="status">Downloading Upstox financials…</p>':""}${rankingHTML(result)}
    <details class="model-spec"><summary>Future Perspective research</summary>${outlookHTML(result)}</details>
    <div class="data-actions">
      <button type="button" id="edit-governance"${window.NJ_HOSTED ? " hidden" : ""}>Record a governance review</button>
      <button type="button" id="reload-auto-score"${window.NJ_HOSTED ? " hidden" : ""}>Refresh from Upstox</button>
      <button type="button" data-financials="${escape(s.symbol)}">View financial statements</button>
      <button type="button" id="open-manual-model"${window.NJ_HOSTED ? " hidden" : ""}>Analyst worksheet</button>
    </div>`;
  $("reload-auto-score").addEventListener("click",()=>Promise.all([loadAutomatic(s,true),refreshPriceScores(true)]));
  $("edit-governance").addEventListener("click",()=>showGovernance(s));
  $("open-manual-model").addEventListener("click",()=>{activeAutomaticSymbol=null;showManualDetail(s);});
  if(!detail.open)detail.showModal();
  if(!automaticPayloads.has(s.symbol)&&!automaticRequests.has(s.symbol)&&!automaticErrors.has(s.symbol))loadAutomatic(s);
}
function acceptAutomatic(payload, updateUI=true){
  const s=stocks.find((s)=>s.symbol===payload.symbol);if(!s)return;
  payload={...automaticPayloads.get(s.symbol),...payload,sections:{...automaticPayloads.get(s.symbol)?.sections,...payload.sections}};
  automaticPayloads.set(s.symbol,payload);
  calculateAutomatic(s,payload);
  const errors=Object.values(payload.sections||{}).map((section)=>section.error).filter(Boolean);
  if(errors.length)automaticErrors.set(s.symbol,[...new Set(errors)].join(" "));else automaticErrors.delete(s.symbol);
  if(errors.some((error)=>/rejected access|rate limit|first/i.test(error)))stopAutomaticDownloads=true;
  if(updateUI){render();if(detail.open&&activeAutomaticSymbol===s.symbol)showDetail(s);}
}
function calculateAutomatic(stock,payload) {
  const now = evaluationTime();
  const supplemented = NJEvidence.fillCash(filingEvidence,stock,payload,now);
  automaticResults.set(stock.symbol,NJAutoScore.evaluate(stock,supplemented,now));
}
function reloadFilings() {
  if (filingRequest) return filingRequest;
  filingRequest = (async()=>{
    try {
      const url = new URL("evidence-data.json",document.baseURI);
      const response = await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(5000)});
      if (!response.ok) throw new Error("Filing evidence unavailable.");
      filingEvidence = NJEvidence.compile(await response.json());
      filingError = "";
      for (const stock of stocks) {
        const payload = automaticPayloads.get(stock.symbol);
        if (payload) calculateAutomatic(stock,payload);
      }
    } catch {
      filingError = filingEvidence ? "Could not reload filing data. Showing the last verified copy." : "Filing data unavailable. Showing Upstox data.";
    } finally {
      filingRequest = null;
    }
  })();
  return filingRequest;
}
async function loadAutomatic(s,refresh=false){
  if(automaticRequests.has(s.symbol))return automaticRequests.get(s.symbol);
  const request=(async()=>{
    try{
      const response=await NJSite.request(`/api/scoring?symbol=${encodeURIComponent(s.symbol)}${refresh?"&refresh=1":""}`,{cache:"no-store"});
      const payload=await response.json();if(!response.ok)throw new Error(payload.error||"Financial data could not be downloaded.");
      acceptAutomatic(payload);
    }catch(error){automaticErrors.set(s.symbol,error.message);}
    finally{automaticRequests.delete(s.symbol);render();if(detail.open&&activeAutomaticSymbol===s.symbol)showDetail(s);}
  })();
  automaticRequests.set(s.symbol,request);render();return request;
}
async function startAutomaticScores(){
  const status=$("automatic-score-status");
  try{
    const [response]=await Promise.all([NJSite.request('/api/scoring-cache',{cache:'no-store'}),reloadFilings()]);if(!response.ok)throw new Error(response.status===404?'This tab is connected to an older NJ server. Open the desktop shortcut again to restart it, then use the newly opened tab.':'The local scoring service could not load saved data. Reopen NJ Fundamentals from the desktop shortcut.');
    const payload=await response.json();for(const company of payload.companies||[])acceptAutomatic(company,false);
    render();
    if(window.NJ_HOSTED){const label=window.NJ_LOCAL_PREVIEW?"Local comparison · frozen financial snapshot":"Published financial snapshot";status.textContent=`${label} · ${new Date(NJSite.publishedAt*1000).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST.`;return;}
    const connection=await (await NJSite.request('/api/status',{cache:'no-store'})).json();
    if(!connection.configured){status.textContent='Cached scores are shown. Connect Upstox to download the remaining companies.';return;}
    await refreshPriceScores();
    const queue=[...stocks].sort((a,b)=>(automaticPayloads.has(a.symbol)?1:0)-(automaticPayloads.has(b.symbol)?1:0)||byName(a,b));
    let done=0;
    async function worker(){while(queue.length&&!stopAutomaticDownloads){const s=queue.shift();await loadAutomatic(s);done++;status.textContent=`Automatic data loading · ${done} of ${stocks.length} checked.`;}}
    await Promise.all([worker(),worker()]);
    status.textContent=stopAutomaticDownloads?'Loading paused by Upstox access or rate-limit response. Available scores remain visible; check connection settings.':"Automatic loading complete. Evidence gaps appear in each scorecard.";
  }catch(error){
    const message=error.message==='Failed to fetch'?'The local NJ scoring service is unavailable. Open the desktop shortcut to start it.':error.message;
    status.textContent=message;
    for(const s of stocks)if(!automaticPayloads.has(s.symbol))automaticErrors.set(s.symbol,message);
    render();
    for(const cell of document.querySelectorAll('#stock-rows .fundamentals-cell .unscored'))cell.textContent='Service unavailable';
  }
}
async function refreshPriceScores(force=false){
  const button=$("refresh-prices"), status=$("price-score-status");
  if(button)button.disabled=true;
  if(status)status.textContent="Refreshing latest traded prices…";
  try{
    const [response]=await Promise.all([NJSite.request(`/api/prices?symbols=${encodeURIComponent(stocks.map((s)=>s.symbol).join(','))}${force?'&refresh=1':''}`,{cache:'no-store'}),reloadFilings()]);
    const data=await response.json();if(!response.ok)throw new Error(data.error||'Quote service unavailable.');
    for(const payload of data.companies||[])acceptAutomatic(payload,false);
    render();
    if(detail.open&&activeAutomaticSymbol)showDetail(stocks.find((s)=>s.symbol===activeAutomaticSymbol));
    const available=stocks.filter((s)=>resultFor(s).price?.value>0).length;
    if(status)status.textContent=`Latest traded prices available for ${available} / ${stocks.length} companies. Open a scorecard for exchange trade time and earnings basis.`;
  }catch(error){if(status)status.textContent=`Prices could not be refreshed: ${error.message}. No current-price score is fabricated.`;}
  finally{if(button)button.disabled=false;}
}
$("refresh-prices")?.addEventListener("click",()=>refreshPriceScores(true));
$("reload-filings").addEventListener("click",async()=>{
  $("reload-filings").disabled = true;
  await reloadFilings();
  render();
  $("reload-filings").disabled = false;
});
$("copy-ai-refresh").addEventListener("click",async()=>{
  const request = "Refresh missing NJ Fundamentals data. Use .agents/skills/nj-fundamentals-refresh/SKILL.md in the angel-fundamentals app directory. Audit the current Upstox data, research gaps in official filings, update the evidence file, and verify the local scores. Show what was filled and what is still missing.";
  const status = $("ai-refresh-note");
  status.hidden = false;
  try {
    await navigator.clipboard.writeText(request);
    status.textContent = "AI refresh request copied. Paste it into Codex in this project.";
  } catch {
    status.textContent = request;
  }
});
$("method-scores").innerHTML=NJRanking.scoreDefinitions.map(({label,weight,meaning,method})=>
  `<div class="auto-metric"><h3>${escape(label)} · ${weight}%</h3><p class="dialog-intro">${escape(meaning)} ${escape(method)}</p></div>`).join("");
const explainer = $("score-explainer");
const headers = $("score-headers");
headers.innerHTML = '<th scope="col">Company / price</th>'
  + NJRanking.scoreDefinitions.map(({id,label,weight}) =>
    `<th scope="col"><span>${escape(label)}</span> <button class="score-info" type="button" data-explain="${id}" aria-label="About ${escape(label)}">i</button><small class="score-weight">${weight}% weight</small></th>`).join("")
  + '<th scope="col">Final NJ Score</th>';
headers.addEventListener("click",(event)=>{
  const id = event.target.closest("[data-explain]")?.dataset.explain;
  const info = NJRanking.scoreDefinitions.find((item)=>item.id === id);
  if (!info) return;
  $("score-explainer-title").textContent = info.label;
  $("score-explainer-question").textContent = info.meaning;
  $("score-explainer-method").textContent = info.method;
  $("score-explainer-weight").textContent = `This score contributes up to ${info.weight} points to the NJ Score.`;
  explainer.showModal();
});
for(const name of [...new Set(stocks.map((s)=>s.sector))].sort())$("sector").add(new Option(name,name));
$("search").addEventListener("input",render);for(const id of ["index-select","sector","sort"])$(id).addEventListener("change",render);
$("compare-weights-control").hidden = !window.NJ_LOCAL_PREVIEW;
$("compare-weights").addEventListener("change",render);
$("reset").addEventListener("click",()=>{$("search").value="";$("sector").value="";$("sort").value="high";render();$("search").focus();});
$("stock-rows").addEventListener("click",(event)=>{const symbol=event.target.closest("[data-stock]")?.dataset.stock||event.target.closest("[data-symbol]")?.dataset.symbol;const s=stocks.find((s)=>s.symbol===symbol);if(s)showDetail(s);});
for(const id of ["method-header","method-footer"])$(id).addEventListener("click",()=>method.showModal());
for(const dialog of [detail,method,explainer])dialog.addEventListener("click",(event)=>{if(event.target!==dialog)return;const b=dialog.getBoundingClientRect();if(event.clientX<b.left||event.clientX>b.right||event.clientY<b.top||event.clientY>b.bottom)dialog.close();});
$("stock-prompt-form").addEventListener("submit",(event)=>{
  event.preventDefault();
  const identifier = $("prompt-stock").value.trim(), exchange = $("prompt-exchange").value;
  const lookup = identifier.toUpperCase();
  const known = ["Auto","NSE","BSE"].includes(exchange)
    ? stocks.find((stock) => lookup === stock.symbol || lookup === stock.name.toUpperCase()) : null;
  const semiconductor = /^(NVDA|NVIDIA(?: CORPORATION)?)$/i.test(identifier);
  const model = $("prompt-model").value || known?.model || (semiconductor ? "General corporate" : undefined);
  const prompt = NJStockPrompt.build({identifier,exchange,model,semiconductor,asOf:NJScoring.todayIST()});
  const result = $("stock-prompt-result");
  if (!prompt) {
    result.hidden = true;
    $("stock-prompt-message").textContent = "Enter a company name or ticker.";
    return;
  }
  $("stock-prompt-text").value = prompt;
  result.hidden = false;
  $("stock-prompt-message").textContent = "";
  $("copy-stock-prompt").focus();
});
$("copy-stock-prompt").addEventListener("click",async()=>{
  const prompt = $("stock-prompt-text");
  const message = $("stock-prompt-message");
  try {
    await navigator.clipboard.writeText(prompt.value);
    message.textContent = "NJ prompt copied. Paste it into your preferred AI chatbot.";
  } catch {
    prompt.focus();
    prompt.select();
    message.textContent = "Prompt selected. Press Ctrl+C or use your device’s Copy command, then paste it into your preferred AI chatbot.";
  }
});
for(const name of Object.keys(NJScoring.profiles))$("prompt-model").add(new Option(name,name));
render();
startAutomaticScores();
