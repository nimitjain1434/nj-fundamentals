"use strict";

const NJRanking = (() => {
  const days = 86400;
  const round = (score) => Math.round((score + Number.EPSILON) * 10) / 10;
  const scoreDefinitions = [
    {id:"quality", label:"Business Quality", weight:20, previousWeight:30, meaning:"How well does the business make money?",
      method:"We look at profitability, growth and how much profit turns into cash. For lenders, we use returns on assets and equity and growth in profit."},
    {id:"valuation", label:"Valuation", weight:15, previousWeight:25, meaning:"How much are you paying for the business?",
      method:"We compare the share price with what the company earns or owns. We use earnings across several years for cyclical companies and book value alongside profitability for lenders."},
    {id:"outlook", label:"Future Perspective", weight:45, previousWeight:20, meaning:"How well might the business do over the next 3–5 years?",
      method:"Changing demand and disruption make up 40% of this score. We also look at competitive advantage, management’s use of money and preparation for future risks."},
    {id:"resilience", label:"Financial Resilience", weight:10, previousWeight:15, meaning:"Can the company handle a bad year?",
      method:"We look at available cash, short-term obligations and its balance sheet. For lenders, we look at troubled loans, the equity cushion and deposit mix. Some debt and regulatory data need a separate check."},
    {id:"governance", label:"Governance", weight:10, previousWeight:10, meaning:"How responsibly is the company run?",
      method:"We review financial reporting, board oversight, conflicts of interest and responses to problems. These checks need evidence beyond Upstox’s financial figures. A missing review uses a temporary 50, shown as unreviewed."}
  ];
  const governanceScores = {clear:75, concern:40, severe:15, unknown:50};
  const cyclical = new Set(["Energy", "Metals & mining", "Cement"]);
  const lenders = new Set(["Banks", "Non-bank lenders"]);
  const dateFormat = new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Kolkata", year:"numeric", month:"2-digit", day:"2-digit"});
  const valueAt = (row, date) => NJDataView.numeric(row?.history?.find((entry) => entry.period === date)?.value);
  const detailRow = (data, title) => data?.full_statement?.find((row) => row.particular === title);
  const ascending = (a,b) => a-b;

  function consecutive(row, interval) {
    const dates = new Map();
    for (const entry of row?.history || []) {
      const key = NJDataView.periodKey(entry.period);
      if (key !== null) dates.set(key, entry.period);
    }
    const latest = Math.max(...dates.keys());
    const periods = [];
    for (let key = latest; dates.has(key); key -= interval) periods.push(dates.get(key));
    return periods;
  }

  function reportingEnd(period) {
    const key = NJDataView.periodKey(period);
    return key === null ? null : Date.UTC(Math.floor(key/12), key%12+1, 0)/1000;
  }

  function fresh(section, period, now, maxPeriodAge) {
    const end = reportingEnd(period);
    const received = now - section?.fetched_at;
    return received >= -300 && received <= 7*days && end !== null
      && now - end >= -days && now - end <= maxPeriodAge*days;
  }

  function quarterly(section, now) {
    const data = section?.data;
    if (data?.time_period !== "quarterly" || data.type !== "consolidated") return null;
    // Upstox's full_statement in this response contains annual rows. Use the
    // quarterly summary and verify the dates before treating it as four quarters.
    const profit = data.income_statement?.find((row) => row.category === "net_profit");
    const revenue = data.income_statement?.find((row) => row.category === "revenue");
    const periods = consecutive(profit, 3).slice(0, 4);
    const profits = periods.map((date) => valueAt(profit, date));
    const sales = periods.map((date) => valueAt(revenue, date));
    if (periods.length !== 4 || profits.some((value) => value === null) || !fresh(section, periods[0], now, 155)) return null;
    return {period: periods[0], profit: profits.reduce((sum,n) => sum+n,0),
      profitable: profits.filter((value) => value > 0).length,
      revenue: sales.every((value) => value > 0) ? sales.reduce((sum,n) => sum+n,0) : null,
      units: data.units_in};
  }

  function fiscal(section, legacy, now) {
    const data = section?.data;
    const {eps, period} = legacy.price;
    if (data?.time_period !== "yearly" || data.type !== "consolidated" || !fresh(section, period, now, 550)) return null;
    const profit = detailRow(data, "Profit After Tax");
    const revenue = detailRow(data, "Revenue");
    const pat = valueAt(profit, period);
    const sales = valueAt(revenue, period);
    const shares = pat !== null && eps !== null && eps !== 0 && pat/eps > 0 ? pat/eps : null;
    return {data, period, eps, profit, revenue, pat, sales, shares};
  }

  function equityObservations(section, annual, now) {
    const data = section?.data;
    if (!annual || data?.time_period !== "yearly" || data.type !== annual.data.type || !data.units_in
      || data.units_in !== annual.data.units_in || !fresh(section, annual.period, now, 550)) return null;
    const equity = detailRow(data, "Equity Capital");
    const periods = consecutive(equity, 12).filter((date) => reportingEnd(date) <= reportingEnd(annual.period)).slice(0,4);
    const book = valueAt(equity, annual.period);
    if (!(book > 0) || periods[0] !== annual.period) return null;
    const returns = periods.slice(0,-1).map((date, index) => {
      const pat = valueAt(annual.profit, date);
      const prior = valueAt(equity, periods[index+1]);
      const current = valueAt(equity, date);
      return pat !== null && prior > 0 && current > 0 ? 200*pat/(prior+current) : null;
    }).filter((value) => value !== null);
    if (returns.length < 2) return null;
    return {book, roe: middle(returns), years: returns.length};
  }

  function middle(values) {
    const sorted = [...values].sort(ascending), index = Math.floor(sorted.length/2);
    return sorted.length%2 ? sorted[index] : (sorted[index-1]+sorted[index])/2;
  }

  function metric(label, weight, value, anchors, unit, period) {
    return {label, weight, value, unit, period, anchors, grade: value === null ? null : NJScoring.grade(value, anchors)};
  }

  function reported(legacy, id, label, weight, anchors, unit) {
    const row = legacy.rows.find((item) => item.id === id);
    const observation = legacy.known[id];
    return {...metric(label, weight, observation?.value ?? null, anchors ?? row?.anchors, unit, observation?.period),
      filings:observation?.filings};
  }

  function assessValue(stock, sections, legacy, annual, q, now) {
    const missing = (method, reason) => ({method, reason, grade:null, range:null, period:annual?.period});
    if (stock.model === "Life insurance") return missing("Price / embedded value", "Verified embedded value and specialist insurer inputs required.");
    if (legacy.quoteReason || legacy.shareBasisRisk) return missing("Valuation", legacy.quoteReason || "Quote and share basis need review.");
    if (now-legacy.price.fetched_at > 1800 || now-legacy.price.tradeAt > 7*days) return missing("Valuation", "Price data expired. Refresh latest prices.");
    if (!annual) return missing("Valuation", "Comparable annual EPS and financial statements required.");
    let basis, multiplier, method, assumptions, anchors, period = annual.period;
    if (lenders.has(stock.model)) {
      const equity = equityObservations(sections.balance, annual, now);
      method = "P/B per 10% normalized ROE";
      if (!equity || !(equity.roe > 0) || !annual.shares) return missing(method, "Need matched book equity, a comparable share basis and at least two annual ROE observations.");
      const bookPerShare = equity.book/annual.shares;
      const pb = legacy.price.value/bookPerShare;
      basis = bookPerShare*equity.roe/10;
      multiplier = legacy.price.value/basis;
      anchors = [4,3,2,1.3,0.8];
      assumptions = `P/B ${round(pb)}×, estimated from group book equity and fiscal PAT/EPS share basis. ROE ${round(equity.roe)}%, median of ${equity.years} years. Group book value may include minority equity.`;
    } else {
      method = cyclical.has(stock.model) ? "Price / normalized fiscal EPS" : "Price / fiscal diluted EPS";
      if (cyclical.has(stock.model)) {
        const periods = consecutive(annual.revenue, 12).filter((date) => reportingEnd(date) <= reportingEnd(annual.period)).slice(0, 5);
        const margins = periods.map((date) => {
          const sales = valueAt(annual.revenue, date), pat = valueAt(annual.profit, date);
          return sales > 0 && pat !== null ? pat/sales : null;
        });
        if (periods[0] !== annual.period || margins.length < 3 || margins.some((value) => value === null)
          || !annual.shares || !(annual.sales > 0)) return missing(method, "Need at least three comparable consecutive fiscal years of PAT and revenue, with a usable share basis.");
        basis = middle(margins)*annual.sales/annual.shares;
        assumptions = `Median reported PAT margin over ${margins.length} fiscal years, applied to latest fiscal sales and estimated shares. The available history may cover only part of the cycle.`;
      } else {
        basis = annual.eps;
        assumptions = "Reported fiscal diluted EPS. Comparable trailing earnings and verified free cash flow are unavailable.";
        const summary = annual.data.income_statement?.find((row) => row.category === "net_profit");
        const sameAnnualProfit = annual.pat > 0 && Math.abs((valueAt(summary, annual.period) ?? 0)/annual.pat-1) <= 0.01;
        const followingQuarter = q && reportingEnd(q.period) >= reportingEnd(annual.period)
          && NJDataView.periodKey(q.period)-NJDataView.periodKey(annual.period) <= 12;
        if (sameAnnualProfit && followingQuarter && q.units && q.units === annual.data.units_in && annual.shares) {
          basis = q.profit/annual.shares;
          period = q.period;
          method = "Price / estimated trailing EPS";
          assumptions = "Four reported quarters of net profit divided by shares inferred from fiscal PAT and diluted EPS. This estimate uses the fiscal share basis and includes reported exceptional items.";
        }
      }
      if (!(basis > 0)) return missing(method, "Positive comparable earnings basis required.");
      multiplier = legacy.price.value/basis;
      anchors = legacy.rows.find((row) => row.id === "pricepe").anchors;
    }
    return {method, grade:NJScoring.grade(multiplier, anchors), multiplier, period, assumptions,
      range:[basis*anchors[3], basis*anchors[1]]};
  }

  function category(definition, metrics) {
    const available = metrics.filter((item) => item.grade !== null);
    const coverage = available.reduce((sum,item) => sum+item.weight,0);
    const points = available.reduce((sum,item) => sum+item.weight*item.grade/100,0);
    return {...definition, metrics, coverage, grade:coverage ? round(points) : null};
  }

  const weightedThousandths = (grade, weight) => Math.round((grade ?? 0)*10)*weight;
  const totalCoverage = (items, weightKey) => round(items.reduce((sum,item) => sum+item[weightKey]*item.coverage/100,0));

  function evaluate(stock, payload, legacy, outlook, {now=Date.now()/1000, record, evidence} = {}) {
    const sections = payload?.sections || {};
    const annual = fiscal(sections.income, legacy, now);
    const q = quarterly(sections.quarterly, now);
    const isLender = lenders.has(stock.model), insurer = stock.model === "Life insurance";
    const value = assessValue(stock, sections, legacy, annual, q, now);
    const providerNpa = legacy.known.npa.value;
    const filedNpa = isLender && providerNpa === null && evidence
      ? NJEvidence.figures(evidence, stock.symbol, "netNpa", now, 155)
        .find((item) => item.basis === "consolidated" || stock.model === "Non-bank lenders")
      : null;
    const qualityMetrics = insurer ? [] : [
      isLender ? reported(legacy,"roa","Reported ROA",40,[0,0.5,1,1.5,2.5],"%")
        : reported(legacy,"roce","Reported ROCE",40,null,"%"),
      isLender ? reported(legacy,"patgrowth","Reported 3-year PAT CAGR",25,null,"%")
        : reported(legacy,"sales","Reported 3-year revenue CAGR",25,null,"%"),
      isLender ? reported(legacy,"roe","Reported ROE",25,null,"%")
        : reported(legacy,"cash","3-year operating cash / PAT",25,null,"%"),
      metric("Profitable quarters out of four",10,q?.profitable ?? null,[0,1,2,3,4],"quarters",q?.period)
    ];
    const resilienceMetrics = insurer ? [] : isLender ? [
      filedNpa ? {...metric(filedNpa.basis === "regulated parent" ? "Parent lender net non-performing loans" : "Net non-performing loans",
        50,filedNpa.value,[4,2,1,0.5,0.2],"%",filedNpa.period),filings:[filedNpa]}
        : reported(legacy,"npa","Net non-performing loans",50,[4,2,1,0.5,0.2],"%"),
      reported(legacy,"equityratio","Book equity / assets",30,[0,4,7,10,15],"%"),
      reported(legacy,"casa","CASA deposit mix",20,[10,20,30,40,50],"%")
    ] : [
      reported(legacy,"equityratio","Book equity / assets",45,[0,15,30,50,70],"%"),
      reported(legacy,"quick","Reported quick ratio",30,[0,0.5,1,1.5,2],"×"),
      reported(legacy,"cashyears","Cash-positive years out of three",25,[0,0.75,1.5,2.25,3],"years")
    ];
    const [qualityDefinition, valueDefinition, outlookDefinition, resilienceDefinition, governanceDefinition] = scoreDefinitions;
    const quality = category(qualityDefinition, qualityMetrics);
    const resilience = category(resilienceDefinition, resilienceMetrics);
    const evaluationDate = dateFormat.format(new Date(now*1000));
    const localReview = record?.governance;
    const localRisk = NJScoring.reviewedRisk(localReview, evaluationDate);
    const compiledReview = evidence ? NJEvidence.governance(evidence, stock.symbol, now) : null;
    const publishedRisk = compiledReview && compiledReview.status !== "inconclusive" ? compiledReview.status : "unknown";
    const risk = localRisk === "unknown" ? publishedRisk : localRisk;
    const governance = {...governanceDefinition, grade:governanceScores[risk], coverage:100, risk,
      review:localRisk !== "unknown" ? localReview : null, filed:compiledReview};
    const pillars = [quality, {...valueDefinition, grade:value.grade === null ? null : round(value.grade),coverage:value.grade === null ? 0 : 100},
      {...outlookDefinition,grade:round(outlook.score),coverage:100}, resilience, governance].map((item) =>
      ({...item, points:item.grade === null ? null : weightedThousandths(item.grade,item.weight)/1000}));
    const coverage = totalCoverage(pillars,"weight");
    const pending = [];
    if (value.grade === null) pending.push(value.reason);
    if (quality.coverage < 50) pending.push("More Business Quality figures are needed.");
    if (resilience.coverage < 50) pending.push("More Financial Resilience figures are needed.");
    // Reweighting the outlook must not make incomplete financial statements pass.
    if (totalCoverage(pillars,"previousWeight") < 75 && !pending.length) pending.push("More financial figures are needed to calculate the score.");
    const warnings = [];
    if (risk === "unknown") warnings.push(compiledReview
      ? "The filings give some Governance evidence. A full review is pending, so a temporary score of 50 adds 5 points."
      : "Governance is unreviewed. A temporary score of 50 adds 5 points.");
    if (risk === "concern" || risk === "severe") warnings.push(risk === "concern" ? "Governance concern documented." : "Serious governance failure documented.");
    if ((providerNpa ?? filedNpa?.value) >= 4) warnings.push("The reported net bad-loan ratio is at least 4%.");
    if (legacy.known.equityratio.value !== null && legacy.known.equityratio.value <= 0) warnings.push("Reported book equity is zero or negative.");
    if (outlook.coverage !== undefined && outlook.coverage < 100) warnings.push("Some outlook scores use a sector estimate or a temporary score.");
    const thousandths = pillars.reduce((sum,item) => sum+weightedThousandths(item.grade,item.weight),0);
    const score = pending.length ? null : Math.round(thousandths/100)/10;
    const previousScore = !pending.length
      ? Math.round(pillars.reduce((sum,item) => sum+weightedThousandths(
          item.id === "outlook" ? outlook.previousScore ?? item.grade : item.grade, item.previousWeight),0)/100)/10 : null;
    const provisional = coverage < 100 || risk === "unknown" || outlook.coverage < 100;
    const strongest = pillars.filter((p) => p.grade !== null && !(p.id === "governance" && risk === "unknown"))
      .sort((a,b) => b.grade-a.grade)[0];
    return {score, previousScore, unrounded:thousandths/1000, provisional, pending, warnings, pillars, governance, value, q,
      coverage, fiscalPeriod:annual?.period, strongest};
  }

  function shortlist(results, count, {reviewed = false, bear = false} = {}) {
    const industryCap = Math.floor(count/4);
    const exposureCounts = new Map();
    const scoreOf = (result) => bear ? result.final.bear.score : result.final.score;
    const ordered = results.filter((result) => reviewed ? result.final.eligible : result.final.preview)
      .sort((a,b) => scoreOf(b)-scoreOf(a) || b.final.coverage-a.final.coverage || a.symbol.localeCompare(b.symbol));
    const selected = [];
    for (const result of ordered) {
      const exposure = ["Banks","Financial services"].includes(result.sector) ? "Financials" : result.sector;
      const total = exposureCounts.get(exposure) || 0;
      if (total >= industryCap) continue;
      exposureCounts.set(exposure,total+1);
      selected.push(result);
      if (selected.length >= count) break;
    }
    return selected;
  }

  function rulesFor(model) {
    const definitions = Object.keys(NJScoring.profiles).includes(model) ? model : "General corporate";
    // Read the model's canonical anchors without a company-specific override.
    const stock = {symbol:"",sector:definitions,model:definitions};
    const legacy = NJAutoScore.evaluate(stock,{});
    const result = evaluate(stock,{},legacy,{score:50});
    const method = definitions === "Life insurance" ? "Specialist insurer disclosures required"
      : lenders.has(definitions) ? "P/B per 10% normalized ROE"
      : cyclical.has(definitions) ? "Price / normalized fiscal EPS" : "Price / estimated trailing EPS or reported fiscal EPS";
    const valueAnchors = lenders.has(definitions) ? [4,3,2,1.3,0.8] : legacy.rows.find((row) => row.id === "pricepe")?.anchors;
    return {model:definitions, pillars:result.pillars, method, valueAnchors};
  }

  return {evaluate, rulesFor, scoreDefinitions, governanceScores};
})();

if (typeof module !== "undefined") module.exports = NJRanking;
