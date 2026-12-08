"use strict";

const NJOutlook = (() => {
  const day = 86400;
  const evidenceMaxAge = 365 * day;
  const sectorWeight = 0.6;
  const round = (score) => Math.round(score * 10) / 10;
  const source = (label, url) => ({label, url});
  const survey = source("India Economic Survey 2025–26", "https://www.indiabudget.gov.in/economicsurvey/index.php");
  const rbi = source("RBI Annual Report 2025–26", "https://www.rbi.org.in/scripts/AnnualReportPublications.aspx?Id=1462");
  const iea = source("IEA India Renewable Energy Market Report 2026", "https://www.iea.org/reports/india-renewable-energy-market-report-2026/executive-summary");
  const tech = source("NITI Aayog technology services report", "https://www.niti.gov.in/sites/default/files/2026-02/Technology-Services-Reimagination-Ahead.pdf");
  const neutral = [50, 50, "Review the business mix and addressable demand.", "Review substitution, competition and regulation.", null];

  // Sector assumptions are directional inputs. They carry 60% of their
  // distance from neutral until company-specific exposure is documented.
  const sectors = {
    "IT services": [65, 15, "AI integration, data engineering and cloud modernization create new work.", "Automation can reduce billable hours for routine development, testing and support.", tech],
    Banks: [70, 55, "Formalization and digital distribution can expand credit and fee opportunities.", "Deposit competition, credit cycles and digital fraud can pressure returns.", rbi],
    "Non-bank lenders": [70, 40, "Underpenetrated borrowers and specialized credit offer room to grow.", "Wholesale funding, credit losses and borrower concentration can amplify downturns.", rbi],
    "Life insurance": [70, 55, "Protection and retirement needs support long-term demand.", "Product rules, distributor incentives and customer retention affect new business economics.", survey],
    "Financial platforms": [70, 35, "Growing market participation can support exchange and investment platform activity.", "Changes to derivatives trading and competition can reduce transaction revenue.", source("SEBI equity derivatives study", "https://www.sebi.gov.in/sebi_data/attachdocs/jul-2025/1751900271726.pdf")],
    FMCG: [60, 58, "Premium products and wider distribution offer room for growth.", "Private labels, local challengers and changing channels can erode pricing power.", survey],
    Consumer: [66, 48, "Formal retail and growing discretionary spending can expand demand.", "Digital distribution, newer brands and taste changes can weaken incumbents.", survey],
    Automobiles: [70, 32, "Vehicle demand and electrification create new product markets.", "The shift to EVs can strand combustion-engine capacity and introduce new competitors.", iea],
    Pharmaceuticals: [67, 47, "Specialty drugs, complex generics and domestic demand broaden the opportunity.", "Generic price erosion, regulatory inspections and launch timing can limit gains.", survey],
    Hospitals: [75, 55, "Demand for specialty care supports bed and network expansion.", "Staffing, reimbursement and expansion costs can constrain returns.", survey],
    "Metals & mining": [62, 37, "Infrastructure and electrification can lift demand for selected metals.", "Global excess capacity, emissions costs and substitution can pressure existing assets.", iea],
    Cement: [66, 43, "Housing and infrastructure spending support cement consumption.", "Local capacity additions, fuel costs and decarbonization can squeeze returns.", survey],
    Industrials: [75, 53, "Infrastructure and manufacturing investment support engineering demand.", "Order delays, working capital and project pricing can undermine execution.", survey],
    Infrastructure: [73, 50, "Logistics and transport investment can support throughput and projects.", "Permitting, concessions and construction delays can defer returns.", survey],
    Power: [80, 50, "Electrification and renewable integration increase demand for power, storage and transmission.", "Grid delays, payment risk and changes to dispatch affect project economics.", iea],
    Energy: [50, 30, "Domestic fuel and feedstock demand can support existing assets in the medium term.", "Electrification, clean energy and commodity swings can pressure legacy earnings.", iea],
    Telecom: [74, 48, "Mobile data, home broadband and enterprise connectivity support demand.", "Competition and recurring spectrum and network investment can limit monetization.", survey],
    Aviation: [76, 37, "Travel growth can support more routes and higher passenger volumes.", "Fleet deliveries, fuel prices and currency-sensitive leases can constrain the opportunity.", survey],
    Diversified: neutral,
    "General corporate": neutral
  };

  // Review the economics of the existing business alongside the new opportunity.
  // A published study can change the sector outlook without changing issuer data.
  const sectorResearch = {
    "IT services": {
      date: "2026-11-28",
      demand: 48,
      detail: "Net demand looks mixed for incumbent service providers. AI integration can create work and lower costs can unlock demand, while routine maintenance, testing and development can lose billable volume.",
      source: source("Moneycontrol report on Nasscom’s AI services research", "https://www.moneycontrol.com/news/business/information-technology/ai-to-disrupt-traditional-it-services-but-open-new-growth-opportunities-for-indian-tech-firms-nasscom-14090915.html")
    }
  };

  // In a disrupted business, retain only part of a positive execution grade
  // until independent evidence demonstrates a net contribution after offsets.
  const transitionCredit = {"IT services": 0.3};
  const companyResearch = {
    TCS: {
      date: "2026-10-08",
      detail: "Reuters reported weak sequential growth alongside rising reported AI revenue and cited analyst concerns about declining traditional revenue and AI-related pricing pressure.",
      source: source("Reuters analysis of TCS’s October results", "https://www.marketscreener.com/news/india-s-tcs-marginally-beats-second-quarter-revenue-estimates-ce785dded08dfe23")
    },
    INFY: {
      date: "2026-10-26",
      detail: "Reuters reported that Infosys reduced FY27 growth guidance amid AI-related pricing pressure, tougher competition and softer demand. The announced AI revenue share measures activity while these pressures affect group economics.",
      source: source("Reuters analysis of Infosys’s guidance cut", "https://www.marketscreener.com/news/india-s-infosys-falls-after-cutting-revenue-growth-guidance-for-fiscal-2027-ce785cdfd08df224")
    }
  };

  const companies = {
    TCS: {
      date: "2026-10-08", execution: 100,
      detail: "Q2 FY27 management reported annualized AI revenue of $3.1 billion, above 10% of overall revenue. Routine IT services still face automation pressure.",
      source: source("TCS Q2 FY27 earnings call", "https://www.tcs.com/content/dam/tcs/investor-relations/financial-statements/2026-27/q2/Management%20Commentary/Transcript%20of%20the%20Q2%202026-27%20Earnings%20Conference%20Call%20held%20on%20Oct%208%2C%202026.pdf#page=3")
    },
    INFY: {
      date: "2026-10-23", execution: 100,
      detail: "The Q2 FY27 fact sheet put AI at 10.5% of revenue. Infosys and its peers report AI using their own definitions.",
      source: source("Infosys Q2 FY27 fact sheet", "https://www.infosys.com/investors/documents/exchange-filings/2026/outcome-board-meeting23oct2026.pdf#page=3")
    },
    HCLTECH: {
      date: "2026-10-12", execution: 80,
      detail: "Management disclosed $219 million of Q2 FY27 Advanced AI revenue on $3.724 billion of total revenue. Its Advanced AI definition differs from broader AI categories.",
      source: source("HCLTech Q2 FY27 results", "https://www.hcltech.com/de-de/press-releases/hcltech-delivers-strong-q2-led-record-deal-bookings-33-billion")
    },
    TECHM: {
      date: "2026-10-15", execution: 65,
      detail: "Q2 FY27 disclosures described client AI engineering work. Management said it planned to begin reporting AI revenue in H2 FY27, so the disclosed deals carry less weight than measured revenue.",
      source: source("Tech Mahindra Q2 FY27 earnings call", "https://insights.techmahindra.com/investors/tml-q2-fy-27-earnings-call-transcript.pdf#page=10")
    },
    "M&M": {
      date: "2026-11-05", execution: 80,
      detail: "Q2 FY27 disclosures reported 23,345 electric SUV billings and EV penetration of 12.7% within M&M's SUV volumes. This is segment adoption evidence.",
      source: source("Mahindra Q2 FY27 analyst presentation", "https://www.mahindra.com/sites/default/files/2026-11/M%26M%20Q2F27%20Analyst%20Meet%20%E2%80%93%20Presentations%20deck%20%E2%80%93%205th%20November%202026%20.pdf#page=39")
    },
    POWERGRID: {
      date: "2026-11-01", execution: 65,
      detail: "The Q2 FY27 presentation reported about ₹2.20 lakh crore of transmission works in hand. A project pipeline demonstrates committed activity ahead of commissioning.",
      source: source("POWERGRID Q2 FY27 investor presentation", "https://powergrid.in/sites/default/files/financials_presentations/POWERGRID_Q2FY27.pdf#page=12")
    },
    COALINDIA: {
      date: "2026-10-29",
      resilience: {grade: 20, detail: "Coal dominates the disclosed business mix. Domestic power demand supports the core business, with rising renewable generation limiting its longer-term resilience."},
      source: source("Coal India Q2 FY27 exchange filing", "https://nsearchives.nseindia.com/corporate/ixbrl/INTEGRATED_FILING_INDAS_206574_29102026182347_iXBRL_WEB.html")
    },
    RELIANCE: {
      date: "2026-10-30", execution: 65,
      demand: {grade: 70, detail: "Fixed broadband and digital services give Reliance a growth driver alongside its mature refining business."},
      resilience: {grade: 55, detail: "Telecom and retail diversify fossil-fuel exposure. The group still has material exposure to refining and petrochemicals."},
      detail: "Jio's operating broadband business provides evidence of adoption. New energy and planned AI infrastructure still depend on commissioning and monetization.",
      source: source("Reliance Q2 FY27 analyst presentation", "https://www.ril.com/sites/default/files/2026-10/RIL-2Q_FY27_Analyst_Presentation_30Oct26.pdf")
    }
  };

  function exposureFactor(label, weight, companyFactor, baseline, detail) {
    return {label, weight, grade: companyFactor?.grade ?? 50 + (baseline - 50) * sectorWeight,
      detail: companyFactor?.detail ?? detail};
  }

  function ageOf(record, asOf) {
    return asOf - Date.parse(record?.date) / 1000;
  }

  function current(record, asOf) {
    const age = ageOf(record, asOf);
    return age >= 0 && age < evidenceMaxAge ? record : null;
  }

  function executionFactor(evidence, external, unverifiedCredit, reviewExpired) {
    const reported = evidence?.execution ?? 50;
    const credit = external?.netBenefitVerified ? 1 : unverifiedCredit;
    const grade = reported > 50 ? 50 + (reported - 50) * credit : reported;
    return {label: "Company execution", weight: 35, grade, detail: evidence?.detail ??
      (reviewExpired ? "The previous company evidence is due for review. Neutral execution is used." : "Company execution is unassessed and uses the neutral midpoint."),
      adjustment: grade < reported ? `Initial execution grade ${reported}. The score counts ${credit * 100}% of points above neutral until independent evidence shows new business or retained productivity savings outweighing pressure on legacy work.` : ""};
  }

  function evaluate(stock, asOf = Date.now() / 1000) {
    const sector = Object.hasOwn(sectors, stock.model) ? sectors[stock.model] : neutral;
    const [demand, resilience, opportunity, threat, sectorSource] = sector;
    const review = Object.hasOwn(companies, stock.symbol) ? companies[stock.symbol] : null;
    const evidence = current(review, asOf);
    const industry = current(Object.hasOwn(sectorResearch, stock.model) ? sectorResearch[stock.model] : null, asOf);
    const external = current(Object.hasOwn(companyResearch, stock.symbol) ? companyResearch[stock.symbol] : null, asOf);
    const unverifiedCredit = Object.hasOwn(transitionCredit, stock.model) ? transitionCredit[stock.model] : 1;
    const factors = [
      exposureFactor("Structural demand", 30, evidence?.demand, industry?.demand ?? demand, industry?.detail ?? opportunity),
      exposureFactor("Resilience to disruption", 35, evidence?.resilience, resilience, threat),
      executionFactor(evidence, external, unverifiedCredit, ageOf(review, asOf) >= evidenceMaxAge)
    ];
    const score = round(factors.reduce((total, factor) => total + factor.weight * factor.grade / 100, 0));
    const basis = evidence && (industry || external) ? "Disclosure + research"
      : evidence ? "Company disclosure" : sectorSource ? "Sector baseline" : "Neutral baseline";
    return {score, basis, factors, evidence, sectorSource, industry, external};
  }

  function combine(fundamentals, outlook) {
    if (fundamentals.score === null) return {score: null, average: null};
    // Both component scores are displayed to a tenth. Use integer tenths
    // so that an average ending in .05 rounds consistently.
    const totalTenths = Math.round(fundamentals.score * 10) + Math.round(outlook.score * 10);
    const average = Math.round(totalTenths / 2) / 10;
    return {score: Math.min(average, fundamentals.cap), average};
  }

  return {evaluate, combine};
})();

if (typeof module !== "undefined") module.exports = NJOutlook;
