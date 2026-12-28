// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import {designOf,mailHeader} from "../../../../../src/lib/conferenceMail";
import { scope } from "../../../shim/context";
export type ConferenceEmailRow = {
  id: string;
  template_key: string;
  recipient_email: string;
  template_data: Record<string, unknown> | null;
  attempts: number;
};

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function absoluteAppUrl(path: unknown) {
  let origin = "https://app.scholarvault.in";
  try {
    const requestOrigin = new URL(scope().request.url).origin;
    if (requestOrigin === "https://app.scholarvault.in" || requestOrigin === "https://preview.app.scholarvault.in") origin = requestOrigin;
  } catch { /* standalone template rendering defaults to production */ }
  const raw = String(path || "");
  if (/^https:\/\//i.test(raw)) return raw;
  return `${origin}${raw.startsWith("/") ? raw : `/${raw}`}`;
}

export function retryDelayMinutes(attempt: number) {
  return Math.min(12 * 60, 5 * 2 ** Math.max(0, attempt - 1));
}

export function cleanPaperDisplayTitle(raw: unknown): string {
  if (!raw) return "";
  const str = String(raw).trim();
  const boldMatch = str.match(/^\s*\*\*([^*]+)\*\*/);
  if (boldMatch) {
    return boldMatch[1].trim();
  }
  const firstLine = str.split(/[\r\n]+/)[0].trim();
  if (firstLine.length < str.length && firstLine.length > 0) {
    return firstLine.replace(/[*_`#]/g, "").trim();
  }
  return str.replace(/[*_`#]/g, "").trim();
}

export function sanitizeSubjectTitle(raw: unknown, maxLength = 130): string {
  if (!raw) return "";
  const cleaned = cleanPaperDisplayTitle(raw);
  const singleLine = cleaned.split(/[\r\n]+/)[0].replace(/\s+/g, " ").trim();
  if (singleLine.length > maxLength) {
    return singleLine.slice(0, maxLength - 3).trimEnd() + "...";
  }
  return singleLine;
}

type MetadataItem = {
  label: string;
  value: string;
};

type RenderedCopy = {
  subject: string;
  heading: string;
  message: string;
  actionLabel: string;
  actionUrl: string;
  metadata: MetadataItem[];
  nextSteps: string[];
};

function buildTemplateCopy(
  row: ConferenceEmailRow,
  data: Record<string, unknown>,
  letterAttached = false,
): RenderedCopy {
  const confName = String(data.conferenceName || "ScholarVault Conference").trim();
  let tag = String(data.conferenceTag || data.shortName || "").trim();
  if (!tag && confName && confName !== "ScholarVault Conference") {
    if (confName.length <= 24) {
      tag = confName;
    } else {
      const yearMatch = confName.match(/\b(20\d\d)\b/);
      const year = yearMatch ? ` ${yearMatch[1]}` : "";
      // Drop the year token before building the acronym, otherwise "2027" contributes a "2".
      const words = confName
        .replace(/&/g, "")
        .replace(/\b20\d\d\b/g, " ")
        .split(/\s+/)
        .filter(Boolean);
      const acronym = words.map((w) => w[0]).join("").toUpperCase();
      if (acronym.length >= 3 && acronym.length <= 7) {
        tag = `${acronym}${year}`;
      } else {
        tag = confName.slice(0, 24).trim();
      }
    }
  }
  tag = tag.replace(/^\[+|\]+$/g, "").trim();
  const tagPrefix = tag ? `[${tag}] ` : "";
  const rawPaper = String(
    data.paperTitle || data.submissionNumber || "your submission",
  ).trim();
  const paper = cleanPaperDisplayTitle(rawPaper) || rawPaper;
  const paperSubject = sanitizeSubjectTitle(rawPaper, 130) || "your submission";
  const refId = String(data.submissionNumber || "").trim();
  const registration = String(
    data.registrationNumber || "your registration",
  ).trim();
  const amount = [data.currency, data.amount].filter(Boolean).join(" ");
  const status = String(data.status || "updated").replaceAll("_", " ");
  const comments = typeof data.comments === "string" ? data.comments.trim() : "";
  const portal = absoluteAppUrl(data.actionUrl || "/dashboard");
  const actionUrl = absoluteAppUrl(
    data.actionUrl ||
      data.invitationUrl ||
      data.claimUrl ||
      data.verificationUrl ||
      portal,
  );
  const recipientName = escapeHtml(
    data.recipientName ||
      (row.recipient_email ? row.recipient_email.split("@")[0] : "") ||
      "Researcher",
  );

  switch (row.template_key) {
    case "guest_submission_confirmation": {
      return {
        subject: `${tagPrefix}Abstract Submission Received: ${refId || paperSubject}`,
        heading: "Abstract Submission Received",
        message: `Thank you for submitting your abstract to <strong>${escapeHtml(confName)}</strong>. Please verify your email address below to confirm your submission and activate live tracking. Once confirmed, your manuscript will be queued for formal editorial screening.`,
        actionLabel: "Verify Email & View Submission →",
        actionUrl,
        metadata: [
          {
            label: "Submission Reference",
            value: `<code style="font-family:monospace;font-weight:700;color:#111827">${escapeHtml(refId)}</code>`,
          },
          {
            label: "Paper Title",
            value: `<strong>${escapeHtml(paper)}</strong>`,
          },
          ...(data.authorInstitution
            ? [
                {
                  label: "Institution",
                  value: escapeHtml(String(data.authorInstitution)),
                },
              ]
            : []),
          {
            label: "Conference",
            value: escapeHtml(confName),
          },
          {
            label: "Thematic Track",
            value: escapeHtml(String(data.trackName || "General Conference Track")),
          },
          {
            label: "Current Status",
            value: `<span style="display:inline-block;padding:3px 8px;border-radius:6px;background:#fef3c7;color:#92400e;font-size:12px;font-weight:700">Pending Verification</span>`,
          },
        ],
        nextSteps: [
          "Click the verification button below to confirm corresponding author identity.",
          "Your abstract will automatically enter editorial screening after verification.",
          "You can link this submission to your ScholarVault Dashboard anytime using Google or your email.",
        ],
      };
    }

    case "submission_received": {
      return {
        subject: `${tagPrefix}Submission Received: ${paperSubject}`,
        heading: "Your Submission Has Been Received",
        message: `ScholarVault received your manuscript <strong>"${escapeHtml(paper)}"</strong> for <strong>${escapeHtml(confName)}</strong>. Your submission is registered and queued for editorial screening.`,
        actionLabel: "Track Submission in Dashboard →",
        actionUrl: absoluteAppUrl(data.actionUrl || "/dashboard/submissions"),
        metadata: [
          {
            label: "Submission Reference",
            value: `<code style="font-family:monospace;font-weight:700;color:#111827">${escapeHtml(refId)}</code>`,
          },
          {
            label: "Paper Title",
            value: `<strong>${escapeHtml(paper)}</strong>`,
          },
          ...(data.authorInstitution
            ? [
                {
                  label: "Institution",
                  value: escapeHtml(String(data.authorInstitution)),
                },
              ]
            : []),
          {
            label: "Conference",
            value: escapeHtml(confName),
          },
          {
            label: "Status",
            value: `<span style="display:inline-block;padding:3px 8px;border-radius:6px;background:#e0f2fe;color:#0369a1;font-size:12px;font-weight:700">Submitted</span>`,
          },
        ],
        nextSteps: [
          "Track editorial screening and reviewer assignments directly from your ScholarVault dashboard.",
          "You will receive email notifications as editorial milestones are completed.",
        ],
      };
    }

    case "guest_access_token": {
      return {
        subject: `${tagPrefix}Access Link for Submission ${refId}`,
        heading: "Submission Tracker Access",
        message: `You requested a secure tracker link for your submission <strong>"${escapeHtml(paper)}"</strong> for <strong>${escapeHtml(confName)}</strong>. Use the button below to access your live author status.`,
        actionLabel: "Open Submission Tracker →",
        actionUrl,
        metadata: [
          {
            label: "Submission Reference",
            value: `<code style="font-family:monospace;font-weight:700;color:#111827">${escapeHtml(refId)}</code>`,
          },
          {
            label: "Paper Title",
            value: `<strong>${escapeHtml(paper)}</strong>`,
          },
          ...(data.authorInstitution
            ? [
                {
                  label: "Institution",
                  value: escapeHtml(String(data.authorInstitution)),
                },
              ]
            : []),
          {
            label: "Conference",
            value: escapeHtml(confName),
          },
        ],
        nextSteps: [
          "This secure access link will open your authoritative submission tracker.",
          "For permanent anytime access, you can link this submission to your ScholarVault account with Google.",
        ],
      };
    }

    case "submission_screening": {
      const screeningPassed = status.toLowerCase().includes("pass");
      const screeningRev = status.toLowerCase().includes("revision");
      return {
        subject: `${tagPrefix}Editorial Screening ${screeningPassed ? "Passed" : screeningRev ? "Revision Required" : "Update"}: ${paperSubject}`,
        heading: screeningPassed
          ? "Editorial Screening Passed"
          : screeningRev
            ? "Screening Revision Required"
            : "Submission Screening Update",
        message: screeningPassed
          ? `We are pleased to inform you that your abstract <strong>"${escapeHtml(paper)}"</strong> has successfully passed initial editorial screening for <strong>${escapeHtml(confName)}</strong>.`
          : screeningRev
            ? `Editorial screening for <strong>"${escapeHtml(paper)}"</strong> requires revisions before advancing.${comments ? `<br><br><strong>Editor Comments:</strong> ${escapeHtml(comments)}` : ""}`
            : `The screening status for <strong>"${escapeHtml(paper)}"</strong> at <strong>${escapeHtml(confName)}</strong> is now <strong>${escapeHtml(status)}</strong>.${comments ? `<br><br><strong>Editor Comments:</strong> ${escapeHtml(comments)}` : ""}`,
        actionLabel: "View Submission Tracker →",
        actionUrl,
        metadata: [
          {
            label: "Submission Reference",
            value: `<code style="font-family:monospace;font-weight:700;color:#111827">${escapeHtml(refId)}</code>`,
          },
          {
            label: "Paper Title",
            value: `<strong>${escapeHtml(paper)}</strong>`,
          },
          {
            label: "Screening Decision",
            value: `<span style="display:inline-block;padding:3px 8px;border-radius:6px;background:${screeningPassed ? "#dcfce7;color:#166534" : screeningRev ? "#fef3c7;color:#92400e" : "#f3f4f6;color:#374151"};font-size:12px;font-weight:700">${escapeHtml(status.toUpperCase())}</span>`,
          },
          {
            label: "Conference",
            value: escapeHtml(confName),
          },
        ],
        nextSteps: screeningPassed
          ? [
              "Your manuscript has advanced to formal peer review with the Technical Program Committee.",
              "Reviewers will evaluate originality, technical rigor, and conference relevance.",
              "You will receive an automated notification as soon as reviewer scores and decisions are finalized.",
            ]
          : screeningRev
            ? [
                "Review the editorial comments above and in your submission tracker.",
                "Upload your revised abstract before the screening deadline to proceed with peer review.",
              ]
            : [
                "Open your submission dashboard to view complete details and updates from the editorial desk.",
              ],
      };
    }

    case "revision_requested":
    case "submission_major_revision":
    case "submission_minor_revision": {
      const isMajor =
        row.template_key === "submission_major_revision" ||
        data.status === "major_revision";
      const isMinor =
        row.template_key === "submission_minor_revision" ||
        data.status === "minor_revision";
      const revTitle = isMajor
        ? "Major Revision Requested"
        : isMinor
          ? "Minor Revision Requested"
          : "Revision Requested";
      const badgeText = isMajor
        ? "MAJOR REVISION"
        : isMinor
          ? "MINOR REVISION"
          : "REVISION REQUIRED";
      const formattedComments = comments
        ? escapeHtml(comments).replace(/\r?\n/g, "<br>")
        : "";

      return {
        subject: `${tagPrefix}${revTitle}: ${paperSubject}`,
        heading: `${revTitle} by Editorial Committee`,
        message: `The editorial committee has reviewed <strong>"${escapeHtml(paper)}"</strong> for <strong>${escapeHtml(confName)}</strong> and requested revisions before a final decision can be reached.${formattedComments ? `<div style="margin-top:16px;padding:14px 16px;background:#fffbeb;border:1px solid #fde68a;border-left:4px solid #d97706;border-radius:8px"><div style="font-size:12px;font-weight:700;color:#92400e;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:6px">Editor & Reviewer Comments</div><div style="font-size:13px;line-height:1.6;color:#78350f">${formattedComments}</div></div>` : ""}`,
        actionLabel: "View Comments & Submit Revision →",
        actionUrl,
        metadata: [
          {
            label: "Submission Reference",
            value: `<code style="font-family:monospace;font-weight:700;color:#111827">${escapeHtml(refId)}</code>`,
          },
          {
            label: "Paper Title",
            value: `<strong>${escapeHtml(paper)}</strong>`,
          },
          {
            label: "Editorial Decision",
            value: `<span style="display:inline-block;padding:3px 8px;border-radius:6px;background:#fef3c7;color:#92400e;font-size:12px;font-weight:700">${badgeText}</span>`,
          },
          {
            label: "Conference",
            value: escapeHtml(confName),
          },
        ],
        nextSteps: [
          "Carefully address each reviewer comment and critique in your revised manuscript.",
          "Prepare an itemized point-by-point author rebuttal outlining each modification made.",
          "Upload the revised PDF manuscript and rebuttal through your submission tracker before the specified deadline.",
        ],
      };
    }

    case "revision_received": {
      const version = Number(data.version);
      return {
        subject: `${tagPrefix}Revised Submission Received: ${refId || paperSubject}`,
        heading: "Revised Submission Received",
        message: `Thank you for uploading the revised manuscript for <strong>${escapeHtml(paper)}</strong> at <strong>${escapeHtml(confName)}</strong>. Your revision is recorded against your existing submission reference.`,
        actionLabel: "View Submission Tracker",
        actionUrl,
        metadata: [
          { label: "Submission Reference", value: escapeHtml(refId) },
          { label: "Version", value: Number.isInteger(version) && version > 1 ? escapeHtml(version) : "Revised manuscript" },
          { label: "Status", value: "Submitted for review" },
        ],
        nextSteps: ["The organizers will review your revised manuscript. No new submission is required."],
      };
    }

    case "submission_accepted": {
      return {
        subject: `${tagPrefix}Congratulations! Abstract Accepted: ${paperSubject}`,
        heading: "Official Acceptance Notification",
        message: `On behalf of the Technical Program Committee and Conference Chairs, we are pleased to inform you that your abstract <strong>"${escapeHtml(paper)}"</strong> has been <strong>ACCEPTED</strong> for presentation at <strong>${escapeHtml(confName)}</strong>!${letterAttached ? " Your official acceptance letter is attached as a PDF." : " Open your author record to access your official acceptance letter."}`,
        actionLabel: "View Decision & Register as Presenter →",
        actionUrl,
        metadata: [
          {
            label: "Submission Reference",
            value: `<code style="font-family:monospace;font-weight:700;color:#111827">${escapeHtml(refId)}</code>`,
          },
          {
            label: "Paper Title",
            value: `<strong>${escapeHtml(paper)}</strong>`,
          },
          {
            label: "Editorial Decision",
            value: `<span style="display:inline-block;padding:3px 8px;border-radius:6px;background:#dcfce7;color:#166534;font-size:12px;font-weight:700">ACCEPTED</span>`,
          },
          {
            label: "Presentation Mode",
            value: "Oral / Technical Session Presentation",
          },
          {
            label: "Conference",
            value: escapeHtml(confName),
          },
        ],
        nextSteps: [
          "<strong>Presenter Registration:</strong> At least one author must register for the conference to confirm the presentation slot and inclusion in official proceedings.",
          "<strong>Reviewer Feedback:</strong> Access your author dashboard to review reviewer scores and constructive feedback.",
          "<strong>Camera-Ready Preparation:</strong> Prepare your presentation slides and final abstract according to conference author guidelines.",
        ],
      };
    }

    case "travel_grant_approved": {
      const isFull = Number(data.concessionPercent || 0) === 100 || data.waiverDecision === "full_waiver";
      const waiverTitle = isFull ? "100% Full Registration Fee Waiver" : "50% Registration Fee Concession";
      const code = String(data.concessionCode || "").trim();
      return {
        subject: `${tagPrefix}Student Travel Grant Approved: ${waiverTitle} (${refId || paperSubject})`,
        heading: "Student Travel Grant / Fee Waiver Approved",
        message: isFull
          ? `We are pleased to inform you that your application for a Student Travel Grant / Registration Fee Waiver for <strong>"${escapeHtml(paper)}"</strong> at <strong>${escapeHtml(confName)}</strong> has been <strong>APPROVED</strong>! Your registration fee has been completely waived (100% discount). Please use your concession code below to complete your waived presenter registration.`
          : `We are pleased to inform you that your application for a Student Travel Grant / Registration Fee Concession for <strong>"${escapeHtml(paper)}"</strong> at <strong>${escapeHtml(confName)}</strong> has been <strong>APPROVED</strong>! A 50% discount has been applied to your presenter registration fee. Please use your concession code below when completing your registration.`,
        actionLabel: "Complete Presenter Registration →",
        actionUrl,
        metadata: [
          {
            label: "Grant Award",
            value: `<span style="display:inline-block;padding:3px 8px;border-radius:6px;background:#dcfce7;color:#166534;font-size:12px;font-weight:700">${escapeHtml(waiverTitle)}</span>`,
          },
          ...(code
            ? [
                {
                  label: "Concession Code",
                  value: `<code style="font-family:monospace;font-weight:700;color:#047857;background:#ecfdf5;padding:2px 6px;border-radius:4px;border:1px solid #a7f3d0">${escapeHtml(code)}</code>`,
                },
              ]
            : []),
          {
            label: "Submission Reference",
            value: `<code style="font-family:monospace;font-weight:700;color:#111827">${escapeHtml(refId)}</code>`,
          },
          {
            label: "Paper Title",
            value: `<strong>${escapeHtml(paper)}</strong>`,
          },
          ...(data.authorInstitution
            ? [
                {
                  label: "Institution",
                  value: escapeHtml(String(data.authorInstitution)),
                },
              ]
            : []),
          {
            label: "Conference",
            value: escapeHtml(confName),
          },
        ],
        nextSteps: [
          isFull
            ? "Click the button below to confirm your waived registration (₹0 fee)."
            : "Click the button below to complete your registration with 50% discount applied.",
          "Prepare your presentation slides and abstract materials according to conference author guidelines.",
          "Check your author dashboard for continuous status tracking and schedule announcements.",
        ],
      };
    }

    case "submission_rejected": {
      const formattedComments = comments
        ? escapeHtml(comments).replace(/\r?\n/g, "<br>")
        : "";

      return {
        subject: `${tagPrefix}Editorial Decision: ${paperSubject}`,
        heading: "Editorial Decision Notification",
        message: `Thank you for submitting <strong>"${escapeHtml(paper)}"</strong> to <strong>${escapeHtml(confName)}</strong>. After thorough evaluation by the Technical Program Committee, we regret to inform you that we are unable to accept your submission for presentation in this edition of the conference.${formattedComments ? `<div style="margin-top:16px;padding:14px 16px;background:#f9fafb;border:1px solid #e5e7eb;border-left:4px solid #6b7280;border-radius:8px"><div style="font-size:12px;font-weight:700;color:#374151;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:6px">Committee Evaluation Feedback</div><div style="font-size:13px;line-height:1.6;color:#4b5563">${formattedComments}</div></div>` : ""}`,
        actionLabel: "View Reviewer Feedback →",
        actionUrl,
        metadata: [
          {
            label: "Submission Reference",
            value: `<code style="font-family:monospace;font-weight:700;color:#111827">${escapeHtml(refId)}</code>`,
          },
          {
            label: "Paper Title",
            value: `<strong>${escapeHtml(paper)}</strong>`,
          },
          {
            label: "Editorial Decision",
            value: `<span style="display:inline-block;padding:3px 8px;border-radius:6px;background:#fee2e2;color:#991b1b;font-size:12px;font-weight:700">NOT ACCEPTED</span>`,
          },
          {
            label: "Conference",
            value: escapeHtml(confName),
          },
        ],
        nextSteps: [
          "Access your submission dashboard to review comprehensive reviewer evaluation criteria and notes.",
          "You retain full intellectual property rights to your work and may revise it for future academic venues.",
          "We sincerely appreciate your scholarly contribution and encourage you to submit future research to our events.",
        ],
      };
    }

    case "reviewer_invitation": {
      return {
        subject: `${tagPrefix}Invitation to Peer Review: "${paperSubject}"`,
        heading: "Invitation to Review Submission",
        message: `The Technical Program Committee of <strong>${escapeHtml(confName)}</strong> cordially invites you to serve as a peer reviewer for the manuscript listed below. Your subject-matter expertise is vital in evaluating this research.`,
        actionLabel: "Respond to Review Invitation →",
        actionUrl: absoluteAppUrl(
          data.invitationUrl || data.actionUrl || "/reviewer",
        ),
        metadata: [
          {
            label: "Manuscript Title",
            value: `<strong>${escapeHtml(paper)}</strong>`,
          },
          {
            label: "Submission Reference",
            value: `<code style="font-family:monospace;color:#111827">${escapeHtml(refId || "Confidential")}</code>`,
          },
          {
            label: "Thematic Track",
            value: escapeHtml(
              String(data.trackName || "Technical Program Track"),
            ),
          },
          {
            label: "Review Protocol",
            value: "Double-Blind Peer Review",
          },
          {
            label: "Review Due Date",
            value: data.dueAt
              ? new Date(String(data.dueAt)).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })
              : "Within 7 days of acceptance",
          },
        ],
        nextSteps: [
          "Please accept or decline this invitation from the secure reviewer portal.",
          "If you have a potential conflict of interest, you can declare it with one click.",
          "Upon acceptance, you can download the anonymized manuscript PDF and submit your evaluation.",
        ],
      };
    }

    case "review_assigned": {
      return {
        subject: `${tagPrefix}New Manuscript Assigned for Review: "${paperSubject}"`,
        heading: "New Peer Review Assignment",
        message: `A new manuscript has been assigned to your review queue for <strong>${escapeHtml(confName)}</strong>. As an active reviewer for this conference, this paper is immediately accessible in your reviewer workspace.`,
        actionLabel: "Open Review Workspace →",
        actionUrl: absoluteAppUrl(
          data.actionUrl || data.invitationUrl || "/reviewer",
        ),
        metadata: [
          {
            label: "Manuscript Title",
            value: `<strong>${escapeHtml(paper)}</strong>`,
          },
          {
            label: "Submission Reference",
            value: `<code style="font-family:monospace;color:#111827">${escapeHtml(refId || "Confidential")}</code>`,
          },
          {
            label: "Thematic Track",
            value: escapeHtml(
              String(data.trackName || "Technical Program Track"),
            ),
          },
          {
            label: "Review Protocol",
            value: "Double-Blind Peer Review",
          },
          {
            label: "Review Due Date",
            value: data.dueAt
              ? new Date(String(data.dueAt)).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })
              : "Within 7 days",
          },
        ],
        nextSteps: [
          "Access your reviewer workspace to inspect the submission details.",
          "Download the anonymized manuscript PDF.",
          "Submit your evaluation and confidential scores directly from your dashboard.",
        ],
      };
    }

    case "review_submitted": {
      return {
        subject: `${tagPrefix}Review Submitted: ${paperSubject}`,
        heading: "Peer Review Completed",
        message: `A confidential peer review has been submitted for <strong>"${escapeHtml(paper)}"</strong> at <strong>${escapeHtml(confName)}</strong>. The evaluation is ready for chair review and synthesis.`,
        actionLabel: "Open Organizer Workspace →",
        actionUrl: absoluteAppUrl(
          data.actionUrl || "/organizer/submissions",
        ),
        metadata: [
          {
            label: "Submission Reference",
            value: `<code style="font-family:monospace;font-weight:700;color:#111827">${escapeHtml(refId)}</code>`,
          },
          {
            label: "Paper Title",
            value: `<strong>${escapeHtml(paper)}</strong>`,
          },
          ...(data.authorInstitution
            ? [
                {
                  label: "Institution",
                  value: escapeHtml(String(data.authorInstitution)),
                },
              ]
            : []),
          {
            label: "Conference",
            value: escapeHtml(confName),
          },
        ],
        nextSteps: [
          "Review the reviewer scores and confidential feedback in the organizer portal.",
          "Record your editorial screening or final acceptance decision.",
        ],
      };
    }

    case "registration_confirmed": {
      return {
        subject: `${tagPrefix}Registration Confirmed: ${registration}`,
        heading: "Conference Registration Confirmed",
        message: `Your registration for <strong>${escapeHtml(confName)}</strong> has been confirmed. We look forward to welcoming you to the conference sessions!`,
        actionLabel: "View Registration Details →",
        actionUrl: absoluteAppUrl(
          data.actionUrl || "/dashboard/registrations",
        ),
        metadata: [
          {
            label: "Registration Reference",
            value: `<code style="font-family:monospace;font-weight:700;color:#111827">${escapeHtml(registration)}</code>`,
          },
          {
            label: "Conference",
            value: escapeHtml(confName),
          },
          {
            label: "Delegate",
            value: `<strong>${recipientName}</strong>`,
          },
          {
            label: "Status",
            value: `<span style="display:inline-block;padding:3px 8px;border-radius:6px;background:#dcfce7;color:#166534;font-size:12px;font-weight:700">CONFIRMED</span>`,
          },
        ],
        nextSteps: [
          "Your official delegate badge and session access credentials will be available in your dashboard.",
          "Review the technical program schedule and presenter guidelines prior to the conference date.",
        ],
      };
    }

    case "payment_required": {
      const utr = String(data.utrNumber || "").trim();
      if (utr) {
        return {
          subject: `${tagPrefix}Bank Transfer Logged — Verification Pending: ${registration}`,
          heading: "Bank Transfer Awaiting Verification",
          message: `We have logged your bank transfer reference for <strong>${escapeHtml(confName)}</strong>. Your seat is held while our finance desk matches the payment.`,
          actionLabel: "View Registration Status →",
          actionUrl,
          metadata: [
            {
              label: "Registration Reference",
              value: `<code style="font-family:monospace;font-weight:700;color:#111827">${escapeHtml(registration)}</code>`,
            },
            {
              label: "Amount Due",
              value: `<strong>${escapeHtml(amount || "Required payment")}</strong>`,
            },
            {
              label: "Your UTR / Reference",
              value: `<code style="font-family:monospace;font-weight:700;color:#111827">${escapeHtml(utr)}</code>`,
            },
            {
              label: "Account Number",
              value: `<code style="font-family:monospace;font-weight:700;color:#111827">24330200003542</code>`,
            },
            {
              label: "IFSC Code",
              value: `<code style="font-family:monospace;font-weight:700;color:#111827">FDRL0002433</code>`,
            },
            {
              label: "Bank / Branch",
              value: "Federal Bank · Chennai / Tiruvottiyur",
            },
            {
              label: "Conference",
              value: escapeHtml(confName),
            },
          ],
          nextSteps: [
            "If you have not sent the transfer yet, use the account details above and keep the UTR.",
            "Verification usually completes within one business day; your receipt is issued once the payment is matched.",
          ],
        };
      }
      const hostedGuest = data.guestHostedCheckout === true;
      const adaptiveMYR = hostedGuest && data.billingCurrency === "MYR";
      return {
        subject: `${tagPrefix}Complete Payment for Registration: ${registration}`,
        heading: "Registration Awaiting Payment",
        message: `Your registration for <strong>${escapeHtml(confName)}</strong> has been reserved. ${adaptiveMYR ? `The base fee is ${escapeHtml(amount || "in USD")}; your checkout shows the final MYR amount. Complete payment securely to confirm your seat and participation.` : `Please complete the ${escapeHtml(amount || "required")} payment securely to confirm your seat and participation.`}`,
        actionLabel: "Complete Payment Securely →",
        actionUrl,
        metadata: [
          {
            label: "Registration Reference",
            value: `<code style="font-family:monospace;font-weight:700;color:#111827">${escapeHtml(registration)}</code>`,
          },
          {
            label: adaptiveMYR ? "Base Fee" : "Amount Due",
            value: `<strong>${escapeHtml(amount || "Required payment")}</strong>`,
          },
          {
            label: "Conference",
            value: escapeHtml(confName),
          },
        ],
        nextSteps: [
          hostedGuest ? "Use the button above to resume your existing hosted payment session. It may expire according to the payment provider's rules." : "Click the payment button above to checkout securely via our payment gateway.",
          ...(hostedGuest ? ["If the link has expired or you already paid, do not submit a second registration or payment. Contact our support team with your registration reference."] : []),
          "Once payment is processed, your official confirmation receipt will be generated automatically.",
        ],
      };
    }

    case "payment_confirmed": {
      return {
        subject: `${tagPrefix}Payment Confirmed: Registration ${registration}`,
        heading: "Payment Received Successfully",
        message: `Payment for registration <strong>${escapeHtml(registration)}</strong> at <strong>${escapeHtml(confName)}</strong> has been successfully received and verified.`,
        actionLabel: "View & Download Receipt →",
        actionUrl: absoluteAppUrl(
          data.actionUrl || "/dashboard/registrations",
        ),
        metadata: [
          {
            label: "Registration Reference",
            value: `<code style="font-family:monospace;font-weight:700;color:#111827">${escapeHtml(registration)}</code>`,
          },
          {
            label: "Amount Paid",
            value: `<strong>${escapeHtml(amount || "Confirmed")}</strong>`,
          },
          {
            label: "Conference",
            value: escapeHtml(confName),
          },
        ],
        nextSteps: [
          "Your payment receipt and tax invoice can be downloaded directly from your registration workspace.",
        ],
      };
    }

    case "payment_failed": {
      return {
        subject: `${tagPrefix}Action Required: Payment Incomplete for ${registration}`,
        heading: "Payment Was Not Completed",
        message: `The payment attempt for registration <strong>${escapeHtml(registration)}</strong> at <strong>${escapeHtml(confName)}</strong> was not completed. No duplicate charges have occurred.`,
        actionLabel: "Retry Payment →",
        actionUrl: absoluteAppUrl(
          data.actionUrl || "/dashboard/registrations",
        ),
        metadata: [
          {
            label: "Registration Reference",
            value: `<code style="font-family:monospace;font-weight:700;color:#111827">${escapeHtml(registration)}</code>`,
          },
          {
            label: "Conference",
            value: escapeHtml(confName),
          },
        ],
        nextSteps: [
          "UPI & QR payments have the highest instant clearance rate across Indian banking networks.",
          "If funds were debited by your bank, the Reserve Bank of India mandates an automatic reversal within 2 to 4 working days.",
          "You can safely retry payment from the registration page or choose Direct Bank Wire (NEFT/RTGS/IMPS).",
          "For immediate verification assistance, contact the conference finance desk at notifications@scholarvault.in or via WhatsApp.",
        ],
      };
    }

    case "credential_issued": {
      return {
        subject: `${tagPrefix}Verified Credential Issued: ${String(data.credentialNumber || "Certificate")}`,
        heading: "Your Verified Credential is Ready",
        message: `Your official <strong>${escapeHtml(data.credentialType || "conference")}</strong> credential for <strong>${escapeHtml(confName)}</strong> has been issued and registered on ScholarVault.`,
        actionLabel: "View & Download Credential →",
        // The recipient downloads from their own dashboard, where the file is
        // already authorised. The public registry page is a second link, not
        // the primary action: it cannot hand out a PDF to a signed-out visitor.
        actionUrl: absoluteAppUrl(
          data.dashboardUrl || "/dashboard/certificates",
        ),
        metadata: [
          {
            label: "Credential Number",
            value: `<code style="font-family:monospace;font-weight:700;color:#111827">${escapeHtml(data.credentialNumber)}</code>`,
          },
          {
            label: "Credential Type",
            value: escapeHtml(
              String(data.credentialType || "Conference Credential"),
            ),
          },
          {
            label: "Recipient",
            value: `<strong>${recipientName}</strong>`,
          },
          {
            label: "Conference",
            value: escapeHtml(confName),
          },
          {
            label: "Verification Status",
            value: `<span style="display:inline-block;padding:3px 8px;border-radius:6px;background:#dcfce7;color:#166534;font-size:12px;font-weight:700">VERIFIED ON REGISTRY</span>`,
          },
          {
            label: "Public Verification",
            value: `<a href="${escapeHtml(absoluteAppUrl(data.verificationUrl || `/credentials/${String(data.credentialNumber || "")}`))}" style="color:#a5792d;font-weight:700">Open the public registry page</a>`,
          },
        ],
        nextSteps: [
          "You can view, share, or download your cryptographically verified credential PDF anytime.",
          "Add this credential directly to your CV, LinkedIn profile, or academic portfolio.",
        ],
      };
    }

    case "credential_reissued": {
      return {
        subject: `${tagPrefix}Corrected Credential Issued: ${String(data.credentialNumber || "Certificate")}`,
        heading: "Corrected Credential Issued",
        message: `A replacement credential has been issued for <strong>${escapeHtml(confName)}</strong>. The previous credential remains in the audit history and points to this replacement.`,
        actionLabel: "View Corrected Credential →",
        actionUrl: absoluteAppUrl(
          data.dashboardUrl || "/dashboard/certificates",
        ),
        metadata: [
          {
            label: "New Credential Number",
            value: `<code style="font-family:monospace;font-weight:700;color:#111827">${escapeHtml(data.credentialNumber)}</code>`,
          },
          {
            label: "Conference",
            value: escapeHtml(confName),
          },
          {
            label: "Public Verification",
            value: `<a href="${escapeHtml(absoluteAppUrl(data.verificationUrl || `/credentials/${String(data.credentialNumber || "")}`))}" style="color:#a5792d;font-weight:700">Open the public registry page</a>`,
          },
        ],
        nextSteps: [
          "Please replace references to your previous credential with this updated registration number.",
        ],
      };
    }

    case "credential_revoked": {
      return {
        subject: `${tagPrefix}Credential Status Update: ${String(data.credentialNumber || "Certificate")}`,
        heading: "Credential Revocation Notice",
        message: `A credential issued for <strong>${escapeHtml(confName)}</strong> has been revoked. Reason: ${escapeHtml(data.reason || "Please contact the conference organizer for details.")}`,
        actionLabel: "View Credential Status →",
        actionUrl: absoluteAppUrl(
          data.verificationUrl || "/dashboard/certificates",
        ),
        metadata: [
          {
            label: "Credential Number",
            value: `<code style="font-family:monospace;font-weight:700;color:#111827">${escapeHtml(data.credentialNumber)}</code>`,
          },
          {
            label: "Conference",
            value: escapeHtml(confName),
          },
        ],
        nextSteps: [
          "If you believe this revocation was made in error, contact the conference organizer or support@scholarvault.in.",
        ],
      };
    }

    case "recipient_claim_created": {
      return {
        subject: `${tagPrefix}Claim Your Conference Record on ScholarVault`,
        heading: "Your Conference Record is Ready to Claim",
        message: `An organizer added your role for <strong>${escapeHtml(confName)}</strong>. Sign in with this exact email to securely link and manage your academic conference record.`,
        actionLabel: "Claim Conference Record →",
        actionUrl: absoluteAppUrl(data.claimUrl || "/dashboard"),
        metadata: [
          {
            label: "Conference",
            value: escapeHtml(confName),
          },
          {
            label: "Invited Email",
            value: escapeHtml(row.recipient_email || ""),
          },
        ],
        nextSteps: [
          "Sign in to your existing ScholarVault account or create a new one using this email.",
          "Your conference role, badges, and permissions will be connected automatically upon sign-in.",
        ],
      };
    }

    case "role_application_received": {
      const role = String(data.applicationRole || "Role").trim();
      return {
        subject: `${tagPrefix}Application Received: ${role} Nomination`,
        heading: `${role} Nomination Received`,
        message: `Thank you for submitting your nomination as a <strong>${escapeHtml(role)}</strong> for <strong>${escapeHtml(confName)}</strong>. Your scholarly application and profile have been registered with the conference operations desk and queued for evaluation by the General Conference Chair and Organizing Committee.`,
        actionLabel: "View Conference Portal →",
        actionUrl: portal,
        metadata: [
          {
            label: "Nominated Role",
            value: `<strong>${escapeHtml(role)}</strong>`,
          },
          {
            label: "Applicant",
            value: `<strong>${recipientName}</strong>`,
          },
          {
            label: "Conference",
            value: escapeHtml(confName),
          },
          {
            label: "Evaluation Status",
            value: `<span style="display:inline-block;padding:3px 8px;border-radius:6px;background:#dbeafe;color:#1e40af;font-size:12px;font-weight:700">UNDER COMMITTEE REVIEW</span>`,
          },
        ],
        nextSteps: [
          "The Scientific & Organizing Committee reviews role nominations on a rolling basis.",
          "You will receive an official notification via email once the evaluation decision is recorded.",
          "Accepted candidates will receive session guidelines, speaking slot confirmations, and onboarding instructions.",
        ],
      };
    }

    case "role_application_approved": {
      const role = String(data.applicationRole || "Role").trim();
      return {
        subject: `${tagPrefix}${role} Application Approved`,
        heading: `${role} Nomination Approved`,
        message: `Congratulations! We are pleased to inform you that your application for <strong>${escapeHtml(role)}</strong> for <strong>${escapeHtml(confName)}</strong> has been officially approved by the General Conference Chair and Technical Program Committee.`,
        actionLabel: "View Conference Workspace →",
        actionUrl: portal,
        metadata: [
          {
            label: "Approved Role",
            value: `<strong style="color:#15803d">${escapeHtml(role)}</strong>`,
          },
          {
            label: "Honoree / Appointee",
            value: `<strong>${recipientName}</strong>`,
          },
          {
            label: "Conference",
            value: escapeHtml(confName),
          },
          {
            label: "Status",
            value: `<span style="display:inline-block;padding:3px 8px;border-radius:6px;background:#dcfce7;color:#166534;font-size:12px;font-weight:700">APPROVED & CONFIRMED</span>`,
          },
        ],
        nextSteps: [
          "Our conference secretariat will contact you with session timing, presentation schedules, and committee credentials.",
          "You can log into ScholarVault anytime using this email to view your conference role and materials.",
        ],
      };
    }

    case "role_application_declined": {
      const role = String(data.applicationRole || "Role").trim();
      return {
        subject: `${tagPrefix}Update on your ${role} Application`,
        heading: `${role} Application Update`,
        message: `Thank you for your interest and application for <strong>${escapeHtml(confName)}</strong>. Following committee evaluation and given the limited number of scheduled sessions, we are unable to approve this application at this time.`,
        actionLabel: "View Conference →",
        actionUrl: portal,
        metadata: [
          {
            label: "Applied Role",
            value: escapeHtml(role),
          },
          {
            label: "Conference",
            value: escapeHtml(confName),
          },
          {
            label: "Decision",
            value: `<span style="display:inline-block;padding:3px 8px;border-radius:6px;background:#f3f4f6;color:#4b5563;font-size:12px;font-weight:700">CONCLUDED</span>`,
          },
        ],
        nextSteps: [
          "We appreciate your willingness to contribute and look forward to your participation as an attendee or author.",
        ],
      };
    }

    case "role_application_more_info": {
      const role = String(data.applicationRole || "Role").trim();
      const note = String(data.organizerNote || "").trim();
      return {
        subject: `${tagPrefix}Additional Details Needed: ${role} Application`,
        heading: `We Need a Little More From You`,
        message: `Thank you for applying as a <strong>${escapeHtml(role)}</strong> for <strong>${escapeHtml(confName)}</strong>. The organizing committee has reviewed your submission and would like a few more details before recording a decision.${
          note
            ? `<br /><br /><strong>What we need:</strong><br />${escapeHtml(note).replace(/\n/g, "<br />")}`
            : ""
        }`,
        actionLabel: "Reply to the Conference Desk →",
        actionUrl: portal,
        metadata: [
          {
            label: "Applied Role",
            value: `<strong>${escapeHtml(role)}</strong>`,
          },
          {
            label: "Applicant",
            value: `<strong>${recipientName}</strong>`,
          },
          {
            label: "Conference",
            value: escapeHtml(confName),
          },
          {
            label: "Status",
            value: `<span style="display:inline-block;padding:3px 8px;border-radius:6px;background:#fef3c7;color:#92400e;font-size:12px;font-weight:700">AWAITING YOUR REPLY</span>`,
          },
        ],
        nextSteps: [
          "Reply to this email with the requested details.",
          "Your application stays open and in the committee queue until a decision is recorded.",
        ],
      };
    }

    case "inbound_lead_received": {
      const leadSource = String(data.leadSource || "enquiry").replace(/_/g, " ");
      if(leadSource==="brochure download" && data.conferenceSlug==="svacs-2027") return {
        subject:tagPrefix+"Your conference brochure (PDF)",heading:"Your conference brochure",
        message:"Download the brochure for <strong>"+escapeHtml(confName)+"</strong>. For changes to deadlines and fees, check the conference website.",
        actionLabel:"Download brochure (PDF)",actionUrl:"https://appliedaisummit2027.scholarvault.in/assets/SVACS-2027-Conference-Brochure.pdf",
        metadata:[],nextSteps:[]
      };
      if(leadSource==="newsletter") return {
        subject:tagPrefix+"Conference updates",heading:"Your request for updates is confirmed",
        message:"We received your request for news about <strong>"+escapeHtml(confName)+"</strong>. You can find current announcements and deadlines on the conference page.",
        actionLabel:"View conference",actionUrl:portal,metadata:[],nextSteps:[]
      };
      const sourceTitle = leadSource.charAt(0).toUpperCase() + leadSource.slice(1);
      return {
        subject: `${tagPrefix}${sourceTitle} Received`,
        heading: "Thank You for Contacting ScholarVault Conferences",
        message: `Your ${escapeHtml(leadSource)} regarding <strong>${escapeHtml(confName)}</strong> has been received. Our conference team will follow up using this email address where a response is needed.`,
        actionLabel: "View Conference →",
        actionUrl: portal,
        metadata: [
          {
            label: "Conference",
            value: escapeHtml(confName),
          },
          {
            label: "Category",
            value: `<span style="display:inline-block;padding:3px 8px;border-radius:6px;background:#f3f4f6;color:#374151;font-size:12px;font-weight:700">${escapeHtml(sourceTitle)}</span>`,
          },
          {
            label: "Status",
            value: `<span style="display:inline-block;padding:3px 8px;border-radius:6px;background:#dcfce7;color:#166534;font-size:12px;font-weight:700">RECEIVED</span>`,
          },
        ],
        nextSteps: [
          "Our conference desk will reply within 1-2 business days.",
        ],
      };
    }

    case "welcome": {
      return {
        subject: "Welcome to ScholarVault",
        heading: "Welcome to Your Academic Workspace",
        message:
          "Your ScholarVault account is ready. Complete your academic profile to receive relevant conference, submission, and credential updates.",
        actionLabel: "Complete Academic Profile →",
        actionUrl: absoluteAppUrl("/dashboard/profile"),
        metadata: [],
        nextSteps: [
          "Set up your academic affiliation, research interests, and bio.",
          "Discover upcoming conferences, track active submissions, and manage credentials.",
        ],
      };
    }

    default: {
      return {
        subject: `${tagPrefix}ScholarVault Update: ${confName}`,
        heading: "You Have a New ScholarVault Update",
        message: `There is a new update regarding <strong>${escapeHtml(confName)}</strong>. Open your secure dashboard for authoritative status and details.`,
        actionLabel: "Open ScholarVault →",
        actionUrl: portal,
        metadata: [],
        nextSteps: [],
      };
    }
  }
}

export function renderConferenceEmail(row: ConferenceEmailRow,settings?:unknown, letterAttached = false) {
  const design=designOf(settings);
  const data = row.template_data || {};
  const confName = String(data.conferenceName || "ScholarVault Conference").trim();
  let confTag = String(data.conferenceTag || data.shortName || "").trim();
  if (!confTag && confName && confName !== "ScholarVault Conference") {
    if (confName.length <= 24) {
      confTag = confName;
    } else {
      const yearMatch = confName.match(/\b(20\d\d)\b/);
      const year = yearMatch ? ` ${yearMatch[1]}` : "";
      // Drop the year token before building the acronym, otherwise "2027" contributes a "2".
      const words = confName
        .replace(/&/g, "")
        .replace(/\b20\d\d\b/g, " ")
        .split(/\s+/)
        .filter(Boolean);
      const acronym = words.map((w) => w[0]).join("").toUpperCase();
      if (acronym.length >= 3 && acronym.length <= 7) {
        confTag = `${acronym}${year}`;
      } else {
        confTag = confName.slice(0, 24).trim();
      }
    }
  }
  confTag = confTag.replace(/^\[+|\]+$/g, "").trim();
  const recipientName = escapeHtml(
    data.recipientName ||
      (row.recipient_email ? row.recipient_email.split("@")[0] : "") ||
      "Researcher",
  );
  const copy = buildTemplateCopy(row, data, letterAttached);
  const safeUrl = escapeHtml(copy.actionUrl);

  // Render Metadata Table
  let metadataHtml = "";
  if (copy.metadata.length > 0) {
    metadataHtml = `
      <div style="margin:22px 0;background:#fafafa;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">
        <table style="width:100%;border-collapse:collapse;font-size:13px;line-height:1.5">
          <tbody>
            ${copy.metadata
              .map(
                (m, i) => `
              <tr style="border-bottom:${i === copy.metadata.length - 1 ? "none" : "1px solid #f0f1f3"}">
                <td style="padding:10px 16px;color:#6b7280;font-weight:600;width:38%;vertical-align:top">${m.label}</td>
                <td style="padding:10px 16px;color:#111827;vertical-align:top">${m.value}</td>
              </tr>
            `,
              )
              .join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  // Render Next Steps Box
  let nextStepsHtml = "";
  if (copy.nextSteps.length > 0) {
    nextStepsHtml = `
      <div style="margin:20px 0;padding:16px;background:#faf8f4;border-left:4px solid ${design.accent};border-radius:0 8px 8px 0">
        <div style="font-size:12px;font-weight:700;color:#0f172a;margin-bottom:8px;text-transform:uppercase;letter-spacing:0.5px">Next Steps</div>
        <ol style="margin:0;padding-left:18px;font-size:13px;color:#334155;line-height:1.6">
          ${copy.nextSteps.map((s) => `<li style="margin-bottom:6px">${s}</li>`).join("")}
        </ol>
      </div>
    `;
  }

  // Conference Tag Badge
  const badgeHtml = confTag
    ? `<div style="font-size:11px;font-weight:700;background:#fef3c7;color:#92400e;padding:4px 10px;border-radius:999px;display:inline-block;text-transform:uppercase;letter-spacing:0.5px">${escapeHtml(confTag)}</div>`
    : "";

  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;background:#f7f5f1;padding:24px 10px;color:#111827">
      <div style="max-width:580px;margin:auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;box-shadow:0 4px 6px -1px rgba(0,0,0,0.05)">
        
        ${mailHeader(design)}
        <!-- Header -->
        <table style="width:100%;border-collapse:collapse;margin-bottom:20px;padding-bottom:16px;border-bottom:1px solid #f0f1f3">
          <tr>
            <td style="font-size:22px;font-weight:800;letter-spacing:-0.5px;color:#111827;vertical-align:middle">
              Scholar<span style="color:#c59a3f">Vault</span>
            </td>
            <td style="text-align:right;vertical-align:middle">
              ${badgeHtml}
            </td>
          </tr>
        </table>

        <!-- Greeting & Heading -->
        <p style="font-size:14px;color:#4b5563;margin:0 0 12px 0">Dear <strong>${recipientName}</strong>,</p>
        <h1 style="font-size:22px;font-weight:700;color:#111827;line-height:1.3;margin:0 0 16px 0">${escapeHtml(copy.heading)}</h1>
        
        <!-- Message -->
        <div style="color:#374151;font-size:14px;line-height:1.7;margin:0 0 16px 0">${copy.message}</div>

        <!-- Metadata Summary Box -->
        ${metadataHtml}

        <!-- Next Steps -->
        ${nextStepsHtml}

        <!-- CTA Button -->
        <div style="margin:28px 0 18px 0;text-align:center">
          <a href="${safeUrl}" style="display:inline-block;padding:13px 28px;border-radius:10px;background:#211e1a;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;box-shadow:0 2px 4px rgba(197,154,63,0.3)">
            ${escapeHtml(copy.actionLabel)}
          </a>
        </div>

        ${design.signature ? "<p style=\"overflow-wrap:anywhere\">"+escapeHtml(design.signature)+"</p>" : ""}
        <!-- Footer -->
        <div style="margin-top:32px;padding-top:20px;border-top:1px solid #f0f1f3;font-size:12px;color:#6b7280;line-height:1.6">
          <p style="margin:0 0 6px 0">ScholarVault Conferences · ${escapeHtml(confName)}</p>
          <p style="margin:0">Need assistance? Contact the conference editorial desk at <a href="mailto:support@scholarvault.in" style="color:#c59a3f;text-decoration:none">support@scholarvault.in</a>.</p>
        </div>

      </div>
    </div>
  `;

  // Clean plain-text fallback
  const textMeta =
    copy.metadata.length > 0
      ? "\n\n" +
        copy.metadata
          .map((m) => `${m.label}: ${m.value.replace(/<[^>]*>/g, "")}`)
          .join("\n")
      : "";
  const textSteps =
    copy.nextSteps.length > 0
      ? "\n\nNEXT STEPS:\n" +
        copy.nextSteps
          .map((s, i) => `${i + 1}. ${s.replace(/<[^>]*>/g, "")}`)
          .join("\n")
      : "";
  const cleanMsg = copy.message
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "");
  const text = `Dear ${recipientName.replace(/<[^>]*>/g, "")},\n\n${copy.heading}\n\n${cleanMsg}${textMeta}${textSteps}\n\nAction: ${copy.actionUrl}\n\n${design.signature}\nScholarVault Conferences: support@scholarvault.in`;
  const rawSubject = (copy.subject || "").replace(/[\r\n]+/g, " ").trim();
  const safeSubject =
    rawSubject.length > 200 ? rawSubject.slice(0, 197).trimEnd() + "..." : rawSubject;

  return { subject: safeSubject, html, text };
}

export const renderConferenceCredentialEmail = renderConferenceEmail;
