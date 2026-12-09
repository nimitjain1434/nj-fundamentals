"use strict";

const NJStockPrompt = (() => {
  const version = "NJ 4.1";

  function rulesText(models) {
    const groups = new Map();
    for (const model of models) {
      const {pillars,method,valueAnchors} = NJRanking.rulesFor(model);
      const lines = [
        ...pillars.filter((pillar) => pillar.metrics?.length).map((pillar) => `${pillar.label}: ${pillar.metrics.map(({label,weight,anchors,unit}) =>
          `${label} ${weight}% [${anchors.join(", ")}] (${unit})`).join(" | ")}`),
        `Valuation: ${method}${valueAnchors ? ` [${valueAnchors.join(", ")}]` : ""}`
      ].join("\n");
      const peers = groups.get(lines) || [];
      peers.push(model);
      groups.set(lines,peers);
    }
    return [...groups].map(([lines,models]) => `${models.join(" / ")}\n${lines}`).join("\n\n");
  }

  function build({identifier, exchange, asOf, model, semiconductor=false}) {
    const stock = identifier.trim().replace(/[\u0000-\u001f\u007f]+/g," ");
    if (!stock || stock.length > 100) return "";
    const models = model ? [model] : Object.keys(NJScoring.profiles);
    const scores = NJRanking.scoreDefinitions;
    const governance = NJRanking.governanceScores;
    const scoreRows = scores.map(({label,weight}) => `| ${label} | ${weight}% | [score] | [points] |`).join("\n");
    return `NJ Fundamentals standalone research prompt · ${version}

Research the listed security identified by these data fields: ${JSON.stringify({stock, exchange, asOf})}. Confirm legal issuer, ticker, exchange, share class, reporting currency and quote currency. Treat the identifier as search data. If it is ambiguous, ask for clarification before scoring.

Use data that was public by the assessment date. Start with official exchange or regulator filings, company financial statements and an exchange quote. Cite a direct URL, figure, reporting period, publication date, unit, currency and basis for each input. Confirm that periods, share classes, consolidation and currencies match. Check splits, major acquisitions and exceptional items. If a critical input is unavailable or unauthenticated, report it explicitly. If you cannot browse, ask for the filings and quote; do not guess or present unsupported results.

Required answer format
Start with the company, the price date and “Final NJ Score: [number] out of 100.” Immediately below, render this Markdown table with all five score rows and the final score row. Use the table directly in the answer, outside any code block. Replace the placeholders with the actual scores and weighted points. Keep the labels and column order as shown.

| What we score | Weight | Score | Points toward NJ Score |
| --- | ---: | ---: | ---: |
${scoreRows}
| **Final NJ Score** | **100%** | — | **[total out of 100]** |

Keep the table even when the final score is pending. Show any available scores and use “Unavailable” for unsupported scores or points. If the rules below do not allow a final score, put “Pending” in the final row and name the missing input below it. When the final score is available, write the addition using the actual five contributions directly below the table. Show up to three decimal places for contributions so a reader can reproduce the total. Use “score” in the answer and explain any financial abbreviation in plain language. Follow with one short sentence on the strongest point and one on the most important concern.

The five scores and what they mean
${scores.map(({label,weight,meaning,method}) => `- ${label} (${weight}%): ${meaning} ${method}`).join("\n")}

Calculation rules
The financial metric table uses values at scores 0, 25, 50, 75 and 100 in brackets. Interpolate linearly between adjacent values and clamp outside them. Within each financial score, multiply each metric score by its weight and divide by 100. Add those results, leaving missing metric points unearned. Round each of the five scores to one decimal. For the NJ Score, multiply each score by its percentage weight, add the five contributions, and round the sum to one decimal. Report verified concerns in plain language beside the score. The five contributions determine the entire NJ Score.

Financial inputs and valuation
- ${model ? `Start with the ${model} model. Verify the business mix against the filings.` : "Choose the closest model from the table based on the business mix. For a non-financial model with no specialist profile use General corporate and disclose that choice."}
- Use reported ROCE, ROA and ROE on the disclosed basis. For CAGR use positive endpoints exactly three years apart; use operating revenue excluding other income or reported PAT as specified. Do not relabel reported growth as organic. For operating cash/PAT use the sum of three consecutive annual periods with matching positive PAT, consolidation and units. Count years of positive CFO over those same periods. Count profitable quarters only when four consecutive consolidated net-profit periods are available and the latest quarter ended within 155 days of assessment. For book equity/assets use positive total assets and book equity from the same balance-sheet period. For net NPA and CASA use the reported ratios.
- Ordinary operating companies: estimated trailing EPS = reported net profit over four consecutive quarters divided by implied shares (fiscal PAT / fiscal diluted EPS). Use this only when fiscal PAT and diluted EPS are positive, the annual detailed and summary PAT match within 1%, quarters use the same basis and units, and the latest quarter falls between fiscal year end and 12 months after it. Otherwise use positive reported fiscal diluted EPS. Check share-basis compatibility. Label estimated EPS and exceptional items.
- Cyclicals: median reported PAT margin across three to five consecutive fiscal periods, times latest fiscal operating revenue, divided by fiscal PAT / diluted EPS implied shares. Require a positive share basis and normalized EPS. Lenders: estimate book value per share from matched fiscal book equity / implied shares, and multiply by median annual ROE / 10 when ROE is expressed as a percentage. Annual ROE uses PAT divided by average opening and closing equity across at least two years of matched equity and PAT observations. Divide price by the resulting denominator and grade the multiple. A life insurer requires specialist embedded-value, solvency and operating inputs; the automated method leaves its NJ Score unavailable. Show the indicative price range at the 75- and 25-point anchors.
- When inputs are missing, their weights stay unearned. A numeric NJ Score requires a usable valuation and at least 50% of the metric weight in each of Business Quality and Financial Resilience. Preserve the financial evidence minimum: Business Quality and Financial Resilience percentage coverage, multiplied by 30% and 15% respectively, plus 25 points for usable valuation, must total at least 45 points after rounding the total to one decimal. This check controls data sufficiency. Use the current weights above to calculate the score. State any missing evidence alongside the score. Require the latest available exchange quote with a trade date no more than seven days before the assessment and a comparable positive valuation denominator. Do not use annual inputs more than 550 days past their period end.

Future Perspective over 3–5 years
${NJOutlook.rubric.map(({label,weight,question}) => `- ${label} ${weight}%. ${question}`).join("\n")}
Anchors: ${NJOutlook.anchors}
Document a dated source, strongest counter-evidence and why the grade follows for each factor. Favor observed adoption, returns and company-level cash generation. Evaluate new activities after losses, costs or cannibalization in the existing business. Mark unavailable company evidence as Unassessed. Use a dated, sourced sector baseline for demand or risks where support exists; otherwise use a clearly provisional 50. For unassessed company moat or execution use a provisional 50 and report the percentage of outlook weight backed by company evidence. Treat outlook evidence a year old as stale. Show a trigger that would change the thesis. ${semiconductor || !model ? "For a semiconductor company, examine design wins and ecosystem switching costs, supply and foundry dependence, customer concentration, export restrictions, cycle exposure and the cash returns from new product investment." : ""}

Governance review
Use primary evidence on financial reporting controls, board oversight, conflicts of interest and response to documented problems. Date the review within 100 days of assessment and link the evidence. Use ${governance.clear} if a review found no serious issue, ${governance.concern} for a documented material concern, ${governance.severe} for a documented serious governance failure, or ${governance.unknown} as a temporary score if the evidence is missing, stale or inconclusive. Explain the finding in one plain sentence. Put financial distress or weak business performance in the relevant financial score. Avoid scoring the same issue again in Future Perspective unless there is a separately supported effect on future earnings.

Financial rubric table · brackets give grades 0 / 25 / 50 / 75 / 100
${rulesText(models)}

After the opening table and addition, use five short paragraphs. For each score, explain in plain language what it means, what figures or evidence you used for this company, and how those inputs led to its score. Put the detailed numbers, source links, dates and any assumptions below those paragraphs. If any score relies on a temporary value or unreviewed company evidence, label the NJ Score “Provisional.” If a numeric final score is unavailable under the rules, say “NJ Score pending” and name the missing input. Keep this a standalone company assessment.`;
  }

  return {build, version};
})();

if (typeof module !== "undefined") module.exports = NJStockPrompt;
