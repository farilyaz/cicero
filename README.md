# Cicero

Cicero audits a company from its own documents. Pick a standard, upload policies, records and question sheets, and a team of AI agents checks every requirement, cites its evidence and writes a PDF report.

## Host it on Vercel

1. Import this repository as a Vercel project.
2. Under **Storage**, create a **private** Blob store and connect it to the project.
3. Under **Settings > Environment Variables**, add `OPENAI_API_KEY`.
4. Redeploy. The app's Settings page shows whether each part is ready.

| Variable | Needed | Purpose |
| --- | --- | --- |
| `OPENAI_API_KEY` | Yes | Pays for the AI calls |
| `BLOB_READ_WRITE_TOKEN` | Yes | Set by Vercel when the store is connected |
| `CICERO_MODEL` | No | Defaults to `gpt-6-luna` |
| `CICERO_MONTHLY_LIMIT` | No | US dollars of AI use per calendar month for the whole site. Defaults to 10 |
| `CICERO_STORAGE_LIMIT` | No | Storage writes allowed in 30 days, and five times as many reads. Defaults to 2000, Vercel's free allowance. Set it to `none` on a paid plan |

## Run it on a computer

1. Install Node.js 22.13 or later from https://nodejs.org.
2. In a terminal, go to this folder and install what Cicero needs. This is done once:

   ```bash
   npm install
   ```
3. Copy the file `.env.example`, name the copy `.env.local`, and put your OpenAI key after `OPENAI_API_KEY=`. Git ignores this file, so the key is never uploaded.
4. Start Cicero, and keep the terminal open while you use it:

   ```bash
   npm run dev
   ```
5. Open http://localhost:4310. **Settings > Test key** shows whether the key works.

Audits are saved in the `data` folder, and other computers can't open the site. To bring an audit over from the hosted site, use **Download a copy** on its Report tab there, then **Restore from a copy** on the New audit page here.

## What it covers

ISO/IEC 27001:2022 (118 requirements, including all 93 Annex A controls), SOC 2, ISO 9001, ISO 14001, ISO 45001, ISO 22301, HIPAA, GDPR, and custom audits built from your own Excel questions. Requirement questions are paraphrased. Use a licensed copy of each standard for the official wording.

## How an audit runs

| Step | Agent | Work |
| --- | --- | --- |
| 1 | Document reader | Classifies each file and fills in company details (scans are transcribed on upload) |
| 2 | Control auditors | Judge requirements in parallel against the documents |
| 3 | Second reviewer | Grades every requirement again without seeing the first grade. Where the two disagree, a third look at both arguments settles it |
| 4 | Questionnaire agent | Answers uploaded question sheets and checks answers already given |
| 5 | Lead auditor | Writes the conclusion |

Three rules are enforced in code, not left to the model:

- Every quote must appear in an uploaded file. A pass or nonconformity with no verified quote becomes "Not evidenced".
- The recommendation follows from the counts of findings.
- Results changed by a person are never overwritten by a rerun.

## Limits

- Cicero prepares and pre-assesses. ISO certificates come from accredited certification bodies, and SOC 2 reports from licensed CPA firms.
- It sees only what is uploaded. It cannot interview staff or inspect a site.
- **There is no login.** Anyone with the address can see, change and delete every audit and spend the OpenAI credit. Set a spending limit on the OpenAI account.
- Vercel's free plan allows 2,000 Blob writes a month, and going over locks Blob for 30 days. A file uses 2 and a run about 20, so an audit with 10 files uses roughly 40. Cicero keeps its own tally, shown under Settings, and pauses new audits, files and runs at 85%. The tally is close but not exact.
- PDF reports support Latin characters only.
- Spending is counted from OpenAI's token reports, and new work stops once the monthly limit is reached. Calls already under way finish, so the total can end slightly above it.

## Data

Uploaded files are read and dropped. Their text and the audit results are kept in the private Blob store until the audit is deleted. Files over 4 MB pass through that store on the way in, are deleted once read, and expire within two days if that fails. Text needed for each check goes to OpenAI with response storage turned off.

## Running again

**Check gaps only** keeps results that already passed and checks the rest against the current files. A failure that a document proved stays until new evidence clears it. **Check everything** starts over. Results a person changed are kept either way.

## Still needed

After a run, the Documents tab lists what the company has yet to send, grouped by document, with the requirements each one would settle. It downloads as an Excel sheet to send to them.

## Following up

Each open requirement can have an owner and a due date, and be marked as fixed. That never changes its result: upload the proof and check the gaps to confirm it. Owners and dates appear in the PDF register and the Excel sheet.

## Keeping a copy

The Report tab can download a whole audit as one `.cicero` file, including the text of its documents. The New audit page restores it as a new audit. Copies are limited to 4 MB compressed.

## How it stays running

A Vercel function can work for 300 seconds. An audit works in slices: each slice claims the audit, saves progress every 15 seconds, stops early and calls the next one. If a slice is cut off, opening the audit page restarts it.

## Development

```bash
npm test            # pipeline tests against a local stand-in for the OpenAI API
npm run test:web    # builds the site and uses every route, the PDF and the downloads
npm run score       # grades a made-up company (gdpr or soc2) against an answer key; needs SITE, spends a few cents
npm run typecheck
npm run demo-files  # sample documents for a made-up company
npm run mock-openai # the stand-in on port 4320; set OPENAI_BASE_URL to use it
```

`lib/frameworks` holds the requirements, `lib/agents.ts` the pipeline, `lib/assistant.ts` the side panel's tools and `lib/report.tsx` the PDF.
