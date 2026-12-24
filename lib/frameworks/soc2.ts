import { parse } from "./parse.ts";

export const soc2 = parse(`
# CC1 Control environment
CC1.1|Integrity and ethical values|Does the organization demonstrate commitment to integrity and ethical values, for example through a code of conduct that is acknowledged and enforced?
CC1.2|Board oversight|Does the board or an equivalent body act independently of management and oversee internal control?
CC1.3|Structures and reporting lines|Has management established structures, reporting lines, authorities and responsibilities?
CC1.4|Commitment to competence|Does the organization attract, develop and retain competent people, including screening and training?
CC1.5|Accountability|Are individuals held accountable for their internal control responsibilities?
# CC2 Communication and information
CC2.1|Quality information|Does the organization obtain and use relevant, quality information to support internal control?
CC2.2|Internal communication|Are control objectives and responsibilities communicated internally?
CC2.3|External communication|Does the organization communicate with external parties on matters affecting internal control, including commitments to customers?
# CC3 Risk assessment
CC3.1|Clear objectives|Are objectives specified clearly enough to identify and assess related risks?
CC3.2|Risk identification and analysis|Are risks to objectives identified across the organization and analysed to decide how to manage them?
CC3.3|Fraud risk|Is the potential for fraud considered in assessing risks?
CC3.4|Significant change|Are changes that could significantly affect internal control identified and assessed?
# CC4 Monitoring activities
CC4.1|Ongoing and separate evaluations|Are evaluations performed to confirm that controls are present and working?
CC4.2|Communicating deficiencies|Are control deficiencies evaluated and reported in time to those responsible for corrective action?
# CC5 Control activities
CC5.1|Selection of control activities|Are control activities selected and developed to reduce risks to acceptable levels?
CC5.2|Technology general controls|Are general controls over technology selected and developed to support objectives?
CC5.3|Policies and procedures|Are control activities deployed through policies that set expectations and procedures that act on them?
# CC6 Logical and physical access
CC6.1|Logical access security|Are logical access software, infrastructure and architecture implemented to protect information assets, including authentication, encryption and asset inventory?
CC6.2|User registration and removal|Are users registered and authorized before access is granted, and is access removed when no longer needed?
CC6.3|Role-based access|Is access authorized, modified and removed based on roles, least privilege and segregation of duties, with periodic review?
CC6.4|Physical access|Is physical access to facilities and protected assets restricted to authorized personnel?
CC6.5|Disposal of assets|Are data and software made unrecoverable before physical assets lose protection?
CC6.6|External threats at the boundary|Are logical access measures in place against threats from outside system boundaries?
CC6.7|Transmission and movement of information|Is transmission, movement and removal of information restricted and protected?
CC6.8|Malicious software|Are controls in place to prevent or detect and act on unauthorized or malicious software?
# CC7 System operations
CC7.1|Vulnerability and configuration monitoring|Are configuration changes that introduce vulnerabilities, and newly discovered vulnerabilities, detected and monitored?
CC7.2|Anomaly monitoring|Are system components monitored for anomalies that suggest malicious acts, disasters or errors, and are these analysed?
CC7.3|Security event evaluation|Are security events evaluated to determine whether they are incidents that affect objectives?
CC7.4|Incident response|Is there a defined incident response programme that is followed to understand, contain, remediate and communicate incidents?
CC7.5|Incident recovery|Are recovery activities identified, developed, implemented and tested?
# CC8 Change management
CC8.1|Change management|Are changes to infrastructure, data, software and procedures authorized, designed, documented, tested, approved and implemented under control?
# CC9 Risk mitigation
CC9.1|Business disruption risk|Are risk mitigation activities identified and developed for potential business disruptions?
CC9.2|Vendor risk|Are risks from vendors and business partners assessed and managed?
# A Availability
A1.1|Capacity management|Is processing capacity monitored and evaluated to manage demand?
A1.2|Environmental protection, backup and recovery infrastructure|Are environmental protections, backup processes and recovery infrastructure implemented, maintained and monitored?
A1.3|Recovery testing|Are recovery plan procedures tested?
# C Confidentiality
C1.1|Identifying and maintaining confidential information|Is confidential information identified and protected in line with objectives?
C1.2|Disposal of confidential information|Is confidential information disposed of in line with objectives?
# PI Processing integrity
PI1.1|Processing specifications|Are data definitions and product or service specifications obtained, used and communicated?
PI1.2|System inputs|Are controls over completeness and accuracy of inputs implemented?
PI1.3|System processing|Are controls over processing implemented so results meet specifications?
PI1.4|System outputs|Are outputs delivered completely, accurately and on time to intended parties?
PI1.5|Storage of inputs and outputs|Are inputs, items in processing and outputs stored completely, accurately and on time?
# P Privacy
P1.1|Privacy notice|Are data subjects given a clear and current notice of privacy practices?
P2.1|Choice and consent|Are choices communicated and consent obtained for collection, use, retention, disclosure and disposal of personal information?
P3.1|Collection|Is personal information collected consistently with privacy objectives?
P3.2|Explicit consent|Is explicit consent obtained before collection where it is required?
P4.1|Limited use|Is use of personal information limited to the stated purposes?
P4.2|Retention|Is personal information retained consistently with privacy objectives?
P4.3|Disposal|Is personal information securely disposed of?
P5.1|Data subject access|Can authenticated data subjects access their personal information, and are denials explained?
P5.2|Correction|Is personal information corrected or amended on request, with third parties informed?
P6.1|Disclosure to third parties|Is personal information disclosed to third parties only with consent and for stated purposes?
P6.2|Record of authorized disclosures|Is a complete and accurate record of authorized disclosures kept?
P6.3|Record of unauthorized disclosures|Is a record kept of detected or reported unauthorized disclosures?
P6.4|Third-party privacy commitments|Are privacy commitments obtained from vendors and reviewed for compliance?
P6.5|Third-party breach notification|Must vendors report actual or suspected unauthorized disclosures, and are these acted on?
P6.6|Breach notification|Are affected data subjects, regulators and others notified of breaches?
P6.7|Accounting of disclosures|Can data subjects obtain an account of the personal information held and disclosed?
P7.1|Data quality|Is personal information kept accurate, current, complete and relevant?
P8.1|Complaints and enforcement|Is there a process for privacy inquiries, complaints and disputes, with compliance monitored?
`);
