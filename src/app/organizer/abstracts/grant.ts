/**
 * Fee waiver suggestion, as production's travel-grant classifier does it:
 * a student (declared, or at a university, institute or college) whose
 * institution is in a low-income or lower-middle-income economy (World Bank
 * FY25/26 lists) is suggested for a waiver; an author who applied on the
 * form is always shown. The institution's country comes from ROR (Research
 * Organization Registry). Here the sample papers carry their ROR match; with
 * real data the Worker looks it up (api.ror.org, organizations?query=…).
 */

import { countryOption } from "@/app/countries";

const LIC = ["Afghanistan", "Burkina Faso", "Burundi", "Central African Republic", "Chad", "Congo (DRC)", "Eritrea", "Ethiopia", "Gambia", "Guinea", "Guinea-Bissau", "Liberia", "Madagascar", "Malawi", "Mali", "Mozambique", "Niger", "North Korea", "Rwanda", "Sierra Leone", "Somalia", "South Sudan", "Sudan", "Syria", "Togo", "Uganda", "Yemen", "Zambia"];
const LMIC = ["Angola", "Bangladesh", "Benin", "Bhutan", "Bolivia", "Cambodia", "Cameroon", "Comoros", "Congo (Republic)", "Ivory Coast", "Djibouti", "Egypt", "El Salvador", "Eswatini", "Ghana", "Haiti", "Honduras", "India", "Indonesia", "Iran", "Jordan", "Kenya", "Kiribati", "Kyrgyzstan", "Laos", "Lebanon", "Lesotho", "Mauritania", "Micronesia", "Mongolia", "Morocco", "Myanmar", "Nepal", "Nicaragua", "Nigeria", "Pakistan", "Papua New Guinea", "Philippines", "Samoa", "Sao Tome and Principe", "Senegal", "Solomon Islands", "Sri Lanka", "Tajikistan", "Tanzania", "Timor-Leste", "Tunisia", "Ukraine", "Uzbekistan", "Vanuatu", "Vietnam", "Palestine", "Zimbabwe"];

export type Income = "Low income" | "Lower-middle income" | "Upper-middle or high income" | "Unknown";
export type WaiverStatus = "none" | "concession_50" | "full_waiver" | "dismissed";
export type Waiver = { status: WaiverStatus; code?: string; redeemedBy?: string };

export type GrantFacts = { inst: string; country?: string; applied?: boolean; student?: boolean; ror?: string };
export type GrantCheck = { applied: boolean; student: boolean; studentWhy: string; country: string; income: Income; candidate: boolean; reason: string };

export function incomeOf(country?: string): Income {
  const c = countryOption(country)?.label.toLowerCase();
  if (!c) return "Unknown";
  if (LIC.some((n) => n.toLowerCase() === c)) return "Low income";
  if (LMIC.some((n) => n.toLowerCase() === c)) return "Lower-middle income";
  return "Upper-middle or high income";
}

export function checkGrant(f: GrantFacts): GrantCheck {
  const applied = !!f.applied;
  const inst = f.inst.toLowerCase();
  const fromInst = /student|scholar|ph\.?d|undergraduate|postgraduate|university|institute|college|campus|academy|polytechnic/.test(inst);
  const student = applied || !!f.student || fromInst;
  const studentWhy = applied ? "Applied for the student grant" : f.student ? "Declared a student" : fromInst ? "Studies or works at a university, institute or college" : "Not shown as a student";
  const country = countryOption(f.country)?.label ?? "Unknown";
  const income = incomeOf(f.country);
  const developing = income === "Low income" || income === "Lower-middle income";
  const candidate = student && developing;
  const reason = income === "Unknown"
    ? "Confirm the country before assessing the income group for this waiver."
    : applied && candidate
      ? `Applied for a 100% student fee waiver, and qualifies: a student in ${country} (${income.toLowerCase()}).`
      : applied
        ? `Applied for a 100% student fee waiver, but ${country} is outside the automatic rule. The committee decides.`
        : candidate
          ? `Suggested: a student in ${country} (${income.toLowerCase()}). They did not apply; you can offer one.`
          : developing
            ? `${country} qualifies (${income.toLowerCase()}), but the author is not shown as a student.`
            : student
              ? `A student, in an ${income.toLowerCase()} economy, so not suggested.`
              : "A standard registration. Nothing suggests a waiver.";
  return { applied, student, studentWhy, country, income, candidate, reason };
}

/** What the waiver button says, as production labels it. */
export function waiverLabel(w: Waiver, g: GrantCheck): string {
  if (w.status === "full_waiver") return "100% waived";
  if (w.status === "concession_50") return "50% concession";
  if (w.status === "dismissed") return "Waiver dismissed";
  if (g.applied) return "Grant applicant";
  if (g.candidate) return "Waiver suggested";
  return "Fee waiver";
}
