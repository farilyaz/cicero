# Cicero

Cicero audits a company from its own documents. Pick a standard, upload policies, records and question sheets, and a team of AI agents checks every requirement, cites its evidence and writes a PDF report.

## Run it

Needs Node.js 22.13 or later.

```bash
npm install
npm run dev
```

Open http://localhost:4310, go to **Settings** and paste an OpenAI API key. You can put it in `.env.local` instead (see `.env.example`).

## What it covers

ISO/IEC 27001:2022 (118 requirements, including all 93 Annex A controls), SOC 2, ISO 9001, ISO 14001, ISO 45001, ISO 22301, HIPAA, GDPR, and custom audits built from your own Excel questions. Requirement questions are paraphrased. Use a licensed copy of each standard for the official wording.

## How an audit runs

| Step | Agent | Work |
| --- | --- | --- |
| 1 | Document reader | Classifies each file, transcribes scans, fills in company details |
| 2 | Control auditors | Judge requirements in parallel against the documents |
| 3 | Second reviewer | Re-examines every nonconformity and every gap in evidence |
| 4 | Questionnaire agent | Answers uploaded question sheets and checks answers already given |
| 5 | Lead auditor | Writes the conclusion |

Three rules are enforced in code, not left to the model:

- Every quote must appear in an uploaded file. A pass or nonconformity with no verified quote becomes "Not evidenced".
- The recommendation follows from the counts of findings.
- Results changed by a person are never overwritten by a rerun.

## Limits

- Cicero prepares and pre-assesses. ISO certificates come from accredited certification bodies, and SOC 2 reports from licensed CPA firms.
- It sees only what is uploaded. It cannot interview staff or inspect a site.
- There is no login. It listens on this computer only. Add authentication before hosting it anywhere.
- Audits run inside the server process. After a restart, press **Continue audit**.
- PDF reports support Latin characters only.

## Data

Audits, files and a key saved in Settings live in `./data`, which git ignores. Text needed for each check goes to OpenAI with response storage turned off.

## Development

```bash
npm test            # pipeline tests against a local stand-in for the OpenAI API
npm run typecheck
npm run demo-files  # sample documents for a made-up company
npm run mock-openai # the stand-in on port 4320; set OPENAI_BASE_URL to use it
```

`lib/frameworks` holds the requirements, `lib/agents.ts` the pipeline, `lib/assistant.ts` the side panel's tools and `lib/report.tsx` the PDF.
