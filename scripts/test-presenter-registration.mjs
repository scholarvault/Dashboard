import assert from "node:assert/strict";
import { presenterRegistrationAvailable as can } from "../src/app/public/presenter-registration.ts";

const now = Date.parse("2026-12-27T10:45:00Z");
const paper = { decision: "accepted", edition: { slug: "svacs-2027", over: false }, certificates: [] };
const conf = { slug: "svacs-2027", open: { registration: true }, status: "submission_open", registrationOpens: "2026-11-01T00:00:00Z", registrationCloses: "2027-01-30T18:29:59Z", ends: "2027-02-06T11:30:00Z", fees: [{ code: "faculty_researcher_usd", type: "delegate" }] };
assert(can(conf, paper, now));
for (const c of [null, {...conf,status:"completed"}, {...conf,status:"draft"}, {...conf,open:{registration:false}}, {...conf,registrationOpens:"2027-01-01"}, {...conf,registrationCloses:"2026-12-26"}, {...conf,ends:"2026-12-26"}, {...conf,fees:[{code:"listener_usd",type:"listener"}]}, {...conf,slug:"different"}, {...conf,registrationCloses:"not a date"}]) assert(!can(c,paper,now));
for (const p of [{...paper,decision:"pending"}, {...paper,decision:"minor_revision"}, {...paper,decision:"rejected"}, {...paper,edition:{...paper.edition,over:true}}, {...paper,certificates:[{kind:"Certificate of presentation"}]}]) assert(!can(conf,p,now));
console.log("16 presenter-registration eligibility checks passed.");
