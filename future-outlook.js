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

  const rubric = [
    {id:"moat", label:"Competitive moat", weight:30, previousWeight:35,
      question:"Can the company defend customers, market share and economics through switching costs, scale, distribution, cost advantage or barriers to entry?"},
    {id:"demand", label:"Demand and disruption", weight:40, previousWeight:25,
      question:"Which end markets grow or shrink in the next 3–5 years, and how much of current profit is exposed to substitution, regulation or insourcing?"},
    {id:"execution", label:"Execution and capital allocation", weight:20, previousWeight:25,
      question:"Has management converted opportunities into profitable growth? Assess investment returns, disciplined distributions, acquisitions and delivery against prior commitments."},
    {id:"risk", label:"Forward risks and controls", weight:10, previousWeight:15,
      question:"How well can management control material risks to future earnings, including policy, concentration, execution and operational risk? A higher grade means more manageable risks."}
  ];
  const anchors = "0 severe or deteriorating, 25 weak, 50 mixed, 75 strong with measurable evidence, 100 exceptional and independently corroborated across cycles. Use intermediate grades when the evidence supports them.";
  const evidencePoint = (grade, detail) => ({grade, detail});
  const coalDemand = source("IEA Electricity 2026 supply outlook", "https://www.iea.org/reports/electricity-2026/supply");
  const gcc = source("Nasscom–Zinnov FY2026 GCC research", "https://zinnov.com/centers-of-excellence/zinnov-nasscom-india-gcc-landscape-2026-report/");
  const coal = companies.COALINDIA.source;
  const coalDividend = source("Coal India FY2026 dividend filing", "https://nsearchives.nseindia.com/corporate/COALINDIA_01092026125837_Results.pdf#page=4");
  const airtel = source("Airtel Q2 FY27 results", "https://assets.airtel.in/static-assets/cms/investor/docs/quarterly_results/2026-27/Q2/Press-Release.pdf");
  const sbi = source("SBI Q2 FY27 analyst presentation", "https://sbi.bank.in/documents/17836/1275616/SBI%2BAnalyst%2BPresentation%2BQ2FY27_03112026.pdf/f1632614-c85d-6bb0-d5dd-3a600e6b6b21?t=1793695579455");
  const dsib = source("RBI’s 2026 D-SIB list", "https://www.rbi.org.in/Scripts/FS_PressRelease.aspx?prid=64025");
  const itDemand = evidencePoint(30, "AI can shrink paid routine development, testing and maintenance. Client-owned global capability centres can absorb work. Integration and regulated enterprise systems provide a counterweight.");
  const vintage = {
    COALINDIA: {
      date:"2026-11-28", sources:[coal,coalDividend,coalDemand],
      moat:evidencePoint(85,"The scale of coal production and established supply relationships protect the existing franchise. This advantage depends on customers continuing to need coal."),
      demand:evidencePoint(35,"Rising electricity demand supports coal volumes in the medium term. Renewables are expected to capture a larger share of incremental demand, limiting long-term growth."),
      execution:evidencePoint(45,"The dividend returns cash to shareholders. Diversification needs evidence of a meaningful contribution from new activities before it raises the growth grade."),
      risk:evidencePoint(45,"Concentration in coal and exposure to transition policy constrain the outlook. Domestic energy security provides some support."),
      trigger:"Sustained market-share losses would weaken the moat. Commercial returns from diversification or durable growth in coal offtake would improve the assessment."
    },
    BHARTIARTL: {
      date:"2026-11-05", sources:[airtel],
      moat:evidencePoint(80,"Licensed spectrum, network investment and a large customer base make national coverage difficult for a new competitor to replicate."),
      demand:evidencePoint(80,"Mobile data, broadband and enterprise connectivity support demand. The grade reflects observed subscriber and monetization trends alongside future connectivity needs."),
      execution:evidencePoint(70,"India mobile revenue grew 10.1% year over year and average revenue per user rose to ₹271. Cash generation after network and spectrum investment remains the test."),
      risk:evidencePoint(60,"Spectrum obligations, recurring network capex and tariff competition can absorb the benefits of higher usage."),
      trigger:"Higher revenue per user alongside stronger after-investment cash flow would improve the grade. Higher traffic with flat cash generation would weaken it."
    },
    SBIN: {
      date:"2026-11-23", sources:[sbi,dsib],
      moat:evidencePoint(85,"Around ₹63 lakh crore of deposits and extensive physical and digital distribution give SBI a large funding and customer franchise."),
      demand:evidencePoint(65,"Domestic credit and financial inclusion provide growth opportunities. Deposit competition and the credit cycle constrain how much of that demand translates into returns."),
      execution:evidencePoint(75,"SBI reported 11.1 crore registered YONO users and deposit growth of 12.27% year over year. Active engagement and funding economics matter more than registrations alone."),
      risk:evidencePoint(65,"The RBI requires an additional capital buffer for SBI. Asset quality across a credit downturn and operational controls remain important for equity investors."),
      trigger:"A durable funding-cost advantage and continued digital adoption would support the grade. Rising credit losses or persistent funding pressure would weaken it."
    },
    TCS: {
      date:"2026-11-28", sources:[companies.TCS.source, companyResearch.TCS.source, tech, gcc],
      moat:evidencePoint(65,"Deep client relationships and integrated enterprise systems support retention. Labor cost and staffing scale are less durable advantages as software delivery becomes automated."),
      demand:itDemand,
      execution:evidencePoint(50,"Reported AI revenue establishes commercial activity. Evidence that new work or retained savings offsets pressure on legacy revenue and margins remains incomplete."),
      risk:evidencePoint(40,"AI-led contract repricing and client insourcing can reset economics when contracts renew. Enterprise outsourcing and long-lived integrations provide some protection."),
      trigger:"Repeated evidence that contracted AI work and retained productivity gains exceed lost legacy profit would improve execution and risk grades."
    },
    INFY: {
      date:"2026-11-28", sources:[companies.INFY.source, companyResearch.INFY.source, tech, gcc],
      moat:evidencePoint(60,"Established delivery relationships and enterprise expertise support retention. Competitive bids and client-owned capability centres limit pricing power."),
      demand:itDemand,
      execution:evidencePoint(45,"Management’s AI revenue disclosure shows activity. The October guidance cut alongside reported pricing pressure weakens the case for a net earnings benefit."),
      risk:evidencePoint(40,"Routine services exposure and client insourcing raise renewal and pricing risk. Complex enterprise integration still needs scale and accountability."),
      trigger:"Evidence of sustained AI contract margins and net profit growth after legacy repricing would improve the outlook."
    },
    "M&M": {
      date:"2026-11-05", sources:[companies["M&M"].source,iea],
      moat:evidencePoint(70,"SUV market position and established distribution support scale. EV competition can change the economics of that advantage."),
      demand:evidencePoint(75,"EV adoption creates a product growth opportunity alongside demand for SUVs and farm equipment."),
      execution:evidencePoint(80,companies["M&M"].detail),
      risk:evidencePoint(55,"Margins and returns on new capacity depend on competition, battery economics and sustained volumes."),
      trigger:"Sustained EV adoption with attractive returns on invested capital would support a higher grade."
    }
  };

  function evaluateReviewed(stock, asOf=Date.now()/1000, previous=evaluate(stock,asOf)) {
    const has = (map,key) => Object.hasOwn(map,key) ? map[key] : null;
    const corporate = current(has(vintage,stock.symbol),asOf);
    const sector = evaluate({...stock,symbol:""},asOf);
    // Retain existing verified execution observations for partially reviewed
    // names. Missing company grades remain identifiable in the scorecard.
    const partialExecution = previous.evidence?.execution !== undefined ? previous.factors[2] : null;
    const fallback = {
      moat:{grade:50, detail:"Company moat is unassessed. The calculation uses the neutral midpoint."},
      demand:sector.factors[0],
      execution:{grade:50, detail:"Company execution and capital allocation are unassessed. The calculation uses the neutral midpoint."},
      risk:sector.factors[1]
    };
    const factors = rubric.map(({id,label,weight,previousWeight}) => {
      const reviewed = corporate?.[id] ?? (id === "execution" ? partialExecution : null);
      const basis = reviewed ? "Company evidence" : id === "moat" || id === "execution" ? "Unassessed" : "Sector baseline";
      return {...(reviewed ?? fallback[id]), label, weight, previousWeight, basis};
    });
    const score = round(factors.reduce((sum,item) => sum+item.grade*item.weight/100,0));
    const coverage = factors.reduce((sum,item) => sum+(item.basis === "Company evidence" ? item.weight : 0),0);
    const basis = coverage === 100 ? "Company review" : coverage ? "Partial company review" : "Sector baseline";
    const previousScore = round(factors.reduce((sum,item) => sum+item.grade*item.previousWeight/100,0));
    return {score, basis, coverage, factors, evidence:corporate || previous.evidence,
      trigger:corporate?.trigger, sources:corporate?.sources ?? [],
      sectorSource:corporate ? null : sector.sectorSource,
      industry:corporate ? null : sector.industry, previousScore};
  }

  return {evaluate, evaluateReviewed, combine, rubric, anchors};
})();

if (typeof module !== "undefined") module.exports = NJOutlook;
