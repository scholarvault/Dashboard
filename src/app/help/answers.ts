const SAMPLE_ANSWER = { question: "What does “Sample” mean on a page?", answer: "With Demo data switched on (on this computer only), pages show invented examples, each marked Sample, so you can see how a busy account looks. Switch it off and every page shows your real account. Nothing marked Sample is ever saved." };
const TEAM_ANSWER = { question: "How fast does the team answer?", answer: "Within two working days. The answer comes by email." };

/** Quick answers for each workspace: what people in that role actually ask. */
const ANSWERS: Record<"research" | "review" | "organize", { question: string; answer: string }[]> = {
  research: [
    {question:"Where are my previous searches, papers and certificates?",answer:"Sign in with the same account. Open Conference check for earlier reports. Search for a title or certificate number to find your papers and certificates. Open Profile for your details. If a record is missing, check the sign-in email and contact Help with the record number before creating another account."},
    {question:"Can I try a research tool without using credits?",answer:"Choose See example in the tool header. The example plays automatically with fictional data. Close it with the X or Escape. Your text stays in place and nothing is submitted."},
    {question:"How do I add Research Stories?",answer:"Open Add widget on Home, find Research Stories and add it. Open a story to read it or save it for later. Use the widget menu to pin it."},
    SAMPLE_ANSWER,
    { question: "What does an Ask AI answer cost?", answer: "Standard Ask and paper search start at 1 credit. Citations cost 1–2, attached documents 2–5, Advanced and Integrity 3–5, literature reviews 5–8 and Gold Deep Research 10–25. Check the quote before sending. Free accounts receive 100 monthly plus 150 once for eligible new accounts. Gold includes 1,000 monthly. Widget explanations and built-in help answers use no credits." },
    { question: "Is Conference check a guarantee?", answer: "No. It reads public evidence and ScholarVault's own audit records, and says what it found and where. It can be wrong when a site changes or a claim needs offline confirmation. Ask for an expert review when it matters." },
    { question: "Is Integrity check a similarity score?", answer: "Not yet. Today it checks that your references resolve, flags retracted or risky sources, and points out repeated phrases inside your own draft. A pre-submission similarity check is being built; it will never be an 'AI percentage'." },
    { question: "Who can see my Research Vault and my attachments?", answer: "Only you. Files you attach in Ask AI are read on your device and only their text is sent for that answer; nothing is kept. Sending a paper to a conference is always a separate step you take." },
    { question: "How does someone check one of my certificates?", answer: "Every certificate has a number and a check page. The QR code and the link on the certificate open it; it shows who issued it, to whom, and whether it was reissued or withdrawn." },
    TEAM_ANSWER,
  ],
  review: [
    SAMPLE_ANSWER,
    { question: "Do authors ever see who I am?", answer: "No. Authors receive your comments to them, never your name. Notes you mark for the chair only go to the chair." },
    { question: "Who sees my rating of a conference?", answer: "Nobody sees yours. Researchers see only an average, and only once five or more reviewers have rated that conference. Your note goes to the ScholarVault team alone." },
    { question: "How do my reviews reach ORCID?", answer: "Turn on 'Send each review to my ORCID peer-review section' in Recognition. Each completed review is added with the conference, never the paper or its authors." },
    { question: "What if I have a conflict with a paper?", answer: "Say so at the fairness gate before the paper opens. The chair reassigns it; declaring a conflict never counts against you." },
    TEAM_ANSWER,
  ],
  organize: [
    {question:"How do I notify one person?",answer:"Open Messages, then Broadcast. Select the conference and choose Individuals. Search the account list, select the person and review the recipient before holding to send. Individuals receive an in-app notice only."},
    SAMPLE_ANSWER,
    { question: "How do I run sessions on my own video account?", answer: "Virtual Stage → Your own stage. Connect Cloudflare RealtimeKit, LiveKit or a meeting link you already use. Keys are tested first and kept encrypted; only their last four characters are shown." },
    { question: "How do researchers see whether my conference is genuine?", answer: "Conference check and Ask AI read your public site, ScholarVault's audit records and, once five reviewers have rated it, how your reviewers rate your review process. Verified organizers read as genuine." },
    { question: "Where are my conference's payments?", answer: "Inside the conference: Registrations and payments. Fees, waivers, bank wires matched to each delegate, and receipts." },
    { question: "Can reviewers rate my conference?", answer: "Yes, once they finish a review for it. Ratings are anonymous and shown only as an average of five or more, so one unhappy reviewer can't sink you, and a pattern can't hide." },
    TEAM_ANSWER,
  ],
};

export function helpAnswers(space: keyof typeof ANSWERS, demo: boolean) {
  return ANSWERS[space].filter((x) => demo || x !== SAMPLE_ANSWER);
}
