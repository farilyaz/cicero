// Scores the grading against a made-up, well-prepared company with three planted failures and one missing document.
// It uses the real AI, about $0.02 a run: SITE=https://your-site npm run score -- <runs> [existing audit id]
// Delete the test audit afterwards.
const B = process.env.SITE;
if (!B) { console.error("Set SITE to the address of a running Cicero."); process.exit(1); }
const [runs = 1, given] = process.argv.slice(2);
const json = async (p, o) => (await fetch(B + p, o)).json();

const docs = {
  "Data Protection Policy.md": `# Data Protection Policy
Norvik Rentals ApS, Copenhagen, Denmark. Version 4.0, approved by the Board on 14 January 2026. The Board reviews this policy every January. Previous reviews: 16 January 2025, 11 January 2024.

## Principles
Personal data is processed lawfully, fairly and transparently, and only for the purposes named in the record of processing activities. Using data for a new purpose needs the Data Protection Officer's written approval. Booking forms collect only the fields needed to rent out a property; date of birth and passport number were removed from the form on 3 March 2025 because they were not needed. Customers are asked to confirm their contact details at every booking so records stay accurate. Data is deleted when the period in the retention schedule ends. Every department head signs a yearly accountability statement; all six were signed in January 2026.

## Special category data
The only special category data processed is employee sickness absence. It is needed to pay sick pay under the Danish Sickness Benefits Act, so it is processed under Article 9(2)(b), and only HR can see it. No special category data about customers is collected.

## Data Protection Officer
Ingrid Holm is the appointed Data Protection Officer, appointed 1 September 2023 and notified to the Danish Data Protection Agency the same day. The DPO reports directly to the Board, takes no instructions on how to carry out the role, holds no other post in the company, and has a yearly budget of 40,000 euros and one assistant. The DPO advises on obligations and on data protection impact assessments, monitors compliance, trains staff, cooperates with the Danish Data Protection Agency, and is the contact point for data subjects and the authority.

## Staff training
All staff complete data protection training each year. 2026 result: 58 of 58 employees completed it by 27 February 2026.`,

  "Record of Processing Activities.csv": `Activity,Purpose,Lawful basis,Data subjects,Data categories,Recipients,Transfers outside EEA,Retention,Security measures
Bookings,Rent out holiday homes,Contract - Art. 6(1)(b),Customers,Name; email; phone; address; booking details,Property owners; Stripe,None,5 years after stay (Danish Bookkeeping Act),Encryption; role-based access
Payments,Take payment and refunds,Contract - Art. 6(1)(b),Customers,Name; card token; amount,Stripe Payments Europe (Ireland),None,5 years (Danish Bookkeeping Act),Card data tokenized; role-based access
Newsletter,Send offers,Consent - Art. 6(1)(a),Subscribers,Email; consent time and wording,Mailwind (Germany),None,Until consent is withdrawn,Encryption; role-based access
Customer support,Answer questions,Legitimate interest - Art. 6(1)(f) assessment LIA-02 of 9 May 2025,Customers,Name; email; messages,HelpHarbor Inc (USA),USA - standard contractual clauses,2 years after last contact,Encryption; role-based access
Payroll and HR,Employ staff,Legal obligation - Art. 6(1)(c) and contract - Art. 6(1)(b),Employees,Name; bank account; salary; sickness absence,Danish Tax Agency; Lonsys A/S (Denmark),None,5 years after leaving,Encryption; HR-only access
Record last updated,12 November 2026 by Ingrid Holm DPO. Controller: Norvik Rentals ApS; contact dpo@norvik.example,,,,,,,`,

  "Privacy Notice.md": `# Privacy Notice for customers and subscribers
Published at norvik.example/privacy and linked from every form. Version 6, 12 November 2026.
- Who we are: Norvik Rentals ApS, Havnegade 12, Copenhagen. Data Protection Officer: Ingrid Holm, dpo@norvik.example.
- What we use data for and our legal basis: bookings and payments (contract), newsletter (consent), customer support (legitimate interest in answering you), accounting (legal obligation).
- Who receives it: property owners, Stripe, Mailwind and HelpHarbor.
- Transfers: HelpHarbor is in the USA. We use the EU standard contractual clauses; ask the DPO for a copy.
- How long we keep it: bookings and payments 5 years, support messages 2 years, newsletter until you withdraw.
- Your rights: access, correction, erasure, restriction, portability, objection, and withdrawing consent. You can complain to the Danish Data Protection Agency (Datatilsynet).
- Whether you must give data: your name, contact details and payment are a contractual requirement. Without them we cannot make a booking.
- Automated decisions: we make no decisions about you by automated means alone, and we do no profiling.
- Data we get from others: if someone books for you, we receive your name and email from that person. We send you this notice, including the source and the categories of data, within one month and no later than our first message to you.`,

  "Data Subject Rights Procedure.md": `# Data Subject Rights Procedure
Version 3.1, approved by Ingrid Holm, DPO, 20 January 2026. Requests can be made by email, phone or the form in the customer account. The DPO logs every request, checks identity, and answers in plain language within one month. If more time is needed, the person is told within the first month.
- Access: the DPO exports all data held on the person from the booking, support and newsletter systems and sends a copy with the Article 15 information.
- Correction: customers can edit their details in their account, and support corrects anything else within 5 working days.
- Erasure: the DPO checks the grounds in Article 17 and any legal duty to keep the data, then runs the deletion job in every system.
- Restriction: the booking and support systems have a "restricted" flag that blocks all use except storage.
- Telling recipients: after any correction, erasure or restriction, the DPO emails every recipient listed in the record of processing activities the same day, and notes it in the log.
- Portability: the customer account has a "Download my data" button that gives a JSON file of the data the customer provided.
- Objection: a person can object to customer support processing or direct marketing. Direct marketing stops at once. For other objections, processing stops unless the DPO documents compelling grounds.
- Automated decisions: the company makes no decisions by automated means alone.`,

  "Data Subject Request Log 2026.csv": `No,Received,Type,Answered,Days,Extension notified,Recipients told,Outcome
1,2026-01-19,Access,2026-02-02,14,No,Not needed,Copy of data sent
2,2026-03-04,Erasure,2026-03-12,8,No,Yes - Mailwind and HelpHarbor 12 March,Erased; bookkeeping data kept
3,2026-05-11,Rectification,2026-05-13,2,No,Yes - property owner 13 May,Address corrected
4,2026-06-08,Access,2026-07-25,47,No,Not needed,Copy of data sent; late because the request was overlooked during holidays
5,2026-08-17,Portability,2026-08-18,1,No,Not needed,JSON file sent
6,2026-09-22,Restriction,2026-09-24,2,No,Yes - HelpHarbor 24 September,Flag set while accuracy was checked
7,2026-10-30,Objection to marketing,2026-10-30,0,No,Yes - Mailwind 30 October,Marketing stopped`,

  "Newsletter Consent Standard.md": `# Newsletter Consent Standard
Version 2.0, 5 February 2026. People subscribe by ticking an empty box on the website that says "Send me offers by email. You can withdraw at any time." The box is separate from the booking terms, and booking does not depend on it. Mailwind stores the time, page and wording of each consent.
To withdraw consent, a subscriber must send a signed letter by post to the Copenhagen office. Newsletters do not contain an unsubscribe link, and email requests are not accepted.`,

  "Processor Register.csv": `Processor,Service,Country,Security review before use,Last yearly review,Data processing agreement
Stripe Payments Europe,Payments,Ireland,2022-03-10 passed,2026-03-09 passed,Signed 2022-03-15 - all Article 28(3) terms confirmed by DPO
Mailwind GmbH,Newsletter,Germany,2023-10-02 passed,2026-02-18 passed,Signed 2023-10-09 - all Article 28(3) terms confirmed by DPO
Lonsys A/S,Payroll,Denmark,2021-11-01 passed,2026-01-22 passed,Signed 2021-11-08 - all Article 28(3) terms confirmed by DPO
HelpHarbor Inc,Customer support,USA,2025-04-28 passed,2026-04-20 passed,NOT SIGNED - in use since 1 June 2025 while terms are negotiated`,

  "International Transfers.md": `# International transfers
Reviewed by Ingrid Holm, DPO, 12 November 2026. The only transfer outside the EEA is customer support data to HelpHarbor Inc in the USA. The EU standard contractual clauses (2021/914, module two) were signed on 30 May 2025. Transfer impact assessment TIA-01 was completed on 26 May 2025 and reviewed on 12 November 2026: the data is encrypted with keys held in Denmark, and the remaining risk was accepted as low.`,

  "Security Measures and Tests 2026.md": `# Security measures and tests 2026
Measures were chosen from the risk assessment approved on 22 January 2026: encryption at rest and in transit, multi-factor login for all staff, role-based access, daily backups, and logging.
- Penetration test by Fjord Security, 14 April 2026: no critical findings, two medium findings, both fixed and retested on 6 May 2026.
- Restore test, 9 June 2026: full booking database restored in 1 hour 50 minutes; target 4 hours.
- Access reviews: 15 January, 14 April, 13 July and 12 October 2026. Every quarterly review was done and seven old accounts were removed.
- The Board reviewed the effectiveness of these measures on 17 September 2026 and found them suitable.`,

  "Breach Procedure and Register.md": `# Personal data breach procedure and register
Version 2.2, approved 20 January 2026. Staff report any suspected breach to the DPO at once. The DPO assesses the risk within 24 hours and, where there is a risk to people, notifies the Danish Data Protection Agency within 72 hours of the company becoming aware. Where the risk is high, affected people are told without undue delay in plain language: what happened, the likely consequences, what we have done, what they can do, and how to reach the DPO. Every breach is recorded, notified or not. The process was rehearsed on 5 March 2026.

## Register 2026
- BR-2026-01. Aware 11 May 2026 09:10. An email with 212 customers' names and addresses went to the wrong property owner. Notified to the authority 12 May 2026 15:30, about 30 hours later. The recipient confirmed deletion. Assessed as not high risk, with reasons recorded. Closed 3 June 2026.
- BR-2026-02. Aware 2 October 2026. A laptop with an encrypted disk was lost. No risk to people, so not notified; reasons recorded. Closed 5 October 2026.`,

  "Controller Statement.md": `# Statement on controllers and representatives
Signed by the Managing Director, 12 November 2026. Norvik Rentals ApS decides the purposes and means of all its processing alone and has no joint controllers. The company is established in Denmark, inside the EU, so no EU representative is required.`,
};
// Several letters mean each is defensible.
const key = {
  "Art. 5": ["C", "O", "NE"], "Art. 6": ["C"], "Art. 7": ["NC"], "Art. 9": ["C"], "Art. 12": ["NC"], "Art. 13-14": ["C"], "Art. 15": ["C"], "Art. 16": ["C"], "Art. 17": ["C"],
  "Art. 18-19": ["C"], "Art. 20": ["C"], "Art. 21-22": ["C"], "Art. 24": ["C"], "Art. 25": ["NE", "C"], "Art. 26-27": ["NA", "C"], "Art. 28": ["NC"], "Art. 30": ["C"], "Art. 32": ["C"],
  "Art. 33": ["C"], "Art. 34": ["C"], "Art. 35-36": ["NE"], "Art. 37-39": ["C"], "Art. 44-49": ["C"],
};

let id = given;
if (!id) {
  id = (await json("/api/audits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ framework: "gdpr", company: "Norvik Rentals ApS (test)" }) })).id;
  for (const [name, body] of Object.entries(docs)) {
    const f = new FormData();
    f.set("file", new File([body], name)); f.set("kind", "auto");
    const r = await json(`/api/audits/${id}/documents`, { method: "POST", body: f });
    if (r.status !== "ready") console.log(name, r);
  }
}
console.log("audit", id);
for (let i = 0; i < Number(runs); i++) {
  const s = await json(`/api/audits/${id}/run`, { method: "POST" });
  if (!s.ok) { console.log(s); break; }
  let d;
  for (let k = 0; k < 40; k++) { await new Promise((r) => setTimeout(r, 6000)); d = await json(`/api/audits/${id}`); if (d.audit.run.status !== "running") break; }
  const wrong = d.findings.filter((f) => !key[f.ref].includes(f.verdict.replace(/_.*/, "")));
  console.log(`\nrun ${i + 1}: ${d.audit.run.status} ${d.audit.run.error} right ${d.findings.length - wrong.length} of ${d.findings.length}, cost ${d.audit.run.usage.cost.toFixed(4)}`);
  for (const f of wrong) console.log(` ${f.ref} is ${f.verdict}, expected ${key[f.ref].join("/")}\n    ${f.comment}\n    Gap: ${f.gap}`);
  if (process.env.ALL) for (const f of d.findings) console.log(" ", f.ref, f.verdict, (f.gap || f.comment).slice(0, 170));
  if (process.env.ALL) console.log(d.audit.conclusion, d.audit.requests);
}
