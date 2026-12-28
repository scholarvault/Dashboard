import changelogHistory from "./changelogHistory.json";

export type DocsLink = { label: string; href: string };

export type DocsMedia =
  | {
      kind: "image";
      src: string;
      alt: string;
      caption?: string;
      width: number;
      height: number;
      zoom?: boolean;
    }
  | {
      kind: "gif";
      src: string;
      poster?: string;
      alt: string;
      caption?: string;
      width: number;
      height: number;
    }
  | {
      kind: "video";
      src: string;
      poster: string;
      alt: string;
      caption?: string;
      width: number;
      height: number;
    };

export type GuideSection = {
  id: string;
  title: string;
  paragraphs: string[];
  media?: DocsMedia[];
  steps?: string[];
  links?: DocsLink[];
  note?: string;
};

export type Guide = {
  slug: string;
  title: string;
  description: string;
  audience: string;
  readTime: string;
  reviewedAt?: string;
  hero?: DocsMedia;
  sections: GuideSection[];
  related: DocsLink[];
};

export const guides: Guide[] = [
  { slug: "usage", reviewedAt: "2026-10-23", title: "Your included usage", description: "Understand usage bars, refresh times and your plan.", audience: "Researchers", readTime: "3 min read",
    sections: [
      { id: "included", title: "Free and Gold usage", paragraphs: ["Free includes core research tools with usage limits. Gold provides increased usage limits and premium research capabilities. These apply to both existing accounts and new signups."] },
      { id: "bars", title: "Read your usage bars", paragraphs: ["Open Gold in your dashboard to see Daily usage and Monthly usage. Each bar shows your percentage remaining and when usage refreshes. Individual tools are also subject to included usage limits.", "Document previews, assessments and evidence reports share SCVS usage. Daily usage sits within your monthly usage. Failed requests do not use your allowance; moving between pages of the same search does not count as another search."], media: [
        {
          kind: "image",
          src: "/docs/usage/usage-limits-desktop.webp",
          alt: "ScholarVault usage allowances and refresh cycles",
          caption: "Daily sits inside monthly. Failed requests do not count.",
          width: 2880,
          height: 1800,
          zoom: true,
        }
      ] },
      { id: "limits", title: "When usage is used", paragraphs: ["Wait until the displayed refresh time or review Gold for increased usage. Your profile, participation records and existing Research Vault files remain accessible. A payment never starts automatically."] }
    ], related: [{ label: "Gold Plan", href: "/docs/gold-plan" }, { label: "ScholarVault Credits", href: "/docs/scholarvault-credits" }] },
  { slug: "gold-plan", reviewedAt: "2026-10-23", title: "ScholarVault Gold", description: "Compare Free access and Gold benefits.", audience: "Researchers", readTime: "3 min read",
    sections: [
      { id: "free", title: "What Free includes", paragraphs: ["Free includes conference discovery, standard SCVS assessments and document previews within included usage limits, Research Vault, and academic-impact portfolio tools. PBAS portfolio preparation and its PDF export remain accessible without Gold."] },
      { id: "gold", title: "What Gold adds", paragraphs: ["Gold adds increased usage limits, requested deep SCVS assessments, downloadable SCVS evidence reports and increased Research Vault access. Included usage refreshes automatically; Gold is subject to usage limits."], media: [
        {
          kind: "image",
          src: "/docs/gold-plan/plan-comparison-desktop.webp",
          alt: "Free vs Gold plan tier comparison table",
          caption: "What Free includes, what Gold adds.",
          width: 2880,
          height: 1800,
          zoom: true,
        }
      ] },
      { id: "reports", title: "Understand report access", paragraphs: ["SCVS evidence-report downloads require Gold. PBAS portfolio exports are a different tool and do not require Gold. SCVS is an automated evidence assessment, not an endorsement or a guarantee of conference quality."] },
      { id: "membership", title: "Manage your membership", paragraphs: ["Review the checkout amount and billing interval before paying. Your membership updates after payment confirmation. View billing and subscription information in your dashboard. Contact ScholarVault for university or enterprise requirements."], links: [{ label: "View Gold", href: "/dashboard/gold" }, { label: "University or enterprise enquiries", href: "/contact" }] }
    ], related: [{ label: "Usage", href: "/docs/usage" }, { label: "Research Vault", href: "/docs/research-vault" }] },
  { slug: "scholarvault-credits", reviewedAt: "2026-10-23", title: "ScholarVault Credits", description: "Learn about optional additional usage and its testing status.", audience: "Researchers", readTime: "2 min read",
    sections: [
      { id: "status", title: "Credit purchasing is in testing", paragraphs: ["ScholarVault currently provides included usage through Free and Gold plans. Credit purchasing is in testing and is not currently offered for purchase."] },
      { id: "additional", title: "Optional additional usage", paragraphs: ["When released, ScholarVault Credits will offer an optional way to obtain additional usage. Purchased credits will be shown separately from included plan usage. You will review and confirm a purchase before paying; purchases will not happen automatically.", "Buying credits will not unlock Gold-only features. Gold membership and additional credits serve different purposes."] }
    ], related: [{ label: "Usage", href: "/docs/usage" }, { label: "Gold Plan", href: "/docs/gold-plan" }] },

  {
    slug: "ai-resume-maker", title: "AI Resume & Academic CV Maker", audience: "Career Dossier Studio", readTime: "5 min read",
    description: "Build, customize, and export audit-ready, ATS-compliant CVs with 5 gold-standard templates, dynamic multi-page pagination, and 1-click vector PDF export.",
    sections: [
      { id: "overview", title: "100% Free Career Dossier Studio", paragraphs: ["The AI Resume & Academic CV Maker in your Researcher Workspace provides a full-featured, publication-grade resume studio with zero paywalls, zero watermarks, and zero export fees.", "Tailored specifically for scholars, researchers, faculty, and tech professionals, it formats complex academic records — publications, grants, conference presentations, and patents — into ATS-compliant layouts ready for global submission."], links: [{ label: "Open AI Resume Maker", href: "/dashboard/resume-maker" }] },
      { id: "upload-and-parse", title: "Upload existing PDF or start fresh", paragraphs: ["Start from scratch with a role-tailored starter profile, or click Upload PDF to import an existing CV.", "ScholarVault's document parser reads multi-column layouts, extracting contact details, work experience, education history, skills, and publications into structured fields that you can review and edit in real time."] },
      { id: "templates", title: "5 Gold-Standard Templates", paragraphs: ["Choose from 5 professionally engineered layouts:", "1. Modern SaaS & Founder: High-density layout optimized for tech, industry, and leadership roles.", "2. Executive Leadership: Elegant serif typography with prominent career milestones.", "3. Academic & Scholar: Multi-page academic format structured for faculty, postdocs, and Ph.D. scholars with full publication lists.", "4. Minimalist Clean ATS: Ultra-clean, single-column design engineered to pass strict corporate and university ATS screeners.", "5. Modern Professional Grid: Two-column grid balancing visual hierarchy and technical depth."] },
      { id: "typography-and-layout", title: "Typography, color and spacing controls", paragraphs: ["Fine-tune your CV without touching CSS: select fonts (Merriweather, Inter, Playfair Display, Roboto), adjust base font size, tweak section and element spacing, and pick institutional accent colors (Classic Navy, Oxford Gold, Slate Gray, Emerald, Burgundy).", "All modifications update the live preview canvas instantly."] },
      { id: "dynamic-pagination", title: "Dynamic multi-page flow and zero line truncation", paragraphs: ["Unlike standard web tools that slice text in half across page breaks, ScholarVault calculates exact element heights and bounding boxes.", "Content flows naturally across 1, 2, 3, or more A4 pages with clean section headers and zero orphan lines."] },
      { id: "export-and-sharing", title: "Vector PDF export, JSON backup and cloud sharing", paragraphs: ["Click Download PDF to export an ultra-sharp, resolution-independent vector PDF ready for print or digital submission.", "Export a JSON backup to save your structured data locally, or generate a private CV cloud sharing link (/cv/...) to showcase your verified CV online."], links: [{ label: "Open AI Resume Maker", href: "/dashboard/resume-maker" }] },
    ], related: [{ label: "Academic Impact & PBAS", href: "/docs/academic-impact" }, { label: "Research Vault", href: "/docs/research-vault" }, { label: "Profile and privacy", href: "/docs/profile" }],
  },

  {
    slug: "getting-started", title: "Get started with ScholarVault", audience: "Start here", readTime: "4 min read",
    description: "Set up your researcher profile, find your way around the workspace, and choose the right first action.",
    hero: {
      kind: "image",
      src: "/docs/getting-started/first-run-dashboard-desktop.webp",
      alt: "ScholarVault getting started guide overview and researcher dashboard",
      caption: "Day one: one card, one next step.",
      width: 2880,
      height: 1800,
      zoom: true,
    },
    sections: [
      { id: "documentation", title: "Guides, examples and feedback", paragraphs: ["Use the guides for step-by-step tasks, Practical examples for complete workflows, and Terms and statuses for definitions. Search documentation with the search field or Ctrl/Command + K.", "Each documentation article includes a helpfulness question and a private feedback form. Tell us which step was unclear or missing, without including passwords or sensitive payment information."], media: [
        {
          kind: "image",
          src: "/docs/getting-started/first-run-dashboard-mobile.webp",
          alt: "Responsive layout of ScholarVault workspace on a mobile device",
          caption: "The workspace adapts cleanly to phones without horizontal scrolling.",
          width: 780,
          height: 1688,
          zoom: true,
        }
      ], links: [{ label: "Practical examples", href: "/docs/examples" }, { label: "Terms and statuses", href: "/docs/reference" }] },
      { id: "your-workspace", title: "What is in your workspace?", paragraphs: ["ScholarVault brings conference discovery, your participation records, credentials and research files into one account. The researcher workspace is the starting point; organizer and reviewer tools appear when your account has those roles.", "The left navigation groups tasks by what you want to do: discover an opportunity, follow a conference activity, or manage your research record."], links: [{ label: "Open the dashboard", href: "/dashboard" }] },
      { id: "first-five-minutes", title: "Your first five minutes", paragraphs: ["You can start with the steps below. You do not need a Gold plan to create a profile or explore the public guidance."], steps: ["Complete your profile so your name, role and research interests are accurate.", "Open Conference Finder and search by topic, date or place.", "Check an official conference source before making a submission or payment.", "Return to Submissions, Registrations, Certificates and Research Vault as you build your record.", "When you want more or fewer dashboard panels, open Customize Dashboard and choose Comfortable or Compact density."], links: [{ label: "Edit your profile", href: "/dashboard/profile" }, { label: "Search conferences", href: "/dashboard/verify" }] },
      { id: "help", title: "Find help when you need it", paragraphs: ["The help button in the dashboard opens workspace guidance. This documentation explains each area in more detail. If an account, payment or conference record needs a person to investigate it, contact support with the relevant reference rather than sharing sensitive payment details in a public report."], links: [{ label: "Contact support", href: "/contact" }] },
    ], related: [{ label: "Conference Finder", href: "/docs/conference-finder" }, { label: "Profile and privacy", href: "/docs/profile" }],
  },
  {
    slug: "conference-finder", title: "Find and assess a conference", audience: "Discover & verify", readTime: "5 min read",
    description: "Search for relevant events, confirm the official source, and interpret SCVS evidence without mistaking it for an endorsement.",
    hero: {
      kind: "image",
      src: "/docs/conference-finder/search-dock-desktop.webp",
      alt: "Conference Finder search interface with verified conference index",
      caption: "Describe the conference in plain words.",
      width: 2880,
      height: 1800,
      zoom: true,
    },
    sections: [
      { id: "search", title: "Start with a research question", paragraphs: ["Search by a topic, field, location, format or time period. Example searches are starting points; you can edit the interpreted filters before choosing a candidate.", "A month-specific search should only show an event for that month when its date is confirmed. If ScholarVault cannot confirm a date, the result should say so instead of implying the event meets your timing."], media: [
        {
          kind: "gif",
          src: "/docs/conference-finder/search-flow-desktop.gif",
          poster: "/docs/conference-finder/search-flow-desktop-poster.webp",
          alt: "Typing a research question in the Conference Finder and starting the search",
          caption: "Describe the conference, press Enter, and SCVS starts checking official sources. A discovery search takes a few minutes; you pick the matching event from the candidates it returns.",
          width: 1280,
          height: 800,
        },
        {
          kind: "image",
          src: "/docs/conference-finder/search-dock-mobile.webp",
          alt: "Conference Finder mobile layout",
          caption: "The finder works the same on a phone.",
          width: 780,
          height: 1688,
          zoom: true,
        }
      ], links: [{ label: "Open Conference Finder", href: "/dashboard/verify" }] },
      { id: "source", title: "Confirm the official source", paragraphs: ["A search result is a candidate, not a confirmed organizer. Open the official conference site and compare the event title, dates, venue, organizer, call for papers and payment instructions. Treat copied listings and aggregator pages as leads to verify, not the source of record."], steps: ["Check that the event and organizer identities match.", "Confirm deadlines and fees on the official page.", "Check whether the edition is current and whether the submission channel belongs to the organizer."] },
      { id: "scvs", title: "Read SCVS as evidence", paragraphs: ["SCVS organizes publicly observable signals into an automated risk assessment. It reports evidence coverage separately from the score. Low coverage means there was not enough accessible evidence for a strong conclusion.", "An automated score is not a guarantee of quality, publication, indexing or safety. Human expert verification is a separate status."], links: [{ label: "Understand the SCVS methodology", href: "/docs/scvs" }], note: "Do not pay or submit solely because an automated result looks favorable." },
    ], related: [{ label: "Submissions", href: "/docs/submissions" }, { label: "SCVS methodology", href: "/docs/scvs" }],
  },
  {
    slug: "submissions", title: "Follow a submission", audience: "Participate", readTime: "4 min read",
    description: "Understand where your abstract or paper sits, what a correction request means, and when to expect a decision.",
    sections: [
      { id: "external-tracker", title: "Track work submitted elsewhere", paragraphs: ["Use Track a submission in the Universal Submission Tracker to record work submitted to an external journal or conference. Maintain its status from the information you receive from that venue. A tracker entry neither sends a manuscript nor creates a ScholarVault conference decision."] },
      { id: "submit", title: "Submit through the correct edition", paragraphs: ["Open the conference edition and read its current call for papers before submitting. The edition determines its tracks, deadline, format and required documents. Use the submission reference you receive to identify the record later."], links: [{ label: "View your submissions", href: "/dashboard/submissions" }] },
      { id: "status", title: "Read the status and next action", paragraphs: ["Your submission record can show a review state, a correction request or a decision. A request for corrections is not an acceptance. Read the organizer's instructions and deadlines before replacing a file or replying."], steps: ["Open the record that matches your edition and reference.", "Read any requested changes or reviewer feedback.", "Submit the requested revision through the provided workflow.", "Check the latest decision before arranging travel or payment."] },
      { id: "tracking", title: "Keep external work distinguishable", paragraphs: ["Research records imported from a reference file or entered for tracking help you organize your work. They do not create an official conference submission. The official organizer workflow remains the source for a decision or acceptance letter."], links: [{ label: "Open Research Vault", href: "/dashboard/vault" }] },
      { id: "read-and-download", title: "Read your abstract and download your manuscript", paragraphs: ["Open the submission from your dashboard to read the full abstract without leaving the page. Use Download your submitted PDF to save the file you uploaded.", "Access is limited to the submission owner, the matching verified email address, or a guest session opened from your confirmation email. There is no public download link, so a shared URL will not open someone else's paper."], steps: ["Open Dashboard, then Submissions, and select the record that matches your edition and Paper ID.", "Click View abstract to read the full text, then Hide abstract to close it.", "Click Download your submitted PDF to save the file.", "If the file is unavailable, the page says why: no PDF was attached, the session has expired, or the PDF could not be prepared. Retry in a moment for the last case."], note: "The download is the file you submitted. It is not the organizer's reviewed or accepted version, and it does not replace the acceptance letter.", links: [{ label: "View your submissions", href: "/dashboard/submissions" }] },
    ], related: [{ label: "Registrations", href: "/docs/registrations" }, { label: "Certificates", href: "/docs/certificates" }],
  },
  {
    slug: "registrations", title: "Register for an event", audience: "Participate", readTime: "3 min read",
    description: "Check eligibility and pricing, complete the available checkout, and understand your registration record.",
    sections: [
      { id: "before-paying", title: "Before you pay", paragraphs: ["Registration categories, eligibility and payment methods are set for each conference edition. Confirm the participation mode, category, amount, currency and any waiver on the current edition page before continuing."], note: "A saved conference or submitted abstract does not itself create a paid registration." },
      { id: "checkout", title: "Complete the available checkout", paragraphs: ["Follow the checkout offered for the edition. The payment result and registration record may update separately while the provider response is processed. Keep the reference shown by the provider and avoid submitting the same payment repeatedly if the result is delayed."], links: [{ label: "View registrations", href: "/dashboard/registrations" }] },
      { id: "travel-grants", title: "Redeem travel grant concessions and zero-fee waivers", paragraphs: [
        "If you received a travel grant or registration concession from the organizer, enter your verified voucher code under 'Have a Promo Code or Voucher?' and click Apply.",
        "100% full waivers automatically reduce the payable balance to Rs. 0. You can click 'Confirm Free Registration' to generate your confirmed delegate record immediately without entering payment gateway details.",
        "Partial concessions update your payable fee in real time. Payment proceeds securely with UPI, Net Banking, or Cards."
      ] },
      { id: "missing-record", title: "If a record is missing", paragraphs: ["Check your dashboard and email first. If the payment succeeded but the registration is still missing, contact support with the conference name, category, payment reference and approximate time. Do not send full card or bank credentials."], links: [{ label: "Contact support", href: "/contact" }] },
    ], related: [{ label: "Billing and credits", href: "/docs/billing" }, { label: "Certificates", href: "/docs/certificates" }],
  },
  {
    slug: "certificates", title: "Use and verify a credential", audience: "Participate", readTime: "3 min read",
    description: "Find issued certificates, inspect their details, and request corrections when an eligible record is wrong.",
    sections: [
      { id: "find", title: "Find an issued credential", paragraphs: ["Certificates appear in your dashboard when an eligible conference record has been issued and linked to your account. A submission, registration or invitation alone does not guarantee issuance."], links: [{ label: "Open Certificates", href: "/dashboard/certificates" }] },
      { id: "verify", title: "Check before sharing", paragraphs: ["Open the credential and confirm the displayed name, role, event and edition. A public verification link or QR can help a recipient check the issued record, including whether it has been corrected or revoked."], steps: ["Confirm the name and event details.", "Use the credential's own verification destination.", "Share the issued record only after checking it is correct."] },
      { id: "corrections", title: "Request a correction", paragraphs: ["If an issued credential contains an error, use its correction request path or contact support with the credential reference. The organizer or authorized team must review evidence before reissuing it."], links: [{ label: "Contact support", href: "/contact" }] },
    ], related: [{ label: "Submissions", href: "/docs/submissions" }, { label: "Profile and privacy", href: "/docs/profile" }],
  },
  {
    slug: "research-vault", title: "Organize your Research Vault", audience: "Research", readTime: "5 min read",
    description: "Store documents, group records into folders, and import publications in one click via ORCID, Google Scholar, ResearchGate, DOI/arXiv, or reference files.",
    sections: [
      { id: "store", title: "Add a document or research record", paragraphs: ["Use Upload for a supported PDF, DOCX, PPTX or XLSX file. Files are stored privately under your account. Import actions can also help parse exported scholarly records from BibTeX, RIS or CSV in your browser; an imported record is distinct from an uploaded file."], links: [{ label: "Open Research Vault", href: "/dashboard/vault" }] },
      { id: "one-click-import", title: "The One-Click Scholar Import suite", paragraphs: ["ScholarVault provides a unified 5-lane import modal accessible via Import Publications in your Research Vault or Track a submission in your dashboard. You can pull works from major academic platforms and reference managers in seconds without manual copy-pasting.", "When importing, you can toggle where each work goes: add it to your private Research Vault to catalog your library and calculate PBAS scores, or route it to the Universal Submission Tracker to track active publication stages."], steps: ["Click Import Publications in Research Vault or Track a submission in your dashboard header.", "Select your preferred import source lane (ORCID, Google Scholar, ResearchGate, DOI/arXiv, or reference file upload).", "Review the parsed title, author list, publication year, and identifier preview.", "Select the destination (Research Vault, Submission Tracker, or both) and click Save."] },
      { id: "doi-arxiv-import", title: "Import papers with a DOI or arXiv link", paragraphs: ["You can quickly add published papers or preprints using their permanent identifier. Enter a standard DOI (such as 10.1016/...) or an arXiv link or identifier (such as arXiv:2301.12345 or https://arxiv.org/abs/...).", "ScholarVault automatically fetches the title, authors, publication date, abstract summary, and open-access reading link so you can preview everything before adding it."], steps: ["Open the import modal and choose the DOI / arXiv lane.", "Paste the DOI or arXiv link into the identifier field and click Fetch.", "Review the paper preview and choose whether to add it to your Research Vault, submission tracker, or both."], note: "Importing a DOI or arXiv link saves the publication's bibliographic details and official reading link to your workspace. It does not re-upload a private manuscript file or submit the paper to an active conference edition." },
      { id: "orcid-import", title: "Sync public works from ORCID", paragraphs: ["ORCID sign-in and publication import are separate. To import publications, open the Vault import action, choose ORCID Sync, and enter or confirm your 16-digit ORCID iD.", "ScholarVault retrieves public works from your official ORCID registry, parsing titles, publication years, DOIs, and journal/venue names with live verification."], steps: ["Open the ORCID Sync lane in the import modal.", "Enter your 16-digit ORCID iD (e.g., 0000-0002-1825-0097) and click Sync.", "Review the matched titles, years, DOIs and venues, then select items to import."], note: "Only public ORCID works are available through this import. Review each record before saving; the import does not fetch or attach full-text papers." },
      { id: "google-scholar-import", title: "Import citations from Google Scholar", paragraphs: ["You can bring your entire publication profile from Google Scholar into ScholarVault in one action.", "On Google Scholar (scholar.google.com), navigate to My Profile, select your articles, click Export, and choose BibTeX. Copy the text or download the file, then paste or drop it into ScholarVault's Google Scholar import lane. ScholarVault automatically parses article titles, co-authors, journal names, citation counts, and publication years."], steps: ["Go to your Google Scholar profile and select the papers you wish to export.", "Click Export and choose BibTeX.", "In ScholarVault, open the Google Scholar import lane, paste the BibTeX content, and click Import.", "Confirm the parsed records and choose your target destination."] },
      { id: "researchgate-import", title: "Import publications from ResearchGate", paragraphs: ["To import your publications from ResearchGate, navigate to your ResearchGate profile's Research tab, export your publications in RIS or BibTeX format, and paste or upload them into the ResearchGate import lane.", "ScholarVault instantly maps the metadata fields into your structured publication catalog, preserving journal titles, publication dates, and co-author affiliations."], steps: ["Export your publication list from ResearchGate in RIS or BibTeX format.", "Open the ResearchGate import lane in ScholarVault.", "Paste the exported citation text or drag-and-drop the file.", "Preview and save the publications to your workspace."] },
      { id: "bulk-files-and-hygiene", title: "Bulk files and duplicate prevention", paragraphs: ["ScholarVault also accepts direct drag-and-drop uploads of BibTeX (.bib), RIS (.ris), and CSV (.csv) reference files exported from Mendeley, Zotero, EndNote, or Scopus.", "Duplicate prevention is built-in: ScholarVault checks incoming imports against existing records by comparing permanent DOIs, arXiv IDs, and sanitized title strings. If a paper already exists in your vault, ScholarVault prevents accidental duplicate entries."] },
      { id: "organize", title: "Find and organize", paragraphs: ["Create folders for a project or topic, then use search, document type, folder and date filters to narrow your list. The summary cards take you to documents, collections or favorites. Topic summaries appear as records are added."], steps: ["Create a folder for a research area.", "Upload or import the appropriate record.", "Search or filter when you need it again."] },
      { id: "delete", title: "Download or delete a file", paragraphs: ["A stored document row offers a download action and a delete action. Deleting asks you to confirm the exact document before removing the account record and its private file. Treat the action as permanent; download a copy first if you need one."], note: "Imported browser-only records are local to that browser. Clearing browser storage can remove them." },
    ], related: [{ label: "Academic Impact & PBAS", href: "/docs/academic-impact" }, { label: "Submissions", href: "/docs/submissions" }, { label: "Profile and privacy", href: "/docs/profile" }],
  },
  {
    slug: "organizer", title: "Operate a conference edition", audience: "Workspaces", readTime: "5 min read",
    description: "Understand the edition-based organizer workspace and the difference between invited, confirmed and pending people.",
    sections: [
      { id: "dashboard-operations", title: "Open the selected edition quickly", paragraphs: ["Select a conference in the organizer dashboard to bring its operational summary and Open operations / People applications actions near the top. Open operations takes you to the edition workspace; People applications opens that edition's applications.", "In the acceptance-letter tools, review the generated letter before downloading it. On mobile, use the compact letter view and zoom to inspect details."] },
      { id: "access", title: "Start with the right edition", paragraphs: ["Organizer tools are available to accounts assigned to a conference. Select the correct edition before updating public content, applications, submissions, registrations or credentials. A series can have more than one edition with different dates and operating states."], links: [{ label: "Open organizer workspace", href: "/organizer" }] },
      { id: "people", title: "People and public status", paragraphs: ["Speakers and committee members can be invited, confirmed or pending. An invitation is not a confirmed appearance. Review status and public visibility before a person's information appears on an event page."], steps: ["Add or invite the person in the correct edition.", "Record their actual response and status.", "Check the public page before sharing it."] },
      { id: "evidence", title: "Keep decisions traceable", paragraphs: ["Review applications and submissions in their dedicated workflows. Confirm the evidence for participation and roles before issuing a credential. Payment, review and credential actions have their own records and should not be inferred from a visual status alone."] },
    ], related: [{ label: "Reviewer workflow", href: "/docs/reviewer" }, { label: "Certificates", href: "/docs/certificates" }],
  },
  {
    slug: "reviewer", title: "Complete a review assignment", audience: "Workspaces", readTime: "3 min read",
    description: "Open an assigned manuscript, handle conflicts, and submit a confidential review through the assigned workflow.",
    sections: [
      { id: "assignment", title: "Open your assignment", paragraphs: ["Reviewer access is tied to an invitation or assignment. Open the specific invitation or reviewer workspace after signing in with the intended account. Check the conference edition and review deadline before beginning."], links: [{ label: "Open reviewer workspace", href: "/reviewer" }] },
      { id: "conflict", title: "Declare a conflict first", paragraphs: ["If you have a relationship or interest that could affect impartiality, declare it before accepting the assignment. Do not download or circulate a confidential manuscript outside the review process."] },
      { id: "submit", title: "Submit the review", paragraphs: ["Use the review form and rubric attached to the assignment. Save or submit through the workflow shown there; private notes or a downloaded manuscript do not count as a submitted review."], steps: ["Read the assigned materials and rubric.", "Complete the required confidential responses.", "Check the submitted status before the deadline."] },
    ], related: [{ label: "Organizer workflow", href: "/docs/organizer" }, { label: "Submissions", href: "/docs/submissions" }],
  },
  {
    slug: "profile", title: "Profile, contact details and privacy", audience: "Account", readTime: "4 min read",
    description: "Edit your academic identity, add optional contact information, and understand how those details are used.",
    sections: [
      { id: "referrals", title: "Researcher rewards", paragraphs: ["Open the profile menu and choose Referral program to share your personal invitation and see successful referrals, those waiting to qualify and SVC earned. Both people qualify for 250 SVC after the referred researcher verifies their primary email and submits a conference abstract."], links: [{ label: "Referral program guide", href: "/docs/referral-program" }] },
      { id: "edit", title: "Keep your profile accurate", paragraphs: ["Open Profile and choose Edit profile to update your role, institution, research interests and optional identity details. Your account name is managed separately by the account settings. Save changes closes the editor after a successful update."], links: [{ label: "Open Profile", href: "/dashboard/profile" }] },
      { id: "contact", title: "Phone and location are optional", paragraphs: ["The profile editor can store a phone number and a self-entered location so they appear in your account profile. Adding a number does not subscribe you to WhatsApp messages or grant messaging consent. Conference-specific contact preferences must be handled by the relevant workflow."], note: "Avoid entering information you do not want attached to your ScholarVault account." },
      { id: "preferences", title: "Review settings", paragraphs: ["Open Settings for available notification and workspace preferences. If you need help correcting or removing account information, contact support and identify the account and field involved without including passwords."], links: [{ label: "Open Settings", href: "/dashboard/settings" }, { label: "Contact support", href: "/contact" }] },
    ], related: [{ label: "Get started", href: "/docs/getting-started" }, { label: "Billing and credits", href: "/docs/billing" }],
  },
  {
    slug: "billing", title: "Billing, Gold and credits", audience: "Account", readTime: "3 min read",
    description: "Find plan and credit information, check a checkout, and know what to send support when a record is missing.",
    sections: [
      { id: "plan", title: "Your plan and usage", paragraphs: ["Free includes core research tools with usage limits. Gold offers increased usage limits, deeper SCVS assessments, evidence-report downloads and increased Research Vault access. Check Daily usage and Monthly usage in your dashboard for remaining usage and refresh times."], media: [
        {
          kind: "image",
          src: "/docs/billing/gold-comparison-desktop.webp",
          alt: "Membership and billing tiers overview",
          caption: "Review the checkout amount and billing interval before confirming.",
          width: 2880,
          height: 1800,
          zoom: true,
        }
      ], links: [{ label: "Usage guide", href: "/docs/usage" }, { label: "Gold benefits", href: "/docs/gold-plan" }] },
      { id: "credits", title: "ScholarVault Credits", paragraphs: ["Credit purchasing is in testing and is not currently offered. When released, additional credits will be optional and separate from your included plan usage. Credits do not unlock Gold-only features."] },
      { id: "payments", title: "Payments and membership", paragraphs: ["Review the amount and billing interval at checkout before paying. Membership activates after payment confirmation. If your payment succeeds but membership has not updated, contact support with the payment reference. Conference registrations and Gold memberships have separate records."] }
    ], related: [{ label: "Registrations", href: "/docs/registrations" }, { label: "Profile and privacy", href: "/docs/profile" }],
  },
];

const practicalGuidance: Record<string, { before: string; example: string; outcome: string; recovery: string[] }> = {
  "ai-resume-maker": {
    before: "Have your existing PDF resume or career summary ready, or start fresh using our curated gold-standard default profile.",
    example: "Open AI Resume Maker, click Upload PDF, and upload your existing CV. Review the extracted positions, select the Academic & Scholar template, customize the font to Merriweather, and click Download PDF for an instant print-ready A4 dossier.",
    outcome: "A publication-grade, ATS-compliant CV exported to vector PDF and saved in your Research Vault.",
    recovery: [
      "If an uploaded PDF has complex graphics or multi-column layouts, inspect the extracted sections in the intake preview and edit any field before confirming.",
      "If your content slightly overflows a page boundary, reduce element gap or font size slightly in Typography Controls to snap it neatly into your desired page count.",
      "Export a JSON backup anytime via the Actions menu to restore your resume across browsers."
    ]
  },
  "getting-started": { before: "Sign in with the account you intend to use for your academic records. Profile setup is optional: you can return to it later.", example: "A new PhD scholar can begin with one task: open Conference Finder, search their research topic, and inspect the official source for one result. A complete profile is not a prerequisite for reading documentation.", outcome: "You know where to find discovery, submissions, registrations, certificates and private research files, and have selected one first action.", recovery: ["If a workspace is empty, first confirm the signed-in account. An empty list does not mean a submission was deleted.", "If organizer or reviewer tools are missing, check the account named in the invitation. Contact support with the conference edition and invitation reference."] },
  "conference-finder": { before: "Prepare a topic and a realistic time or location constraint. Have the official event URL ready if you are investigating an invitation.", example: "Try a query such as renewable energy conferences in India. Inspect the interpreted filters, then compare the event's dates, organizer and submission link with its official website. If you need a specific month, check that a confirmed date supports the match.", outcome: "You have a candidate and a source-backed reason to investigate it further. Discovery and an automated assessment do not establish that an event is endorsed or suitable for your institution.", recovery: ["If results are sparse, remove one constraint at a time and try a broader topic.", "If evidence coverage is low or a source is inaccessible, check the organizer's official information directly. Do not interpret missing evidence as a clean bill of health.", "If dates disagree, use the current edition's official notice and seek clarification before submitting or paying."] },
  submissions: { before: "Read the edition's call for papers and prepare the requested file format. Keep the account email and any submission reference accessible.", example: "An organizer asks for a revised abstract. Open that submission, read the requested changes, provide the revision through the displayed action, then check the updated record. A document saved only in Research Vault has not been resubmitted.", outcome: "The submission record shows the latest status and any action still required from you. Keep the reference for future correspondence.", recovery: ["If a revision action is unavailable, check the deadline and the organizer's instructions before contacting support.", "If you submitted as a guest, use the confirmation or tracking link supplied for that submission. Do not create a duplicate solely because it is absent from another account."] },
  registrations: { before: "Confirm the edition, participant category, attendance mode and current price. Keep any waiver evidence requested by the organizer.", example: "A student choosing online attendance should check both the category and participation mode before checkout. After paying, compare the provider reference with the registration shown in the dashboard.", outcome: "You have a registration record whose payment state agrees with the provider result, or a reference ready for support to investigate.", recovery: ["If checkout is interrupted, inspect the payment provider result and Registrations before trying again.", "If payment succeeded but the record remains pending, send support the edition, approximate time and transaction reference. A pending status alone is not a reason to pay twice."] },
  certificates: { before: "Confirm that the organizer has issued the credential for your eligible participation record. Use the account associated with that record.", example: "Before adding a certificate to your CV, check your name, event edition and role, then open its own QR or verification link. A correction to your profile does not automatically rewrite an already issued certificate.", outcome: "The issued document and its verification record agree. A recipient can inspect the credential's current status.", recovery: ["If no certificate appears, check issuance timing with the organizer; registration by itself does not prove eligibility.", "If the name or role is wrong, request a correction with the credential reference and the correct details. Keep the original reference while the team reviews it."] },
  "research-vault": { before: "Choose whether you are uploading a private file or importing publications via ORCID, Google Scholar, ResearchGate, or permanent DOIs.", example: "Open the import modal, choose Google Scholar or ORCID Sync, review the parsed publication titles, and save them to your vault. Importing a citation adds reference metadata; it does not retrieve full text or submit the work to a conference.", outcome: "The publications and documents can be found in the intended account and folder. Dual-destination toggling lets you route items to your vault or Universal Submission Tracker.", recovery: ["If an import fails, check that the BibTeX or RIS format is valid and matches standard syntax.", "If imported details are wrong, review titles, DOI and year before saving. Never assume that matching a title proves authorship.", "Download a needed copy before confirming deletion. Browser storage clearing can remove browser-only records."] },
  organizer: { before: "Use the organizer account assigned to the edition. Confirm the edition name before changing public information or reviewing records.", example: "A speaker accepts an invitation. Record the response in the correct edition, update the actual status and visibility, then inspect the public event page. Sending an invitation alone does not mean the appearance is confirmed.", outcome: "The edition's operational record and public information accurately reflect the person's response and approved visibility.", recovery: ["If an edition is missing, confirm the account's assignment rather than using another edition as a substitute.", "If public information is stale, verify the saved status and public visibility, then report the exact page and record to support."] },
  reviewer: { before: "Confirm the assigned conference edition, due date and conflict-of-interest requirements. Review documents are confidential.", example: "After accepting an eligible assignment, work through the supplied rubric and submit the required fields. Reopen the assignment to confirm the submitted status; writing notes outside the form does not complete the review.", outcome: "The assigned workflow acknowledges the submitted review. A reviewer recommendation is distinct from the organizer's final decision.", recovery: ["If an assignment cannot be opened, use the account specified in the invitation and check whether the invitation has expired.", "If you have a conflict or cannot meet the deadline, contact the editor or organizer through the assigned workflow before proceeding."] },
  profile: { before: "Decide which academic identity and optional contact details you want associated with the account. Keep institutional names and research interests accurate.", example: "Open Profile, choose Edit profile, update your institution and research interests, and save. Reopen the profile to check the result. Manage the account name through account settings when that field is handled there.", outcome: "The saved profile shows your intended academic details. Optional phone information does not grant messaging consent.", recovery: ["If a change is not visible, confirm the save succeeded and reopen the same account profile.", "If an issued certificate needs a name correction, use the credential correction workflow separately."] },
  billing: { before: "Check whether you are reviewing a ScholarVault plan or a conference registration. These have separate records and support context.", example: "Review your membership and included usage in Billing. Credit purchasing is in testing. Before subscribing to Gold, review the amount and billing interval at checkout.", outcome: "The purchase, account and displayed entitlement match. Use the terms shown at checkout for the selected product.", recovery: ["If a provider reports success but access has not updated, keep the reference and contact support from the same account.", "If a conference payment is missing, check Registrations rather than assuming that it should appear as a Gold subscription."] },
};

for (const guide of guides) {
  const detail = practicalGuidance[guide.slug];
  if (!detail) continue;
  guide.sections.unshift({ id: "before-you-start", title: "Before you start", paragraphs: [detail.before] });
  guide.sections.push(
    { id: "worked-example", title: "A practical example", paragraphs: [detail.example] },
    { id: "expected-result", title: "Check your result", paragraphs: [detail.outcome] },
    { id: "troubleshooting", title: "If something does not work", paragraphs: detail.recovery, links: [{ label: "Contact support", href: "/contact" }] },
  );
  guide.readTime = "6 min read";
}

guides.push(
  { slug: "referral-program", title: "Invite researchers and earn ScholarVault Credits", description: "Share your personal invitation and understand when both researchers qualify for 250 SVC.", audience: "Researcher rewards", readTime: "5 min read", sections: [
    { id: "before-you-start", title: "Before you start", paragraphs: ["Sign in to your researcher account. Each account has a personal referral code. A referral reward is ScholarVault Credits (SVC), not cash or a Gold subscription."] },
    { id: "share", title: "Find and share your invitation", paragraphs: ["Open your profile menu and choose Referral program. On wider screens, the gift icon in the top bar also opens it. The invitation shows your code, successful referrals, referrals waiting to qualify and credits earned."], steps: ["Choose Copy code or Share invite.", "Send the invitation link to the researcher you want to invite. The link carries your referral code into sign-in.", "Ask them to use that invitation with their own account."], links: [{ label: "Open researcher workspace", href: "/dashboard" }], note: "On mobile, the invite prints from a small illustrated printer. Skip animation reveals the code immediately; Replay the reveal plays it again. Reduced-motion preferences show the invite immediately." },
    { id: "qualification", title: "When the 250 SVC bonus qualifies", paragraphs: ["The invitation must be linked to the referred account. The new researcher must verify their primary email and successfully submit a conference abstract through the conference submission workflow. Both the inviter and the referred researcher then receive 250 SVC each.", "A private draft, imported publication, saved conference or external tracker entry does not qualify. Acceptance of the abstract is not required; the submitted record is the meaningful research action."], steps: ["Use the invitation link to link the referral.", "Verify the primary account email.", "Submit the abstract to the intended conference edition.", "Reopen Referral program to check the updated reward status."], note: "Rewards are issued once per referred account. Your own code cannot be applied to your account, and an account that already used a code cannot switch to another inviter." },
    { id: "credits", title: "Understand the credits", paragraphs: ["SVC is an account credit balance. Referral credits do not activate Gold or represent a cash payment. Credit purchasing is in testing. Included plan usage is shown separately."], links: [{ label: "Billing and credits", href: "/docs/billing" }] },
    { id: "worked-example", title: "A practical example", paragraphs: ["Asha sends her invitation link to Ravi. Ravi signs in through that link and verifies his email. Saving a draft leaves the referral waiting to qualify. When Ravi successfully submits a conference abstract, Asha and Ravi each qualify for 250 SVC. Repeating the status check does not create a second reward."] },
    { id: "troubleshooting", title: "If a reward is still waiting", paragraphs: ["Confirm that the correct invitation was linked, the primary email is verified and the abstract was submitted successfully through the official workflow. Reopen Referral program to refresh the status.", "If the code is invalid, copy a fresh link from the inviter's Referral program. Self-referrals and accounts with an existing referral are rejected. If the status remains wrong, contact support with the account and submission reference; never include passwords."], links: [{ label: "Contact support", href: "/contact" }] },
  ], related: [{ label: "Profile and privacy", href: "/docs/profile" }, { label: "Submission guide", href: "/docs/submissions" }, { label: "Billing and credits", href: "/docs/billing" }] },
  { slug: "academic-impact", title: "Academic Impact, ORCID and UGC-CAS (PBAS) Promotion Portfolio", description: "Calculate statutory UGC-CAS Table 2 research scores, verify Clarivate Impact Factor augmentations and 70/30 joint authorship splits, and generate audit-ready PDF dossiers.", audience: "Career Advancement & Impact", readTime: "8 min read", sections: [
    { id: "what-is-the-engine", title: "What is the UGC CAS Table 2 Engine?", paragraphs: [
      "The ScholarVault UGC CAS Table 2 & Career Dossier Engine is an automated statutory appraisal and portfolio generator built directly into your Researcher Workspace. It implements the exact regulatory scoring framework established by the University Grants Commission under the UGC Regulations on Minimum Qualifications for Appointment of Teachers and Other Academic Staff in Universities and Colleges, 2018 (Gazette of India, July 18, 2018, Appendix II, Table 2).",
      "Instead of forcing faculty members to spend weeks calculating points on manual spreadsheets, cross-checking journal impact factors, and applying fractional joint-authorship splits, ScholarVault executes the exact statutory math in real time. It links directly with your accepted conference submissions and verified ScholarVault credentials to generate an audit-ready, submission-compliant vector PDF dossier with institutional attestation seals in seconds."
    ], links: [{ label: "Open Academic Impact & PBAS", href: "/dashboard/profile/academic-impact" }] },
    { id: "key-use-cases", title: "Primary use cases across Indian higher education", paragraphs: [
      "The engine is engineered specifically for the regulatory requirements of all 1.5 million college and university faculty, 300,000+ Ph.D. scholars, and institutional review bodies across India:",
      "1. Annual PBAS Appraisals: Generating your mandatory annual Performance Based Appraisal System submission for submission to your college or university Internal Quality Assurance Cell (IQAC).",
      "2. Career Advancement Scheme (CAS) Promotions: Preparing official multi-year promotion applications across Academic Levels (Stage 1 to 2, Stage 2 to 3, Stage 3 to 4 Associate Professor, and Stage 4 to 5 Professor).",
      "3. NAAC Criterion 3 Audits: Institutional accreditation verification, proving authentic faculty research publications, verified conference presentations, and citation impact without predatory or cloned journal inflation.",
      "4. Ph.D. Scholar and Guide Records: Applying statutory 70/70 point splits between research supervisors and Ph.D. scholars for joint publications."
    ] },
    { id: "how-to-use-walkthrough", title: "How to use the engine: Step-by-step walkthrough", paragraphs: [
      "Follow these steps in your ScholarVault Researcher Workspace to generate your verified promotion dossier:"
    ], steps: [
      "Step 1: Open Academic Impact & PBAS from your Profile menu, or click 'Prepare UGC CAS Portfolio (PDF)' directly from your researcher dashboard.",
      "Step 2: Choose your Faculty Stream from the dropdown: select Sciences / Engineering / Medical / Agriculture (8 base points per paper) or Humanities / Social Sciences / Law / Languages (10 base points per paper).",
      "Step 3: Select your target CAS Promotion Stage Benchmark: Stage 1 to 2 (Min 20 pts), Stage 2 to 3 (Min 50 pts), Stage 3 to 4 Associate Professor (Min 75 pts), or Stage 4 to 5 Professor (Min 110 pts).",
      "Step 4: Review your pre-filled records: ScholarVault automatically imports all accepted conference papers and verified presentation credentials from your workspace.",
      "Step 5: Add external journal publications via 'Add Publication': Enter the paper title, journal venue, Clarivate Impact Factor (the engine instantly calculates statutory augmentations from +10 to +30 pts), declared authorship role, and total co-author count (the engine automatically applies the legal 70/30 split).",
      "Step 6: Add external conference presentations via 'Add Presentation': Select the venue scope (International abroad 7 pts, International India 5 pts, National 3 pts, or State/University 2 pts). The engine automatically enforces the statutory 10% ceiling against your target benchmark.",
      "Step 7: Check your live Audit Verdict: The scorecard immediately confirms whether your total score meets the required benchmark or shows the exact deficit needed to qualify.",
      "Step 8: Export your dossier: Click 'Download PDF Dossier' or 'Print / Save PDF' to generate the official vector PDF complete with Candidate Declaration, HoD verification block, and University IQAC scrutiny seals, or click 'Export JSON' for digital records."
    ] },
    { id: "what-is-pbas", title: "What is PBAS and UGC-CAS?", paragraphs: ["PBAS (Performance Based Appraisal System) is the mandatory evaluation system instituted by the University Grants Commission (UGC) under the UGC Regulations on Minimum Qualifications for Appointment of Teachers and Other Academic Staff in Universities and Colleges and Measures for the Maintenance of Standards in Higher Education (specifically UGC Regulations 2018, Table 2: Methodology for University and College Teachers for calculating Academic/Research Score).", "CAS (Career Advancement Scheme) governs the statutory promotion pathway for faculty members across all Indian universities, colleges, and deemed academic institutions. Faculty members must accumulate verifiable research score points across peer-reviewed publications, books, research projects, patents, and conference presentations to qualify for promotion to the next academic level."], links: [{ label: "Open Academic Impact & PBAS", href: "/dashboard/profile/academic-impact" }] },
    { id: "who-needs-it", title: "Who is this appraisal engine for?", paragraphs: ["The ScholarVault PBAS / UGC-CAS engine is designed for all university and college teaching faculty, academic researchers, and institutional administrators across India:", "Assistant Professors seeking promotion from Academic Level 10 to Level 11 (Stage 1 to 2) and Level 11 to Level 12 (Stage 2 to 3).", "Assistant Professors seeking promotion to Associate Professor (Academic Level 12 to Level 13A, Stage 3 to 4).", "Associate Professors seeking promotion to Professor (Academic Level 13A to Level 14, Stage 4 to 5).", "Heads of Department (HoD) and Deans verifying department promotion dossiers.", "University Internal Quality Assurance Cell (IQAC) coordinators and CAS Scrutiny Committee members who must review, recalculate, and attest academic scores according to statutory UGC norms."], steps: ["Assistant Professors (Level 10 to 11 / Stage 1 to 2): Minimum 20 points required.", "Assistant Professors (Level 11 to 12 / Stage 2 to 3): Minimum 50 points required.", "Associate Professor (Level 13A / Stage 3 to 4): Minimum 75 points required.", "Professor (Level 14 / Stage 4 to 5): Minimum 110 points required."] },
    { id: "why-automate", title: "Why faculty need automated PBAS calculation", paragraphs: ["Calculating PBAS research scores manually is one of the most tedious and high-risk administrative burdens in academic life. Faculty members typically spend weeks formatting sprawling spreadsheets, cross-referencing journal impact factors, and attempting to calculate fractional co-authorship percentages.", "Manual applications are frequently rejected or returned by CAS Screening and Evaluation Committees due to common calculation errors: claiming unaugmented journal scores, misapplying the UGC 70/30 joint authorship formula, or exceeding the statutory 10% ceiling on conference presentation scores.", "ScholarVault automates this entire process: your publications and conference presentations are scored against statutory UGC Regulations 2018 rules in real-time, giving you an immediate audit verdict and generating a submission-ready, mathematically verified vector PDF dossier with institutional attestation seals."] },
    { id: "journal-scoring", title: "UGC Table 2 journal scoring and impact factor augmentations", paragraphs: ["Under UGC Regulations 2018 (Table 2, Category 1: Research Papers in Peer-Reviewed or UGC-CARE Listed Journals), base scores are assigned by academic discipline: 8 points per paper for Faculty of Sciences / Engineering / Agriculture / Medical / Veterinary Sciences, and 10 points per paper for Faculty of Humanities / Social Sciences / Law / Education / Languages / Arts.", "In addition to base points, the UGC awards statutory Impact Factor augmentations based strictly on Clarivate Analytics (Thomson Reuters) citation index metrics. ScholarVault applies these tiers automatically:"], steps: ["Paper in peer-reviewed / UGC-CARE journal without Impact Factor: Base score (8 or 10 pts).", "Paper with Thomson Reuters Impact Factor < 1: Base score + 10 points (18 or 20 pts total).", "Paper with Impact Factor between 1.0 and 2.0: Base score + 15 points (23 or 25 pts total).", "Paper with Impact Factor between 2.0 and 5.0: Base score + 20 points (28 or 30 pts total).", "Paper with Impact Factor between 5.0 and 10.0: Base score + 25 points (33 or 35 pts total).", "Paper with Impact Factor > 10.0: Base score + 30 points (38 or 40 pts total)."] },
    { id: "joint-authorship", title: "Statutory joint authorship rules (The 70/30 formula)", paragraphs: ["When a research paper is authored by more than one person, UGC 2018 regulations mandate strict fractional point distribution rules to prevent inflated scoring. ScholarVault automatically calculates each co-author's exact eligible points based on your declared authorship role:"], steps: ["Single author: 100% of total points credited to the candidate.", "Two authors: 70% of total points credited to each author.", "More than two authors: First Author and Principal / Corresponding Author share 70% of points equally (35% each). The remaining co-authors share 30% of total points equally among themselves.", "Joint publication by Supervisor and Research Scholar: 70% of total points credited to each (supervisor receives 70%, scholar receives 70%)."], note: "ScholarVault lets you specify whether you served as First Author, Corresponding Author, Supervisor, or Contributing Co-author, and instantly recalculates your legal share." },
    { id: "conference-cap", title: "Conferences, invited lectures and the statutory 10% cap", paragraphs: ["Category 2 covers papers presented in conferences, seminars, and invited lectures or panel chairmanships: 7 points for International (Abroad), 5 points for International (within India), 3 points for National, and 2 points for State or University level presentations.", "UGC Regulations mandate a strict statutory ceiling: the total combined score claimed under Category 2 cannot exceed 10% of the minimum required score for that promotion stage. For example, for an Associate Professor promotion requiring 75 points, no more than 7.5 points can be counted from conferences, even if the candidate presented 20 papers.", "ScholarVault automatically tracks both your raw conference points and your legally capped score, ensuring your dossier never violates UGC caps or gets flagged by scrutiny committees."] },
    { id: "stage-benchmarks", title: "Promotion stage benchmarks and live audit verdicts", paragraphs: ["In the UGC-CAS Portfolio workspace, you can select your target promotion stage from the benchmark dropdown. ScholarVault dynamically aggregates your categorized points, applies statutory caps, and displays an instant audit qualification verdict:", "AUDIT VERDICT: QUALIFIED FOR CAS COMMITTEE SCREENING appears when your verified score meets or exceeds the stage benchmark.", "BENCHMARK SCORE DEFICIT appears if additional points are required, showing the exact point delta and suggesting whether journal publications or invited presentations can close the gap."] },
    { id: "pdf-dossier", title: "Generate the audit-ready vector PDF dossier", paragraphs: ["Once your portfolio is configured, click Generate CAS Dossier or Print Official Portfolio. ScholarVault produces a formal, multi-page, publication-grade vector PDF dossier formatted to match institutional inspection standards.", "The dossier includes: an executive summary with candidate information and current promotion stage, statutory Table 2 score summaries with Category 1 (Journals) and Category 2 (Conferences) breakdown, itemized publication records showing Thomson Reuters IF badges and joint authorship fractions, a formal candidate declaration statement, a Head of Department / Dean verification block, and an official University IQAC / CAS Scrutiny Committee stamp and attestation seal.", "You can download the vector PDF or print it directly for immediate physical submission to your university screening committee."], links: [{ label: "Open Academic Impact & PBAS", href: "/dashboard/profile/academic-impact" }] },
    { id: "orcid-and-metrics", title: "Sync ORCID and refresh OpenAlex citations", paragraphs: ["Connect your 16-digit ORCID iD to pull your public profile and keep your identity synchronized across global research databases.", "The Refresh Metrics action connects to OpenAlex via your ORCID iD to retrieve your total citations, h-index, and i10-index. You can inspect the retrieved author profile and publication count before applying the metrics to your account profile."], links: [{ label: "Publication import guide", href: "/docs/research-vault" }] },
  ], related: [{ label: "Research Vault", href: "/docs/research-vault" }, { label: "Profile and privacy", href: "/docs/profile" }, { label: "Practical examples", href: "/docs/examples" }] },
  { slug: "examples", title: "Practical research workflows", description: "Follow a complete task from a starting question to a result you can check.", audience: "Examples", readTime: "6 min read", sections: [
      {
        id: "travel-grant-voucher-flow",
        title: "Redeem a Travel Grant Concession at Conference Registration",
        paragraphs: [
          "You have been awarded a conference travel grant or registration concession by the organizing committee and received an official grant notification email with your unique concession voucher code."
        ],
        steps: [
          "Open the official conference intake page (e.g., SVRIAS 2026 at /svrias-2026).",
          "Select your participation category (e.g., Academician, Ph.D. Scholar, or Student) and presentation track.",
          "Under 'Have a Promo Code or Voucher?', enter your grant concession code and click Apply.",
          "Verify the applied concession: A 100% waiver reduces the fee to Rs. 0, displaying '100% Travel Grant Waiver Applied'. A 50% concession or fixed grant reduces the fee to the exact concession amount (e.g., Rs. 1,500).",
          "For Rs. 0 registrations: Click 'Confirm Free Registration' for immediate direct confirmation on-ledger without gateway redirection.",
          "For partial concessions: Complete checkout using UPI, Net Banking, or Card, and receive your verified payment reference and delegate credential."
        ],
        note: "Outcome: Confirmed registration with verified grant concession applied, tracked automatically in organizer records.",
        links: [{ label: "Registration guide", href: "/docs/registrations" }]
      },
      {
        id: "ai-resume-flow",
        title: "Create and customize an audit-ready CV with AI Resume Maker",
        paragraphs: ["You want to create a polished, publication-grade academic or professional CV that passes ATS screeners and looks exceptional in print."],
        steps: [
          "Open AI Resume Maker from your dashboard navigation (/dashboard/resume-maker).",
          "Choose how to start: upload your existing PDF resume, choose a role-focused track, or start with a template.",
          "Select one of the 5 gold-standard templates (such as Modern SaaS & Founder or Academic & Scholar).",
          "Customize fonts, margins, line height, and accent colors in the real-time preview canvas.",
          "Click Download PDF to export an A4 vector PDF, or click Save to Vault to store it in your Research Vault."
        ],
        note: "Outcome: an ATS-compliant, multi-page vector PDF CV ready for job applications, tenure committees, or conference bios.",
        links: [{ label: "AI Resume Maker guide", href: "/docs/ai-resume-maker" }]
      },
      { id: "scholar-import-flow", title: "Import your publication library in one click", paragraphs: ["You have existing publications indexed on Google Scholar, ORCID, or publisher websites and want to import them into ScholarVault without manual typing."], steps: ["Open Research Vault and click Import Publications, or click Track a submission in your dashboard header.", "To import from Google Scholar: Open scholar.google.com, click My Profile, select your articles, click Export -> BibTeX, and paste the citation text into ScholarVault.", "To import from ORCID: Select ORCID Sync, enter your 16-digit ORCID iD, and click Sync to fetch all public works.", "To import single papers: Select DOI / arXiv, paste the DOI (e.g. 10.1016/...) or arXiv link, and click Fetch.", "Choose whether to add records to Research Vault (for your library and PBAS score), Universal Submission Tracker (for active review deadlines), or both, then click Save."], note: "Outcome: your publication records are imported with author lists, publication years, venue names, and reading links, with duplicate detection ensuring zero duplicate clutter.", links: [{ label: "Research Vault guide", href: "/docs/research-vault" }] },
      { id: "ugc-cas-dossier-flow", title: "Prepare a UGC-CAS Table 2 Promotion Dossier", paragraphs: ["You are an Assistant Professor applying for promotion to Associate Professor (Stage 3 to 4, Academic Level 13A) under UGC Regulations 2018."], steps: ["Open Academic Impact & PBAS from your profile or dashboard.", "Select your target promotion stage: Stage 3 to Stage 4 (Associate Professor) — 75 Points.", "Import or review your journal publications. For each paper, confirm your authorship role (First Author, Corresponding Author, Supervisor, or Co-author) and input the Clarivate / Thomson Reuters Impact Factor.", "Review your Category 2 conference presentations and verify that ScholarVault has applied the statutory 10% ceiling (maximum 7.5 points allowed).", "Verify that the live audit verdict reads QUALIFIED FOR CAS COMMITTEE SCREENING.", "Click Generate CAS Dossier to preview the multi-page vector PDF dossier complete with Table 2 breakdown, candidate declaration, HoD verification block, and IQAC official seals, then download or print it."], note: "Outcome: a submission-ready, audit-compliant CAS dossier ready for physical or digital submission to your university IQAC office.", links: [{ label: "Academic Impact & PBAS guide", href: "/docs/academic-impact" }] },
      { id: "referral", title: "Invite a researcher with a qualifying action", paragraphs: ["Asha shares her referral link. Ravi uses it with his account, verifies his primary email and submits a conference abstract. A private draft or publication import does not qualify."], steps: ["Open Referral program and share the invitation link.", "The referred researcher signs in through the invitation and verifies their email.", "They submit an abstract through the chosen conference edition.", "Reopen Referral program to check the successful referral and 250 SVC for each person."], links: [{ label: "Referral guide and troubleshooting", href: "/docs/referral-program" }] },
    { id: "conference", title: "Investigate a conference invitation", paragraphs: ["You receive an invitation for an event in your field. Your goal is to decide what to check next, before committing a submission or payment."], steps: ["Search Conference Finder with your topic or inspect the named event.", "Open the current edition's official source. Compare dates, organizer, submission instructions and fees.", "Read any SCVS assessment alongside its source evidence and coverage.", "Resolve missing or conflicting details with the organizer and your institution before committing."], note: "Outcome: a documented decision based on sources, not a guarantee derived from an automated score.", links: [{ label: "Conference Finder guide", href: "/docs/conference-finder" }] },
    { id: "revision", title: "Respond to a revision request", paragraphs: ["Your submitted abstract needs changes. Keep the official submission workflow separate from your private working files."], steps: ["Open the submission matching the edition and reference.", "Read the correction request and deadline.", "Prepare the revision and use the available revision action.", "Check the updated submission status and keep the reference."], note: "Outcome: a revision delivered through the organizer workflow. A correction request is not acceptance.", links: [{ label: "Submission guide", href: "/docs/submissions" }] },
    { id: "record", title: "Check an issued academic credential", paragraphs: ["You want to share a participation certificate with an institution."], steps: ["Open Certificates and select the issued record.", "Check the name, role and conference edition.", "Open the credential's own verification destination and inspect its current state.", "Request a correction before sharing if any field is inaccurate."], note: "Outcome: the shared credential agrees with its issued record.", links: [{ label: "Credential guide", href: "/docs/certificates" }] },
    { id: "guest-return", title: "Return to a submission you made without an account", paragraphs: ["You submitted an abstract as a guest and did not create an account. You want to read it again or download your manuscript."], steps: ["Open the confirmation email you received when you submitted.", "Click the access link in that email. It opens the conference access page and verifies your email address.", "The link works once and expires after 24 hours. After it opens, your session stays active for 7 days.", "Read the abstract or click Download your submitted PDF.", "If the link has expired, request a new one from the conference page. If you later sign in with the same email, the submission is linked to your account."], note: "Outcome: you reach your own submission without creating an account. The link is personal, so do not forward it.", links: [{ label: "Submission guide", href: "/docs/submissions" }] },
  ], related: [{ label: "Start with your workspace", href: "/docs/getting-started" }, { label: "Terms and statuses", href: "/docs/reference" }] },
  { slug: "reference", title: "Terms, evidence and record types", description: "Understand statutory definitions, research scoring rules, and record types across ScholarVault.", audience: "Reference", readTime: "5 min read", sections: [
      {
        id: "travel-grants-and-concessions",
        title: "Travel Grants, Concessions, and Zero-Fee Checkout",
        paragraphs: [
          "Travel Grant Approval: Merit-based financial assistance approved by conference organizing committees for eligible scholars, students, or keynote delegates.",
          "Concession Voucher: A verified one-time grant code linked to the delegate's registered email to apply approved registration concessions.",
          "Zero-Rupee Bypass: When an approved voucher reduces the payable total to Rs. 0, ScholarVault completes registration directly on-ledger, avoiding unnecessary gateway transaction fees.",
          "Payment Processing: For partial concessions and standard fees, secure payment processing is provided for UPI, Net Banking, and Cards."
        ]
      },
      {
        id: "tone-studio-and-manuscript-intelligence",
        title: "Tone Studio and Manuscript Intelligence",
        paragraphs: [
          "Tone Studio: An in-app academic writing assistant designed to polish research manuscripts, abstracts, and cover letters without hallucinating content or compromising confidentiality.",
          "IMRAD Structure Parser: Structural extraction engine that analyzes research manuscripts into Introduction, Methods, Results, and Discussion sections to verify argumentative flow.",
          "Document Parser: Multi-column document reading engine that accurately extracts academic tables, equations, and citations from PDF manuscripts."
        ]
      },
      {
        id: "ai-resume-maker-terms",
        title: "AI Resume Maker concepts and record types",
        paragraphs: [
          "ATS Optimization: Structuring resume headings, job titles, dates, and bullet formats so automated Applicant Tracking Systems can parse 100% of keywords without parsing errors.",
          "Dynamic Multi-Page Flow: Automatic height calculation that distributes resume sections across A4 pages without cutting text lines in half.",
          "Vector PDF Attestation: Generating crisp, resolution-independent PDF files directly from vector geometry rather than blurry raster screenshots.",
          "CV Cloud Sharing: Secure hosting of your verified curriculum vitae via unique URLs (/cv/...) with optional password protection."
        ]
      },
      { id: "pbas-ugc-table-2", title: "PBAS and UGC Table 2 regulations", paragraphs: ["PBAS (Performance Based Appraisal System): The statutory academic evaluation and promotion framework established by the University Grants Commission under UGC Regulations 2018.", "Table 2 Methodology: The statutory scoring methodology for university and college teachers calculating Academic/Research Score. Category 1 covers research papers in peer-reviewed or UGC-CARE listed journals; Category 2 covers conferences, seminars, and invited lectures.", "CAS Stages: Stage 1 to 2 (Level 10 to 11, min 20 pts), Stage 2 to 3 (Level 11 to 12, min 50 pts), Stage 3 to 4 (Associate Professor, Level 12 to 13A, min 75 pts), Stage 4 to 5 (Professor, Level 13A to 14, min 110 pts).", "Statutory Conference Cap: UGC regulations mandate that total points claimed from conferences and invited lectures cannot exceed 10% of the minimum required score for that promotion stage.", "IQAC: Internal Quality Assurance Cell established by institutions to evaluate, verify, and stamp academic CAS dossiers before university selection committees."] },
      { id: "joint-authorship-split", title: "UGC 70/30 Joint Authorship formula", paragraphs: ["Single author: 100% of total points credited to the author.", "Two authors: 70% of total points credited to each author.", "More than two authors: First Author and Principal / Corresponding Author share 70% of points equally (35% each). Remaining co-authors share 30% of total points equally among themselves.", "Supervisor and Research Scholar joint publication: 70% of total points credited to each."] },
      { id: "scholar-import-lanes", title: "One-Click Scholar Import lanes and destinations", paragraphs: ["ORCID Sync: Live query fetching public works via official 16-digit ORCID iDs.", "Google Scholar: Instant parsing of BibTeX exports from Google Scholar author profiles.", "ResearchGate: Parsing of RIS and BibTeX exports from ResearchGate publication lists.", "DOI & arXiv Resolver: Instant metadata lookup from Crossref and arXiv APIs using persistent identifiers.", "Destinations: Research Vault stores private references and compiles PBAS scores; Universal Submission Tracker tracks external manuscripts through review, revision, and publication milestones."] },
      { id: "referral-status", title: "Referral and SVC definitions", paragraphs: ["Pending / waiting to qualify: an invitation is linked, but reward qualification is incomplete or awaiting refresh.", "Successful / rewarded: the verified-email and conference-submission requirements were met and the reward was issued once for that referred account.", "SVC: ScholarVault Credits. Referral rewards are credits, not cash or Gold access. Included plan usage is shown separately from credit balances."], links: [{ label: "Referral guide", href: "/docs/referral-program" }] },
    { id: "evidence", title: "Assessment, evidence coverage and verification", paragraphs: ["SCVS means ScholarVault Conference Verification System. Its automated assessment organizes publicly observable signals to support investigation.", "Evidence coverage describes how much relevant information could be assessed. A score and coverage answer different questions; a favorable score with limited coverage still needs investigation.", "Human expert verification is a separate status. Do not infer it from a score, a listing or an organizer's promotional claim."], links: [{ label: "Read the methodology", href: "/docs/scvs" }] },
    { id: "records", title: "Saved, submitted, registered and issued", paragraphs: ["Saved or imported: a record you keep for reference or tracking. It does not establish an official submission.", "Submitted: a record delivered through the conference submission workflow. Read its current review state and requested actions.", "Registered: a participation record for a particular edition and category. Check payment and eligibility separately.", "Issued: a credential released by an authorized workflow. Eligibility or registration alone does not guarantee issuance."] },
    { id: "people", title: "Invited, confirmed and pending", paragraphs: ["Invited means a request has been sent. Confirmed means the response has been recorded as confirmed. Pending means the record still needs resolution. A person's public visibility is a separate control."] },
    { id: "files", title: "Files and imported citations", paragraphs: ["Research Vault supports the document types offered in its upload control, including PDF, DOCX, PPTX and XLSX. Use the displayed size limit for the current workflow.", "BibTeX, RIS and CSV imports describe scholarly records; they are not full-text retrieval. Review parsed titles, dates and identifiers before saving.", "Browser-only imported records can be lost when browser storage is cleared. Private uploaded files and official submissions have different storage and workflow roles."] },
    { id: "identifiers", title: "Paper identifiers and university suggestions", paragraphs: ["DOI and arXiv links: A DOI (Digital Object Identifier) is a permanent link assigned to published journal and conference papers. An arXiv identifier is a persistent number assigned to open-access preprints. ScholarVault uses these identifiers to fill in paper details accurately so you don't have to enter them manually.", "University suggestions: When entering your affiliation or co-author institutions, suggestions from recognized global research institutions appear as you type. If your department or specific college is not listed, you can type its full name freely; suggestions are a helpful convenience, not a restrictive requirement.", "Affiliation conflict notices: Reviewers and authors associated with the same institution receive a conflict notice during peer-review assignment to preserve fairness and confidentiality."] },
    { id: "availability", title: "Feature availability", paragraphs: ["Available actions depend on your account role, edition settings, plan and release. Organizer and reviewer access require the relevant assignment.", "Roadmap descriptions and demonstrations may show future capabilities. Use the current workspace and release notes to check availability."] },
  ], related: [{ label: "Practical examples", href: "/docs/examples" }, { label: "What's new", href: "/docs/changelog" }] },
);

export const guideGroups = [
  { label: "Learn by doing", items: [{ label: "Practical examples", href: "/docs/examples" }, { label: "Terms and statuses", href: "/docs/reference" }] },
  { label: "Start here", items: [{ label: "Overview", href: "/docs" }, { label: "Quickstart path", href: "/docs/getting-started" }] },
  { label: "Discover & verify", items: [{ label: "Conference Finder", href: "/docs/conference-finder" }, { label: "SCVS methodology", href: "/docs/scvs" }] },
  { label: "Participate", items: [{ label: "Submissions", href: "/docs/submissions" }, { label: "Registrations", href: "/docs/registrations" }, { label: "Certificates", href: "/docs/certificates" }] },
  { label: "Research & workspaces", items: [{ label: "AI Resume & CV Maker", href: "/docs/ai-resume-maker" }, { label: "Research Vault", href: "/docs/research-vault" }, { label: "Academic Impact & PBAS", href: "/docs/academic-impact" }, { label: "Organizer guide", href: "/docs/organizer" }, { label: "Reviewer guide", href: "/docs/reviewer" }] },
  { label: "Account & updates", items: [{ label: "Usage", href: "/docs/usage" }, { label: "Gold Plan", href: "/docs/gold-plan" }, { label: "ScholarVault Credits", href: "/docs/scholarvault-credits" }, { label: "Profile and privacy", href: "/docs/profile" }, { label: "Billing and credits", href: "/docs/billing" }, { label: "Referral program", href: "/docs/referral-program" }, { label: "Changelog", href: "/docs/changelog" }] },
] as const;

export const changelog = changelogHistory;
