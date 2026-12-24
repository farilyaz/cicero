import { parse } from "./parse.ts";

export const hipaa = parse(`
# Administrative safeguards
164.308(a)(1)|Security management process|Is there a documented risk analysis of ePHI, a risk management plan, a sanction policy and regular review of system activity?
164.308(a)(2)|Assigned security responsibility|Is a security official named as responsible for HIPAA security policies?
164.308(a)(3)|Workforce security|Are workforce authorization, supervision, clearance and termination procedures in place for ePHI access?
164.308(a)(4)|Information access management|Are policies in place to authorize, establish and modify access to ePHI?
164.308(a)(5)|Security awareness and training|Is there a training programme with reminders, malware protection, log-in monitoring and password management?
164.308(a)(6)|Security incident procedures|Are security incidents identified, responded to, mitigated and documented?
164.308(a)(7)|Contingency plan|Are data backup, disaster recovery and emergency mode operation plans in place, tested and revised, with criticality analysis?
164.308(a)(8)|Evaluation|Are periodic technical and non-technical evaluations of security performed?
164.308(b)(1)|Business associate contracts|Are satisfactory written assurances obtained from business associates that handle ePHI?
# Physical safeguards
164.310(a)|Facility access controls|Are facility security plans, access validation, contingency operations and maintenance records in place?
164.310(b)|Workstation use|Do policies specify proper workstation functions and surroundings?
164.310(c)|Workstation security|Are physical safeguards in place for workstations that access ePHI?
164.310(d)|Device and media controls|Are disposal, re-use, accountability and backup of hardware and media holding ePHI controlled?
# Technical safeguards
164.312(a)|Access control|Are unique user IDs, emergency access, automatic log-off and encryption implemented?
164.312(b)|Audit controls|Are mechanisms in place to record and examine activity in systems with ePHI?
164.312(c)|Integrity|Is ePHI protected from improper alteration or destruction, with a way to verify it?
164.312(d)|Person or entity authentication|Is the identity of those seeking access to ePHI verified?
164.312(e)|Transmission security|Is ePHI protected in transmission through integrity controls and encryption?
# Organizational requirements and documentation
164.314(a)|Business associate agreement content|Do business associate agreements include required security, subcontractor and incident reporting terms?
164.316(a)|Policies and procedures|Are reasonable and appropriate security policies and procedures implemented?
164.316(b)|Documentation|Is documentation kept for six years, available to those who need it and reviewed periodically?
# Breach notification
164.404|Notification to individuals|Is there a process to notify affected individuals without unreasonable delay and within 60 days of discovery?
164.408|Notification to the Secretary|Is there a process to notify HHS of breaches within required deadlines?
164.410|Notification by business associates|Are business associates required to notify the covered entity of breaches?
`);

export const gdpr = parse(`
# Principles and lawful basis
Art. 5|Principles of processing|Does the organization apply and demonstrate lawfulness, purpose limitation, minimization, accuracy, storage limitation, integrity and accountability?
Art. 6|Lawfulness of processing|Is a lawful basis identified and documented for each processing activity?
Art. 7|Conditions for consent|Where consent is used, is it provable, distinct, freely given and as easy to withdraw as to give?
Art. 9|Special categories of data|Is processing of special category data identified and covered by a valid exemption?
# Rights of data subjects
Art. 12|Transparent communication|Are requests answered in clear language and normally within one month?
Art. 13-14|Privacy information|Do privacy notices include all required information for data collected directly and indirectly?
Art. 15|Right of access|Is there a process to give data subjects access to and copies of their data?
Art. 16|Right to rectification|Is there a process to correct inaccurate personal data?
Art. 17|Right to erasure|Is there a process to erase personal data where grounds apply?
Art. 18-19|Restriction and notification|Can processing be restricted, and are recipients told of corrections, erasures or restrictions?
Art. 20|Right to data portability|Can data be provided in a structured, machine-readable format where applicable?
Art. 21-22|Objection and automated decisions|Can data subjects object, and are solely automated decisions with significant effects safeguarded?
# Controller and processor obligations
Art. 24|Responsibility of the controller|Are appropriate data protection measures and policies implemented and reviewed?
Art. 25|Data protection by design and by default|Is data protection built into systems and processes by design and by default?
Art. 26-27|Joint controllers and EU representative|Are joint controller arrangements documented and an EU representative appointed where required?
Art. 28|Processors|Are processors vetted and bound by contracts containing all required terms?
Art. 30|Records of processing activities|Is an up-to-date record of processing activities maintained with the required content?
Art. 32|Security of processing|Are security measures appropriate to risk implemented, tested and evaluated regularly?
Art. 33|Breach notification to the authority|Can qualifying breaches be reported within 72 hours, and are all breaches documented?
Art. 34|Breach communication to data subjects|Is there a process to inform data subjects of high-risk breaches?
Art. 35-36|Data protection impact assessment|Are impact assessments done for high-risk processing, with prior consultation when needed?
Art. 37-39|Data protection officer|Is a DPO appointed where required, independent, resourced and given the required tasks?
# International transfers
Art. 44-49|Transfers to third countries|Are transfers outside the EEA mapped and covered by an adequacy decision, safeguards or a derogation?
`);
