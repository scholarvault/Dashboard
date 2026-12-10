# Later 02: Vault imports and Google Drive, for real

Status: **waiting** for real data. Built so far: the Import papers sheet
(`src/app/research/VaultImport.tsx`, `records.ts`). DOI, arXiv and ORCID
lookups are real; kept records stay in this browser (`sv:vault-records:v1`).

When real data is on:

1. Save kept records through the Worker, the way production's
   `/api/academic/publications` does (dedupe by DOI, then title).
2. Google Drive: Google's own picker (production: `GoogleDriveModal.tsx`
   loads `apis.google.com/js/api.js` and Google Identity Services). Needs a
   Google OAuth client for this app. Only the files picked are read.
3. Replace the "This browser" tags with the real source.
