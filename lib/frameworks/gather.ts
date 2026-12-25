/** What a company usually has that covers most of a standard. Each line is "document|record that shows it is followed". */
const lists: Record<string, string> = {
  iso27001: `
Information security policy|Approval, and staff acknowledgements
Scope and Statement of Applicability|Approval and version history
Risk assessment and risk treatment plan|The latest risk register with owners
Access control policy|Access reviews, and joiner and leaver tickets
Asset inventory|Owners and the date of the last update
Supplier security procedure|Supplier list, reviews and contracts
Incident response procedure|Incident log and lessons learned
Backup and continuity plans|Restore test and exercise reports
Secure development and change procedure|Sample change, code review and test records
HR security: screening, contracts, training|Training completion and test results
Internal audit programme|The last audit report and corrective actions
Management review|Minutes with decisions`,
  soc2: `
Security policies and code of conduct|Approval, and staff acknowledgements
Organization chart and job descriptions|Board or leadership meeting minutes
Risk assessment|The latest risk register with owners
Access control policy|Access reviews, and joiner and leaver tickets
Change management procedure|Sample changes with review and approval
Monitoring and vulnerability management|Scan results, alerts and patch records
Incident response plan|Incident log and test results
Backup and recovery plan|Restore test reports
Vendor management procedure|Vendor list, reviews and their SOC reports
System description and customer commitments|Contracts or terms of service
Security awareness training|Completion records`,
  iso9001: `
Quality policy and scope|Approval and how it was communicated
Quality objectives|Results against each target
Process map or quality manual|Process owners and measures
Risk and opportunity register|Actions and their status
Customer requirements and contract review|Sample orders or reviewed contracts
Design and development procedure|Design reviews and approvals
Supplier evaluation procedure|Approved supplier list and ratings
Production or service procedures|Inspection and release records
Calibration and maintenance plan|Certificates and maintenance logs
Competence and training matrix|Training records
Complaints and nonconformity procedure|Complaint log and corrective actions
Internal audit and management review|The last audit report and minutes`,
  iso14001: `
Environmental policy and scope|Approval and how it was communicated
Environmental aspects and impacts register|Scoring and the date of the last review
Register of legal and other obligations|Compliance evaluations, permits and licences
Environmental objectives|Results against each target
Operational controls for waste, emissions and chemicals|Waste transfer notes and inspection logs
Emergency preparedness plan|Drill reports
Monitoring plan|Energy, water, waste and emission figures
Contractor and supplier requirements|Contracts or assessments
Competence and training matrix|Training records
Incident and nonconformity procedure|Incident log and corrective actions
Internal audit and management review|The last audit report and minutes`,
  iso45001: `
Health and safety policy and scope|Approval and how it was communicated
Hazard identification and risk assessments|Dated assessments for the main activities
Register of legal requirements|Compliance evaluations
Safety objectives|Results against each target
Safe work procedures and permits|Completed permits and inspection logs
Worker consultation arrangements|Safety committee minutes
Emergency plan and first aid|Drill reports and first aider certificates
Contractor safety procedure|Contractor assessments and inductions
Equipment maintenance and protective equipment|Inspection and issue records
Safety training matrix|Training records
Incident reporting procedure|Accident log, investigations and actions
Internal audit and management review|The last audit report and minutes`,
  iso22301: `
Business continuity policy and scope|Approval and how it was communicated
Business impact analysis|Recovery time targets, and the last review
Risk assessment for disruption|Risk register with owners
Continuity strategies|Resources and approvals
Business continuity plans|Version history and distribution list
Incident response structure and contact lists|Date of the last update
Crisis communication procedure|Message templates or past notices
IT disaster recovery plan|Recovery test reports
Exercise programme|Exercise reports and follow-up actions
Critical supplier continuity|Supplier assessments
Roles, competence and training|Training records
Internal audit and management review|The last audit report and minutes`,
  hipaa: `
Security risk analysis|Risk management plan and its progress
Security policies and procedures|Approval and review dates
Named security official|Appointment or job description
Workforce access and termination procedure|Access reviews and leaver records
Security awareness training|Completion records and reminders
Incident and breach notification procedure|Incident log and breach assessments
Contingency, backup and disaster recovery plans|Restore and recovery test reports
Business associate agreements|List of associates with signed agreements
Facility access and workstation rules|Visitor logs or site checks
Device and media disposal procedure|Disposal certificates and device inventory
Encryption, login and audit log settings|Configuration exports and log reviews
Periodic security evaluation|The latest evaluation report`,
  gdpr: `
Data protection policy|Approval and staff training records
Record of processing activities|Date of the last update
Lawful basis for each activity|Legitimate interest assessments and consent records
Privacy notices|Where and when they are shown
Data subject request procedure|Request log with response dates
Processor contracts|List of processors and signed agreements
Breach procedure|Breach register, even if it is empty
Impact assessments|Completed assessments and their approval
Retention schedule|Deletion logs
Security measures|Access reviews, tests and certificates
International transfers|Transfer list, standard clauses and assessments
Data protection officer|Appointment and reports to management`,
  custom: `
Your question sheet|An Excel or CSV file. Its questions become the requirements
Policies and procedures the questions ask about|Approval and version dates
Records that show they are followed|Logs, reports, minutes and certificates`,
};

export type Item = { name: string; proof: string };
export const toGather = (framework: string): Item[] =>
  (lists[framework] ?? "").trim().split("\n").filter(Boolean).map((l) => { const [name, proof] = l.split("|"); return { name, proof }; });
