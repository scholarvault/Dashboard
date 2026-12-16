/**
 * Sample papers for the review desk (Demo data on). Fictional text, no real
 * authors. The ids match the sample "Assigned to you" widget.
 */
import type { ReactNode } from "react";

export type Paper = {
  id: string;
  title: string;
  conference: string;
  track: string;
  type: string;
  /** Unknown for a real paper (only the PDF knows). */
  pages?: number;
  /** Null when the chair set no due date; negative when it is late. */
  dueDays: number | null;
  keywords: string[];
  /** What the automatic conflict check compared, and whether it passed. */
  checks: { label: string; ok: boolean }[];
  /** Set when the check found something the reviewer should weigh. */
  overlap: string | null;
  /** `node` adds content under a section's text (the real paper's Open the paper panel). */
  sections: { id: string; title: string; body: string[]; node?: ReactNode }[];
};

const CLEAR_CHECKS = [
  { label: "Your institutions and the authors' do not overlap", ok: true },
  { label: "You have not co-authored with them in the last 5 years", ok: true },
  { label: "None of them is your supervisor or student", ok: true },
];

export const PAPERS: Record<string, Paper> = {
  "214": {
    id: "214",
    title: "Federated learning for crop yield prediction in semi-arid districts",
    conference: "ICDS 2027",
    track: "Applied ML",
    type: "Full paper",
    pages: 8,
    dueDays: 2,
    keywords: ["federated learning", "crop yield", "remote sensing"],
    checks: CLEAR_CHECKS,
    overlap: null,
    sections: [
      {
        id: "abstract",
        title: "Abstract",
        body: [
          "Yield forecasts in semi-arid districts depend on farm records that cooperatives are unwilling to pool. We train a yield model across 14 cooperatives without moving their records, using federated averaging over satellite indices and soil tests.",
          "The federated model comes within 6% of a model trained on pooled data and beats each cooperative's local model by 18% on average. We release the training code and a synthetic benchmark.",
        ],
      },
      {
        id: "method",
        title: "Method",
        body: [
          "Each cooperative holds sowing dates, input use and harvest weights for its members. Every round, a cooperative trains a gradient-boosted model for two epochs on its own records and sends only the model update to a coordinator, which averages the updates weighted by record count.",
          "Features combine fortnightly vegetation indices with soil nitrogen and moisture from the state soil-health cards. Rounds stop when the validation error changes by less than 0.5% for three rounds in a row.",
        ],
      },
      {
        id: "results",
        title: "Results",
        body: [
          "On a held-out season, the federated model reaches a mean absolute error of 312 kg per hectare, against 294 for the pooled model and 381 for the average local model.",
          "Gains are largest for the four smallest cooperatives, whose local models had fewer than 200 records each. The paper does not report variance across seeds or the effect of drought years.",
        ],
      },
      {
        id: "references",
        title: "References",
        body: ["31 references. Most are from 2019 to 2024; two of the federated-learning baselines cited are preprints that were later revised."],
      },
    ],
  },
  "231": {
    id: "231",
    title: "Low-cost spectroscopy for milk adulteration screening",
    conference: "ICDS 2027",
    track: "Health informatics",
    type: "Short paper",
    pages: 5,
    dueDays: 6,
    keywords: ["spectroscopy", "food safety", "low-cost sensing"],
    checks: CLEAR_CHECKS,
    overlap: null,
    sections: [
      {
        id: "abstract",
        title: "Abstract",
        body: ["We test a handheld near-infrared sensor that costs under ₹4,000 for screening milk for added water, urea and starch at collection centres. On 600 samples it flags adulteration with 91% sensitivity."],
      },
      {
        id: "method",
        title: "Method",
        body: ["Samples were spiked in the lab at five concentrations and scanned three times each. A partial least-squares model was trained on 400 samples and tested on 200."],
      },
      {
        id: "results",
        title: "Results",
        body: ["Sensitivity is 91% and specificity 87% overall, but sensitivity for starch at the lowest concentration falls to 64%. Field samples from collection centres were not tested."],
      },
    ],
  },
  "240": {
    id: "240",
    title: "Graph neural networks for power-grid fault localisation",
    conference: "ICDS 2027",
    track: "Networks",
    type: "Full paper",
    pages: 9,
    dueDays: 11,
    keywords: ["graph neural networks", "power grids", "fault localisation"],
    checks: [
      { label: "One author lists the same institution as you", ok: false },
      { label: "You have not co-authored with them in the last 5 years", ok: true },
      { label: "None of them is your supervisor or student", ok: true },
    ],
    overlap: "One author lists the same institution as you.",
    sections: [
      {
        id: "abstract",
        title: "Abstract",
        body: ["We locate faults in distribution grids from sparse sensor readings with a graph neural network that follows the grid's topology. On two benchmark feeders it narrows a fault to three buses in 94% of cases."],
      },
      {
        id: "method",
        title: "Method",
        body: ["Buses are nodes and lines are edges. Message passing runs for four layers over voltage and current phasors, and a ranking head scores each bus as the fault location."],
      },
      {
        id: "results",
        title: "Results",
        body: ["The model beats an impedance-based method by 21 points on the larger feeder. Results with missing sensors are reported only for one feeder."],
      },
    ],
  },
};
