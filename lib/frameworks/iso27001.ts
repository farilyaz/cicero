import { parse } from "./parse.ts";

// Questions are written in Cicero's own words. The standard itself is not reproduced here.
export const iso27001 = parse(`
# 4 Context of the organization
4.1|Understanding the organization and its context|Have the internal and external issues that affect the ISMS been identified and documented, including governance, capabilities, culture, contracts, market trends and whether climate change is relevant?
4.2|Needs and expectations of interested parties|Has the organization identified its interested parties, their security requirements, and which of those the ISMS will address?
4.3|Scope of the ISMS|Is there a documented ISMS scope that sets boundaries and takes account of issues, interested parties, and interfaces with activities done by others?
4.4|Information security management system|Has the organization established, implemented, maintained and continually improved the ISMS and the processes it needs?
# 5 Leadership
5.1|Leadership and commitment|Does top management show commitment by aligning policy and objectives with strategy, integrating the ISMS into processes, providing resources, communicating its importance and promoting improvement?
5.2|Information security policy|Is there a documented policy that fits the organization, frames objectives, commits to meeting requirements and continual improvement, and is communicated internally and available to interested parties?
5.3|Roles, responsibilities and authorities|Has top management assigned and communicated responsibility for ISMS conformity and for reporting ISMS performance?
# 6 Planning
6.1.1|Actions to address risks and opportunities|Has the organization determined risks and opportunities for the ISMS and planned actions, including how to integrate them and judge their effectiveness?
6.1.2|Information security risk assessment|Is there a documented, repeatable risk assessment process with acceptance criteria, identified risks to confidentiality, integrity and availability, risk owners, likelihood, consequence and priorities?
6.1.3|Information security risk treatment|Is there a documented risk treatment process with selected controls compared against Annex A, a Statement of Applicability, a treatment plan and risk owner approval of residual risk?
6.2|Information security objectives|Are there documented, measurable and communicated objectives at relevant functions, with plans covering actions, resources, owners, deadlines and evaluation?
6.3|Planning of changes|Are changes to the ISMS carried out in a planned manner?
# 7 Support
7.1|Resources|Has the organization determined and provided the resources the ISMS needs?
7.2|Competence|Is necessary competence determined, ensured through education, training or experience, and evidenced by retained records?
7.3|Awareness|Are people aware of the policy, their contribution to the ISMS and the consequences of not conforming?
7.4|Communication|Has the organization determined what to communicate about the ISMS, when, with whom and how?
7.5|Documented information|Is documented information identified, reviewed, approved, version controlled, protected, retained and disposed of, including documents of external origin?
# 8 Operation
8.1|Operational planning and control|Are ISMS processes planned and controlled against criteria, with planned changes controlled, unintended changes reviewed, and externally provided processes controlled?
8.2|Performing risk assessments|Are risk assessments performed at planned intervals or on significant change, with results retained?
8.3|Implementing risk treatment|Has the risk treatment plan been implemented, with results retained?
# 9 Performance evaluation
9.1|Monitoring, measurement, analysis and evaluation|Has the organization decided what to monitor and measure, how, when and by whom, and retained evidence of results and ISMS effectiveness?
9.2|Internal audit|Is there an internal audit programme with defined criteria and scope, impartial auditors, results reported to management and retained evidence?
9.3|Management review|Does top management review the ISMS at planned intervals covering past actions, changes, performance, audit results, risk status and improvement, with documented results?
# 10 Improvement
10.1|Continual improvement|Does the organization continually improve the suitability, adequacy and effectiveness of the ISMS?
10.2|Nonconformity and corrective action|Are nonconformities controlled, root causes determined, corrective actions taken and reviewed for effectiveness, with records retained?
# Annex A.5 Organizational controls
A.5.1|Policies for information security|Are the security policy and topic-specific policies defined, approved by management, published, communicated, acknowledged and reviewed?
A.5.2|Information security roles and responsibilities|Are information security roles and responsibilities defined and allocated?
A.5.3|Segregation of duties|Are conflicting duties and areas of responsibility separated?
A.5.4|Management responsibilities|Does management require all personnel to apply security in line with policies and procedures?
A.5.5|Contact with authorities|Is contact with relevant authorities established and maintained?
A.5.6|Contact with special interest groups|Is contact maintained with security forums, specialist groups or professional associations?
A.5.7|Threat intelligence|Is information about security threats collected and analysed to produce threat intelligence?
A.5.8|Information security in project management|Is information security integrated into project management?
A.5.9|Inventory of information and other associated assets|Is an asset inventory, including cloud assets and named owners, developed and kept up to date?
A.5.10|Acceptable use of information and assets|Are rules for acceptable use and handling of information and assets documented and implemented?
A.5.11|Return of assets|Do leavers and external parties return all assets when employment or a contract ends?
A.5.12|Classification of information|Is information classified by confidentiality, integrity, availability and interested party requirements?
A.5.13|Labelling of information|Are labelling procedures implemented in line with the classification scheme?
A.5.14|Information transfer|Are transfer rules, procedures or agreements in place for all types of transfer, internally and with others?
A.5.15|Access control|Are access control rules based on business and security requirements established, implemented and followed at the frequency the policy sets?
A.5.16|Identity management|Is the full life cycle of identities managed?
A.5.17|Authentication information|Is allocation and handling of passwords and other authentication information controlled by a management process?
A.5.18|Access rights|Are access rights provisioned, reviewed, modified and removed in line with policy?
A.5.19|Information security in supplier relationships|Are processes in place to manage security risks from the use of supplier products and services?
A.5.20|Security within supplier agreements|Are relevant security requirements agreed with each supplier?
A.5.21|Security in the ICT supply chain|Are security risks in the ICT product and service supply chain managed?
A.5.22|Monitoring and change management of supplier services|Are supplier security practices and service delivery regularly monitored, reviewed and evaluated?
A.5.23|Information security for use of cloud services|Are processes in place for acquiring, using, managing and exiting cloud services?
A.5.24|Incident management planning and preparation|Are incident management processes, roles and responsibilities defined and communicated?
A.5.25|Assessment and decision on security events|Are security events assessed to decide whether they are incidents?
A.5.26|Response to information security incidents|Are incidents responded to in line with documented procedures?
A.5.27|Learning from information security incidents|Is knowledge from incidents used to strengthen controls?
A.5.28|Collection of evidence|Are there procedures for identifying, collecting, acquiring and preserving evidence?
A.5.29|Information security during disruption|Is there a plan to keep information security at an appropriate level during disruption?
A.5.30|ICT readiness for business continuity|Is ICT readiness planned, implemented, maintained and tested against continuity objectives?
A.5.31|Legal, statutory, regulatory and contractual requirements|Are relevant legal and contractual security requirements identified, documented and kept up to date?
A.5.32|Intellectual property rights|Are procedures implemented to protect intellectual property and manage software licences?
A.5.33|Protection of records|Are records protected from loss, destruction, falsification and unauthorized access or release?
A.5.34|Privacy and protection of PII|Are privacy and PII protection requirements identified and met under applicable law and contracts?
A.5.35|Independent review of information security|Is the approach to information security reviewed independently at planned intervals or on significant change?
A.5.36|Compliance with policies, rules and standards|Is compliance with security policies, rules and standards regularly reviewed?
A.5.37|Documented operating procedures|Are operating procedures documented and available to those who need them?
# Annex A.6 People controls
A.6.1|Screening|Are background checks carried out before joining and on an ongoing basis, in proportion to risk and law?
A.6.2|Terms and conditions of employment|Do employment agreements state security responsibilities of personnel and the organization?
A.6.3|Awareness, education and training|Do personnel receive regular, relevant security awareness and training, and is its effectiveness measured against targets?
A.6.4|Disciplinary process|Is a disciplinary process for security policy violations formalized and communicated?
A.6.5|Responsibilities after termination or change|Are security duties that continue after employment ends or changes defined, communicated and enforced?
A.6.6|Confidentiality or non-disclosure agreements|Are confidentiality agreements identified, documented, reviewed and signed?
A.6.7|Remote working|Are security measures implemented for personnel working remotely?
A.6.8|Information security event reporting|Is there a channel for personnel to report security events promptly?
# Annex A.7 Physical controls
A.7.1|Physical security perimeters|Are perimeters defined and used to protect areas holding information and assets?
A.7.2|Physical entry|Are secure areas protected by entry controls and access points?
A.7.3|Securing offices, rooms and facilities|Is physical security for offices, rooms and facilities designed and implemented?
A.7.4|Physical security monitoring|Are premises continuously monitored for unauthorized physical access?
A.7.5|Protecting against physical and environmental threats|Is protection against natural, accidental and deliberate physical threats designed and implemented?
A.7.6|Working in secure areas|Are measures for working in secure areas designed and implemented?
A.7.7|Clear desk and clear screen|Are clear desk and clear screen rules defined and enforced?
A.7.8|Equipment siting and protection|Is equipment sited securely and protected?
A.7.9|Security of assets off-premises|Are off-site assets protected?
A.7.10|Storage media|Are storage media managed through acquisition, use, transport and disposal?
A.7.11|Supporting utilities|Are facilities protected from power failures and other utility disruptions?
A.7.12|Cabling security|Are power, data and support cables protected from interception, interference or damage?
A.7.13|Equipment maintenance|Is equipment maintained correctly to keep information available and secure?
A.7.14|Secure disposal or re-use of equipment|Is it verified that data and licensed software are removed before disposal or re-use?
# Annex A.8 Technological controls
A.8.1|User endpoint devices|Is information on or accessible through user endpoint devices protected?
A.8.2|Privileged access rights|Are allocation and use of privileged access rights restricted and managed?
A.8.3|Information access restriction|Is access to information and assets restricted in line with the access control policy?
A.8.4|Access to source code|Is read and write access to source code, tools and libraries managed?
A.8.5|Secure authentication|Are secure authentication technologies, such as multi-factor authentication, implemented based on access restrictions?
A.8.6|Capacity management|Is resource use monitored and adjusted to current and expected capacity?
A.8.7|Protection against malware|Is malware protection implemented and supported by user awareness?
A.8.8|Management of technical vulnerabilities|Are technical vulnerabilities identified, evaluated and remediated in time?
A.8.9|Configuration management|Are secure configurations of hardware, software, services and networks documented, implemented, monitored and reviewed?
A.8.10|Information deletion|Is information deleted when no longer required?
A.8.11|Data masking|Is data masking used in line with access policy, business needs and law?
A.8.12|Data leakage prevention|Are data leakage prevention measures applied to systems, networks and devices handling sensitive information?
A.8.13|Information backup|Are backups maintained and regularly tested under a backup policy?
A.8.14|Redundancy of information processing facilities|Are facilities implemented with enough redundancy to meet availability requirements?
A.8.15|Logging|Are logs of activities, exceptions, faults and events produced, stored, protected and analysed?
A.8.16|Monitoring activities|Are networks, systems and applications monitored for anomalous behaviour and acted on?
A.8.17|Clock synchronization|Are system clocks synchronized to approved time sources?
A.8.18|Use of privileged utility programs|Is use of utilities that can override controls restricted and tightly controlled?
A.8.19|Installation of software on operational systems|Are procedures in place to manage software installation on operational systems securely?
A.8.20|Networks security|Are networks and network devices secured, managed and controlled?
A.8.21|Security of network services|Are security mechanisms, service levels and requirements for network services identified, implemented and monitored?
A.8.22|Segregation of networks|Are groups of services, users and systems segregated in networks?
A.8.23|Web filtering|Is access to external websites managed to reduce exposure to malicious content?
A.8.24|Use of cryptography|Are rules for cryptography and key management defined and implemented?
A.8.25|Secure development life cycle|Are rules for secure development of software and systems established and applied, including a documented SDLC?
A.8.26|Application security requirements|Are security requirements identified, specified and approved when developing or acquiring applications?
A.8.27|Secure architecture and engineering principles|Are secure engineering principles established, documented and applied?
A.8.28|Secure coding|Are secure coding principles applied to software development?
A.8.29|Security testing in development and acceptance|Are security testing processes defined and implemented in the development life cycle?
A.8.30|Outsourced development|Does the organization direct, monitor and review outsourced development?
A.8.31|Separation of development, test and production|Are development, test and production environments separated and secured?
A.8.32|Change management|Are changes to facilities and systems subject to change management procedures?
A.8.33|Test information|Is test information appropriately selected, protected and managed?
A.8.34|Protection of systems during audit testing|Are audit tests on operational systems planned and agreed with management?
`);
