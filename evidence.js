"use strict";

const NJEvidence = (() => {
  const day = 86400;
  const hosts = ["nseindia.com","nseindia.in","bseindia.com","rbi.org.in","sebi.gov.in","irdai.gov.in","sbi.bank.in","airtel.in"];
  const clean = (value) => typeof value === "string" && Boolean(value.trim());
  const date = (value) => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
    const stamp = Date.parse(value);
    return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0,10) === value ? stamp/1000 : NaN;
  };
  function sourceValid(source) {
    if (!source || !clean(source.title) || !Number.isFinite(date(source.published))) return false;
    try {
      const url = new URL(source.url);
      return url.protocol === "https:" && !url.username && !url.password && !url.port
        && hosts.some((host) => url.hostname === host || url.hostname.endsWith("."+host));
    } catch { return false; }
  }
  const requireValue = (good, reason) => { if (!good) throw new Error(reason); };

  function compile(data) {
    requireValue(data?.version === 1 && Array.isArray(data.figures) && Array.isArray(data.governance), "Invalid filing evidence format.");
    const entries = new Set();
    for (const item of data.figures) {
      const context = `${item?.symbol || "unknown company"} ${item?.metric || "unknown figure"}`;
      const key = `${context} ${item?.period}`;
      requireValue(!entries.has(key), `Duplicate filing figure: ${key}.`);
      entries.add(key);
      requireValue(item && /^[A-Z0-9&-]{1,30}$/.test(item.symbol) && sourceValid(item.source)
        && clean(item.detail) && date(item.period) <= date(item.source.published) && Number.isFinite(item.value), `Invalid filing source or figure: ${context}.`);
      const validNpa = item.metric === "netNpa" && item.unit === "%"
        && ["consolidated","regulated parent"].includes(item.basis) && item.value >= 0 && item.value <= 100;
      const validCash = item.metric === "operatingCash" && item.unit === "INR crore" && item.basis === "consolidated"
        && /^(03-31|06-30|09-30|12-31)$/.test(item.period.slice(5));
      requireValue(validNpa || validCash, `Unsupported unit or basis: ${context}.`);
      requireValue(item.replaces === undefined || (validCash && Number.isFinite(item.replaces)), `Invalid restatement marker: ${context}.`);
    }
    for (const review of data.governance) {
      const key = `${review?.symbol} governance ${review?.through}`;
      requireValue(!entries.has(key), `Duplicate Governance review: ${key}.`);
      entries.add(key);
      requireValue(review && /^[A-Z0-9&-]{1,30}$/.test(review.symbol) && ["clear","concern","severe","inconclusive"].includes(review.status)
        && date(review.through) <= date(review.checked) && clean(review.detail) && Array.isArray(review.sources)
        && review.sources.length && review.sources.every((source) => sourceValid(source) && date(source.published) <= date(review.through)),
      `Invalid Governance review: ${key}.`);
    }
    return data;
  }

  function figures(book, symbol, metric, asOf, maxAge) {
    return (book?.figures || []).filter((row) => row.symbol === symbol && row.metric === metric
      && date(row.source.published) <= asOf && asOf-date(row.period) <= maxAge*day)
      .sort((a,b) => b.period.localeCompare(a.period));
  }

  function governance(book, symbol, asOf) {
    return (book?.governance || []).filter((row) => row.symbol === symbol && date(row.through) <= asOf && asOf-date(row.through) <= 100*day)
      .sort((a,b) => b.through.localeCompare(a.through))[0];
  }

  function fillCash(book, stock, payload, asOf) {
    if (stock.symbol === "M&M") return payload;
    const cash = payload?.sections?.cash;
    const current = cash?.data;
    const operating = current?.cash_flow?.find((row) => row.category === "operating");
    if (current?.type !== "consolidated" || current?.time_period !== "yearly" || current?.units_in !== "crore"
      || !Array.isArray(operating?.history)) return payload;
    const items = figures(book,stock.symbol,"operatingCash",asOf,1600).map((item) => {
      const [year,month] = item.period.split("-");
      const name = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][Number(month)-1];
      return {value:item.value, period:`${name} ${year}`, filing:item};
    }).filter((item) => {
      const original = NJDataView.numeric(operating.history.find((row) => row.period === item.period)?.value);
      return original === null || item.filing.replaces === original;
    });
    if (!items.length) return payload;
    const history = [...operating.history.filter((row) => !items.some((item) => item.period === row.period)),...items];
    const cash_flow = current.cash_flow.map((row) => row === operating ? {...row,history} : row);
    return {...payload,sections:{...payload.sections,cash:{...cash,data:{...current,cash_flow}}}};
  }

  return {compile, figures, governance, fillCash};
})();

if (typeof module !== "undefined") module.exports = NJEvidence;
