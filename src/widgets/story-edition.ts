/** Local, editor-written reading list. No remote publisher text or automatic publishing. */
export type Story = {
  id: string;
  title: string;
  category: string;
  region: string;
  topics: string[];
  source: string;
  url: string;
  cover: string;
  intro: string;
  points: string[];
  action: string;
  page?: string;
  date?: string;
  /** When ScholarVault published this piece (not the source publication date). */
  publishedAt?: string;
};

export const stories: Story[] = [
  {
    id:"publication-terms",
    category:"Publishing",
    region:"Global",
    topics:["Publishing","Research","Conferences"],
    title:"What does “with publication” actually cover?",
    source:"ScholarVault · Conference Check",
    url:"/research/venue",
    cover:"campus",
    intro:"An event can include a presentation slot, a proceedings paper or a submission to a journal. Ask which one you are buying before you pay.",
    points:[
      "Ask for the exact publisher, journal or proceedings title and a link to its review policy.",
      "Compare the offer with the publisher’s own wording. Consideration after review does not guarantee acceptance.",
      "Request a written total including taxes and separate publishing charges. Ask what happens if the paper is declined."
    ],
    action:"Before you pay · Open SCVS",
    page:"venue"
  },
  {
    id: "chip-lab",
    category: "Startups",
    region: "United States",
    topics: ["Quantum computing", "Physics", "Engineering", "Hardware", "Entrepreneurship"],
    title: "What a quantum startup can do with access to a lab",
    source: "MIT News",
    date: "7 Dec 2026",
    url: "https://news.mit.edu/2026/anharmoniq-wins-pitchnano-competition-1207",
    cover: "compute",
    intro:
      "AnharmoniQ won MIT’s PITCH.nano competition. For a young hardware company, one particularly valuable part of the prize is time on specialist equipment.",
    points: [
      "Three teams received credits for work at MIT.nano. Access to a fabrication or measurement facility can let a team test an idea before investing in equipment of its own.",
      "For a lab considering a spinout, start with the experiment a partner would need to see. Which measurement would change their decision?",
      "List the facility, instrument hours and operator support that test requires. Ask your university which of those costs an incubator can cover.",
    ],
    action: "Read the MIT report",
  },
  {
    id: "compute-india",
    category: "AI",
    region: "India",
    topics: ["AI", "Computer science", "Machine learning", "Deep learning", "Data science"],
    title: "Planning a GPU experiment with IndiaAI",
    source: "IndiaAI Compute",
    url: "https://www.compute.indiaai.gov.in/eligibilitycriteria",
    cover: "models",
    intro:
      "Before requesting compute, work out what the smallest useful experiment would cost. A pilot run can turn a rough GPU estimate into a defensible request.",
    points: [
      "Measure peak memory and elapsed time for a short run. Record the model version, batch size and number of training examples.",
      "Estimate the GPU hours for the full run, then budget separately for evaluation and failed runs. Document the assumptions behind each estimate.",
      "Check the current IndiaAI eligibility criteria for your applicant category before preparing documents. A profile match alone cannot determine eligibility.",
    ],
    action: "Check IndiaAI eligibility",
  },
  {
    id: "biology",
    category: "Research",
    region: "Global",
    topics: ["Biology", "Medicine", "Genomics", "Life sciences", "Biotechnology", "Bioinformatics"],
    title: "From a preprint to the paper you should cite",
    source: "Europe PMC",
    url: "https://www.ebi.ac.uk/training/online/courses/europepmc-quick-tour/what-is-europe-pmc/",
    cover: "lab",
    intro:
      "A preprint and the published paper may describe the same experiment differently. Before quoting a result, trace the version that actually supports it.",
    points: [
      "Search the exact title and first author. Keep the identifiers for the preprint and journal article together.",
      "Compare sample size, exclusions and the main outcome across versions. If a figure changed, revisit any sentence that relies on it.",
      "Cite the version you consulted. When only a preprint is available, label it and record its version date.",
    ],
    action: "Check references",
    page: "cite",
  },
  {
    id: "grant-in",
    category: "Funding",
    region: "India",
    topics: ["Faculty", "Professor", "Research fellow", "Postdoc", "Principal investigator"],
    title: "Three questions to ask before drafting an ANRF proposal",
    source: "ANRF",
    url: "https://anrf.gov.in/",
    cover: "campus",
    intro: "A strong project still needs the right funding call. Use the latest official notice to check the practical constraints first.",
    points: [
      "Who can lead the proposal? Check the appointment type, institution requirements and any career-stage window.",
      "Which costs are eligible? Separate equipment, personnel and access to shared facilities, then compare them with the call’s budget rules.",
      "When does your institution need to endorse the submission? Work backwards from that date and check for amendments before submitting.",
    ],
    action: "Explore ANRF calls",
  },
  {
    id: "retractions",
    category: "Integrity",
    region: "Global",
    topics: ["Research integrity", "Publishing", "Faculty", "PhD"],
    title: "A paper in your bibliography was retracted. What now?",
    source: "Crossref",
    url: "https://www.crossref.org/documentation/retrieve-metadata/retraction-watch/",
    cover: "library",
    intro:
      "The first question is which claim in your manuscript depends on the affected paper. A citation audit can identify a record for review. The reasoning still needs a human reader.",
    points: [
      "Match the DOI to the notice and read the publisher’s explanation. Distinguish a correction from a retraction or an expression of concern.",
      "Locate every place where you cite the work. A methods reference and a claim supported solely by that study call for different responses.",
      "Find independent evidence, revise the claim or explain why the retracted article remains relevant. Keep a record of the decision for co-authors.",
    ],
    action: "Run a citation audit",
    page: "cite",
  },
  {
    id: "startup-india",
    category: "Startups",
    region: "India",
    topics: ["Innovation", "Startups", "Business", "Engineering"],
    title: "Could your research become a first prototype?",
    source: "Startup India",
    url: "https://www.startupindia.gov.in/",
    cover: "venture",
    intro: "A promising paper can become a useful prototype when a team can name the user, the problem and a measurable test.",
    points: [
      "Interview someone who experiences the problem today. What do they use now, and what would convince them to try your idea?",
      "Choose one result to demonstrate. Cost per sample, analysis time or energy per inference can make a first trial easier to evaluate.",
      "Discuss ownership with your institution before publishing implementation details. Explore current programmes and eligibility on Startup India.",
    ],
    action: "Explore Startup India",
  },
  {
    id: "us-funding",
    category: "Funding",
    region: "United States",
    topics: ["Faculty", "Professor", "Medicine", "Biology", "Health"],
    title: "Narrow the NIH funding search before writing",
    source: "NIH",
    url: "https://www.grants.nih.gov/funding/explore-nih-opportunities",
    cover: "research",
    intro:
      "Start with a short list of suitable funding opportunities. A strong title match can still hide restrictions on the applicant or study design.",
    points: [
      "Use the NIH funding guide to identify search filters for your project.",
      "Read the full notice and check participating institutes, allowable activities and eligibility.",
      "Save the opportunity number and most recent amendment. Check internal deadlines with your grants office.",
    ],
    action: "Explore NIH opportunities",
  },
  {
    id: "ai-versions",
    category: "AI",
    region: "Global",
    topics: ["AI", "Language models", "Computer science", "NLP", "Data science"],
    title: "A model changed mid-study. Can you reproduce the results?",
    source: "OpenAI release notes",
    url: "https://help.openai.com/en/articles/9624314-model-release-notes",
    cover: "code",
    intro: "A familiar model name can span several releases. Keep enough detail to explain which system generated each result.",
    points: [
      "Record the provider, model identifier, date, prompts and sampling settings along with the evaluation data version.",
      "After an update, rerun a fixed subset of your evaluation and compare errors by category.",
      "Describe any change in the methods section. Separate the model’s release notes from changes you actually measured.",
    ],
    action: "Read release notes",
  },
];
