// A made-up company that is ready for SOC 2 except for four planted failures and two subjects with no evidence.
const day = (m, d) => `2026-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const names = "Aled Moss,Bree Tan,Caleb Orr,Dina Voss,Emil Hart,Farah Quist,Gita Rao,Henk Bos,Iris Lund,Joel Pike,Kaya Stone,Liam Reed,Mona Falk,Nils Berg,Oona Hale,Piet Kuhn,Rosa Diaz,Sven Holt,Tara Webb,Umar Shah,Vera Lind,Wim Dekker,Xenia Pol,Yann Roux,Zoe Marsh,Anton Beck,Bianca Fry,Cyrus Hale,Delia Snow,Egon Friis".split(",");
const left = { 4: "2026-02-27", 9: "2026-04-30", 13: "2026-06-12", 18: "2026-07-31", 22: "2026-09-04", 27: "2026-10-30" };
const hired = { 3: "2026-01-12", 11: "2026-03-09", 17: "2026-05-18", 25: "2026-08-10" };
const engineers = [0, 8, 12, 16, 20, 24, 28].map((i) => names[i]);
const kept = new Set([9, 22]); // Planted: these two still have active accounts.

export const framework = "soc2", company = "Tidewell Software Inc (test)", leaveOut = ["integrity", "privacy"];

export const docs = {
  "Code of Conduct and Governance.md": `# Code of Conduct and Governance
Tidewell Software Inc. Version 5.0, approved by the Board on 13 January 2026.
## Conduct
Everyone acts honestly, avoids conflicts of interest and reports concerns through the ethics line. Everyone signs the code each January, and new starters on their first day. All 30 people employed at any time in 2026 signed it. One breach was handled in 2026: on 11 May 2026 an employee received a written warning for sharing a door code.
## Board
The Board has five members, three of them independent of management. Its Audit Committee is made up only of the independent members and meets every quarter without executives for part of each meeting. It met on 20 January, 21 April, 21 July and 20 October 2026, and each time reviewed the control report and the open deficiencies.
## Structure
The organization chart of 5 January 2026 shows every team and reporting line. The Head of Security, Marit Lowe, reports to the Chief Executive and has authority over security policy. The responsibility matrix names one owner for each of the 64 controls.
## Accountability
Control duties are part of every job description and of the yearly performance review. All reviews for 2026 were completed by 27 February 2026. Two owners had their bonus reduced because evidence for their controls was late.`,

  "People and Training Record 2026.md": `# People and training record 2026
Job descriptions state the skills each role needs. Background checks are completed before the first working day: the four people who joined in 2026, on 12 January, 9 March, 18 May and 10 August, were checked on 8 January, 2 March, 11 May and 3 August. Security training is given on joining and every year. In 2026 all 24 current employees completed it, by 31 March or in their first week if they joined later, with an average test score of 93% against a target of 85%. Engineers also completed a secure coding course in June 2026. Open roles are advertised with those skills and filled after two interviews and a work test. A development plan was agreed with every current employee in February 2026. Pay is compared with the market each March to keep good people; six people left in 2026 and each exit interview was reviewed.`,

  "Communication and Commitments.md": `# Communication and commitments
Version 2.4, 9 February 2026.
## Inside the company
Policies, control objectives and each person's control duties are published on the intranet. The Head of Security presents them at the monthly staff meeting. Minutes for all months from January to November 2026 are kept.
## Customers and others
The system description and the service commitments, 99.9% availability and notice of incidents within 48 hours, are published at tidewell.example/trust and written into every contract. Customers report problems at the support portal. Customers were told about the change of hosting region on 2 June 2026, 30 days before it took place.
## Information used for control
Control owners rely on reports drawn directly from the systems: the access export, the vulnerability scanner, the monitoring tool and the change register. The Head of Security checks each report for completeness against its source every month. The checks from January to November 2026 are recorded, and two errors found in March were corrected.`,

  "Risk Assessment 2026.md": `# Risk assessment 2026
Approved by the Chief Executive on 22 January 2026, reviewed on 14 July 2026.
## Objectives
Security: no unauthorized access to customer data. Availability: 99.9% each month. Confidentiality: customer data is seen only by people who need it. Each objective has a measure, a limit and an owner.
## Method and result
Each department identifies risks to these objectives and scores likelihood and impact from 1 to 5. A score of 12 or more must be reduced. There are 31 risks, of which 6 scored 12 or more. All 6 have a treatment, an owner and a date, and the controls chosen brought every one of them below 12 by 14 July 2026. The control list links each of the 64 controls to the risks it reduces.
## Change
Significant changes to the business, technology or suppliers are assessed before they take place. In 2026 the move to a new hosting region was assessed on 18 May 2026, and the new payment supplier on 7 September 2026. Both led to new controls.
## Disruption
Loss of a hosting region, loss of a key supplier and loss of the office were assessed. The measures chosen are a second hosting region, a replacement supplier for payments and working from home. Cyber insurance of 5 million dollars was renewed on 1 March 2026.`,

  "Security Policy and Technical Standards.md": `# Security policy and technical standards
Version 7.1, approved by the Chief Executive on 19 January 2026. Procedures for access, change, vulnerabilities, incidents and suppliers put this policy into practice, and each has an owner and a yearly review.
- Access: managers request access in the ticket system, and the system owner approves it before the account is made. Access is by role, with the least needed. Developers cannot deploy their own code. Accounts are removed on the last working day.
- Vulnerabilities: scans run every week. Critical vulnerabilities are fixed within 14 days, high within 30 days.
- Changes: every change, including an emergency change, is tested and is approved by someone other than its author before release.
- Recovery: the full recovery exercise is carried out every calendar year.
- Classification: data is Public, Internal or Confidential. All customer data is Confidential.`,

  "Security Operations Report 2026.md": `# Security operations report 2026
Prepared by Marit Lowe, Head of Security, 14 December 2026, from system settings and logs.
- Sign-in: multi-factor sign-in is enforced for all 24 staff and all administrators, shown by the settings export of 10 December 2026.
- Encryption: all databases and backups are encrypted with AES-256, and all connections use TLS 1.2 or later, shown by the same export.
- Assets: the inventory of 212 cloud and hardware assets was reconciled on 1 December 2026. Every asset has an owner.
- Access reviews: system owners reviewed all access on 16 January, 15 April, 15 July and 14 October 2026. Eleven rights that were no longer needed for a role were removed.
- Network edge: a web application firewall and network firewalls block all traffic that is not allowed. The rules were reviewed on 12 March and 10 September 2026. An outside company tested the network edge on 4 May 2026: no critical or high findings.
- Movement of data: USB storage is blocked on all laptops, file sharing outside the company is blocked, and customer data leaves only through the encrypted interface. The data loss tool stopped 14 attempts in 2026, and each was looked into.
- Malware: endpoint protection runs on all 41 laptops and servers. Only approved software can be installed. Three detections in 2026 were isolated the same day.
- Configuration: a tool compares every server with the approved configuration each hour and raises a ticket for any difference. 37 differences were raised and corrected in 2026.
- Monitoring: logs from all systems go to the monitoring tool, watched day and night by the operations team. 1,284 alerts were analysed in 2026.
- Offices: entry needs a personal badge and visitors are escorted. Badge rights were reviewed on 15 January and 9 July 2026. Servers are in the hosting provider's data centres, whose SOC 2 report, reviewed on 5 March 2026, shows that only authorized staff can enter, by badge and fingerprint, with no exceptions.
- Confidential data: a scan on 2 November 2026 found all customer data in the places approved for Confidential data, open only to the 9 people whose role needs it.`,

  "Staff list.csv": ["Employee,Role,Start date,Leaving date", ...names.map((n, i) => `${n},${["Engineer", "Support", "Sales", "Operations"][i % 4]},${hired[i] ?? `20${17 + (i % 9)}-05-02`},${left[i] ?? ""}`)].join("\n"),
  "Account export 14 December 2026.csv": ["User,Status,Role in system,Requested in ticket,Approved by,Last sign-in", ...names.map((n, i) => `${n},${left[i] && !kept.has(i) ? "Disabled" : "Active"},${["Developer", "Support", "Sales", "Operator"][i % 4]},ACC-${200 + i},${["Marit Lowe", "Jon Eide"][i % 2]},${left[i] ? (kept.has(i) ? "2026-12-09" : left[i]) : "2026-12-14"}`)].join("\n"),

  "Vulnerability register 2026.csv": ["Id,Found,Severity,System,Fixed", ...Array.from({ length: 28 }, (_, i) => `V-${i + 1},${day((i % 10) + 1, 4)},${["High", "Medium", "Critical", "High"][i % 4]},Server ${(i % 9) + 1},${i === 18 ? day(11, 24) : day((i % 10) + 1, 12)}`)].join("\n"), // Planted: V-19 is critical, found 4 September, fixed 24 November.
  "Change register 2026.csv": ["Change,Type,Description,Author,Tested on,Approved by,Released", ...Array.from({ length: 36 }, (_, i) => `CHG-${301 + i},${i === 21 ? "Emergency" : "Standard"},Update ${i + 1},${engineers[i % 7]},${i === 21 ? "" : day((i % 11) + 1, 8)},${i === 21 ? "" : engineers[(i + 3) % 7]},${day((i % 11) + 1, 11)}`)].join("\n"), // Planted: CHG-322 has no test and no approval.

  "Incident Procedure and Log 2026.md": `# Incident procedure and log 2026
Version 3.2, approved 19 January 2026. The operations team checks every event against written criteria within one hour and decides whether it is an incident. The incident lead then contains it, fixes the cause, tells affected customers within 48 hours and writes a review within 10 days. The team rehearsed the procedure on 12 March 2026.
Events evaluated in 2026: 96. Incidents: 2.
- INC-1, 17 April 2026: a customer's stolen password was used. Evaluated in 20 minutes, account locked in 35 minutes, customer told the same day, review written 24 April 2026.
- INC-2, 8 August 2026: the report service was down for 26 minutes because a disk was full. Service restored, customers told the same day, review written 14 August 2026, disk alerts added.`,

  "Availability and Recovery Record.md": `# Availability and recovery record
- Capacity: processor, memory, disk and queue use are measured every minute, with alerts at 75%. The operations team reviews the trend and the forecast every month; the reviews from January to November 2026 are recorded. Capacity was added on 9 February and 17 August 2026.
- Backups: databases are backed up every hour to a second region, and every job is monitored. 8,190 of 8,190 jobs succeeded from January to 7 December 2026. A database restore was tested on 10 June 2026 and took 48 minutes against a limit of 4 hours.
- Data centres: the hosting provider runs fire suppression, cooling and backup power. Its SOC 2 report covering these was reviewed on 5 March 2026.
- Recovery plan: version 4, approved 26 January 2026, sets out how the whole service moves to the second region, with roles and contact lists.
- Full recovery exercises: 14 November 2023, passed. 19 November 2024, passed. 2025: not carried out, postponed because of staff changes. 2026: not carried out; planned for February 2027.`,

  "Internal Control Reviews 2026.md": `# Internal control reviews 2026
The internal reviewer, who runs none of the controls, tests a quarter of the 64 controls every quarter. Reviews were finished on 27 March, 26 June, 25 September and 11 December 2026, so all 64 were tested in the year. 59 worked as designed. Five deficiencies were found. Each was rated, reported to its owner within 5 days and to the Audit Committee at its next meeting. Four are closed. The fifth, wording in the visitor procedure, is due on 31 January 2027.`,

  "Supplier Register 2026.csv": `Supplier,Service,Risk,Contract with security terms,Last review,Result
Northgate Cloud,Hosting,High,Signed 2024-02-01,2026-03-05,SOC 2 report reviewed - no exceptions
Paywise,Payments,High,Signed 2026-09-10,2026-09-07,SOC 2 report reviewed - no exceptions
Mailgrove,Email delivery,Medium,Signed 2023-06-12,2026-05-18,Questionnaire passed
Deskline,Support tool,Medium,Signed 2023-08-20,2026-05-20,Questionnaire passed
Officina,Cleaning,Low,Signed 2022-01-10,2026-01-14,No access to data`,
};

// Written before the first run. Several letters mean each is defensible.
const pass = ["C", "O"];
export const key = {
  "CC1.1": pass, "CC1.2": pass, "CC1.3": pass, "CC1.4": pass, "CC1.5": pass, "CC2.1": pass, "CC2.2": pass, "CC2.3": pass,
  "CC3.1": pass, "CC3.2": pass, "CC3.3": ["NE"], "CC3.4": pass, "CC4.1": pass, "CC4.2": pass, "CC5.1": pass, "CC5.2": pass, "CC5.3": pass,
  "CC6.1": pass, "CC6.2": ["NC"], "CC6.3": ["NC", ...pass], "CC6.4": pass, "CC6.5": ["NE"], "CC6.6": pass, "CC6.7": pass, "CC6.8": pass,
  "CC7.1": ["NC", ...pass], "CC7.2": pass, "CC7.3": pass, "CC7.4": pass, "CC7.5": ["NC"], "CC8.1": ["NC"], "CC9.1": pass, "CC9.2": pass,
  "A1.1": pass, "A1.2": pass, "A1.3": ["NC"], "C1.1": pass, "C1.2": ["NE"],
};
/** Each planted failure must appear in some finding, wherever it is reported. */
export const planted = { "leavers with access": /Joel Pike|Xenia Pol|two (former|departed|leaver)|2 (former|departed|leaver)|leavers?.{0,60}(active|access)/i, "unapproved change": /CHG-322/, "late critical fix": /V-19\b/, "missed recovery exercise": /recovery exercise/i };
