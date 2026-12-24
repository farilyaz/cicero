import { parse } from "./parse.ts";

export const iso9001 = parse(`
# 4 Context of the organization
4.1|Understanding the organization and its context|Are internal and external issues relevant to the quality management system determined, monitored and reviewed, including whether climate change is relevant?
4.2|Interested parties|Are relevant interested parties and their requirements determined and reviewed?
4.3|Scope of the quality management system|Is the scope documented, covering products and services and justifying any requirement treated as not applicable?
4.4|Quality management system and its processes|Are QMS processes, their inputs, outputs, sequence, criteria, resources, owners and risks determined and documented as needed?
# 5 Leadership
5.1|Leadership, commitment and customer focus|Does top management take accountability for the QMS and ensure customer requirements and satisfaction remain in focus?
5.2|Quality policy|Is there a documented quality policy that fits the organization, frames objectives, commits to requirements and improvement, and is communicated?
5.3|Roles, responsibilities and authorities|Are QMS responsibilities and authorities assigned, communicated and understood?
# 6 Planning
6.1|Risks and opportunities|Are risks and opportunities determined, with proportionate actions planned and evaluated?
6.2|Quality objectives|Are measurable quality objectives documented at relevant functions, with plans, owners and deadlines?
6.3|Planning of changes|Are changes to the QMS carried out in a planned manner?
# 7 Support
7.1|Resources|Are people, infrastructure, work environment, calibrated measuring resources and organizational knowledge provided?
7.2|Competence|Is competence determined and ensured, with documented evidence retained?
7.3|Awareness|Are people aware of the policy, objectives, their contribution and the implications of not conforming?
7.4|Communication|Are internal and external QMS communications determined?
7.5|Documented information|Is documented information identified, approved, controlled, protected and retained?
# 8 Operation
8.1|Operational planning and control|Are operational processes planned and controlled against criteria, with evidence kept?
8.2|Requirements for products and services|Are customer requirements determined and reviewed before commitment, and are changes handled?
8.3|Design and development|Are design planning, inputs, controls, outputs and changes managed and documented?
8.4|Externally provided processes, products and services|Are suppliers evaluated, selected, monitored and controlled against defined criteria?
8.5|Production and service provision|Is provision controlled, including identification, traceability, customer property, preservation, post-delivery and change control?
8.6|Release of products and services|Are acceptance checks completed before release, with evidence and the authorizing person recorded?
8.7|Control of nonconforming outputs|Are nonconforming outputs identified, controlled, dealt with and documented?
# 9 Performance evaluation
9.1|Monitoring, customer satisfaction and analysis|Are performance and customer satisfaction monitored, analysed and evaluated, with evidence retained?
9.2|Internal audit|Is there an internal audit programme with impartial auditors, reported results and retained evidence?
9.3|Management review|Does top management review the QMS at planned intervals with documented inputs, decisions and actions?
# 10 Improvement
10.1|Improvement opportunities|Are improvement opportunities determined and acted on to raise customer satisfaction?
10.2|Nonconformity and corrective action|Are nonconformities and complaints corrected, root causes addressed, effectiveness reviewed and records retained?
10.3|Continual improvement|Is the QMS continually improved using analysis and management review results?
`);

export const iso14001 = parse(`
# 4 Context of the organization
4.1|Understanding the organization and its context|Are internal and external issues, including environmental conditions and climate change, determined?
4.2|Interested parties|Are interested parties, their needs and the resulting compliance obligations determined?
4.3|Scope of the environmental management system|Is the scope documented, available to interested parties, and does it cover all relevant activities, products and services?
4.4|Environmental management system|Is the EMS established, implemented, maintained and continually improved?
# 5 Leadership
5.1|Leadership and commitment|Does top management take accountability for the EMS and integrate it into the business?
5.2|Environmental policy|Is there a documented policy committing to protection of the environment, compliance obligations and continual improvement?
5.3|Roles, responsibilities and authorities|Are EMS responsibilities and authorities assigned and communicated?
# 6 Planning
6.1.1|Risks and opportunities|Are environmental risks, opportunities and potential emergencies determined and documented?
6.1.2|Environmental aspects|Are environmental aspects and impacts determined from a life cycle perspective, with significant aspects and criteria documented?
6.1.3|Compliance obligations|Are compliance obligations identified, accessible and applied, with documentation kept?
6.1.4|Planning action|Are actions planned for significant aspects, obligations, risks and opportunities, with evaluation of effectiveness?
6.2|Environmental objectives|Are measurable environmental objectives documented, with plans, owners, deadlines and indicators?
# 7 Support
7.1|Resources|Are the resources for the EMS determined and provided?
7.2|Competence|Is competence of people affecting environmental performance ensured and evidenced?
7.3|Awareness|Are people aware of the policy, significant aspects and their contribution?
7.4|Communication|Are internal and external environmental communications planned, reliable and recorded where needed?
7.5|Documented information|Is documented information identified, approved, controlled and retained?
# 8 Operation
8.1|Operational planning and control|Are operations, outsourced processes and life cycle stages controlled against criteria?
8.2|Emergency preparedness and response|Are emergency responses planned, tested periodically, reviewed and communicated?
# 9 Performance evaluation
9.1.1|Monitoring, measurement, analysis and evaluation|Is environmental performance monitored with suitable methods and calibrated equipment, with evidence retained?
9.1.2|Evaluation of compliance|Is fulfilment of compliance obligations evaluated at set intervals, with action taken and evidence retained?
9.2|Internal audit|Is there an internal EMS audit programme with impartial auditors and retained evidence?
9.3|Management review|Does top management review the EMS at planned intervals with documented results?
# 10 Improvement
10.1|Improvement opportunities|Are opportunities for improvement determined and implemented?
10.2|Nonconformity and corrective action|Are nonconformities corrected, impacts mitigated, causes eliminated and records retained?
10.3|Continual improvement|Is the EMS continually improved to raise environmental performance?
`);

export const iso45001 = parse(`
# 4 Context of the organization
4.1|Understanding the organization and its context|Are internal and external issues affecting occupational health and safety determined?
4.2|Needs of workers and interested parties|Are the needs and expectations of workers and other interested parties determined, including legal requirements?
4.3|Scope of the OH&S management system|Is the scope documented and does it cover work activities under the organization's control?
4.4|OH&S management system|Is the OH&S management system established, implemented, maintained and continually improved?
# 5 Leadership and worker participation
5.1|Leadership and commitment|Does top management take overall responsibility for preventing work-related injury and ill health, and protect workers who report hazards?
5.2|OH&S policy|Is there a documented policy committing to safe conditions, hazard elimination, legal compliance, improvement and worker consultation?
5.3|Roles, responsibilities and authorities|Are OH&S responsibilities assigned, documented and communicated at all levels?
5.4|Consultation and participation of workers|Are there processes for consulting workers and involving non-managerial workers, with barriers removed?
# 6 Planning
6.1.1|Risks and opportunities|Are OH&S risks and opportunities and planned actions determined and documented?
6.1.2|Hazard identification and risk assessment|Is there an ongoing process for identifying hazards and assessing risks, with a documented methodology and criteria?
6.1.3|Legal and other requirements|Are up-to-date legal and other requirements determined, accessible and documented?
6.1.4|Planning action|Are actions planned for risks, legal requirements and emergencies using the hierarchy of controls?
6.2|OH&S objectives|Are measurable OH&S objectives documented, with plans, owners and deadlines?
# 7 Support
7.1|Resources|Are the resources for the OH&S system provided?
7.2|Competence|Is worker competence, including hazard identification, ensured and evidenced?
7.3|Awareness|Are workers aware of the policy, hazards, incidents and their right to leave dangerous situations?
7.4|Communication|Are internal and external OH&S communications planned and recorded?
7.5|Documented information|Is documented information identified, approved, controlled and retained?
# 8 Operation
8.1.1|Operational planning and control|Are operational controls set and implemented, including at multi-employer workplaces?
8.1.2|Eliminating hazards and reducing risks|Is the hierarchy of controls applied to eliminate hazards and reduce risks?
8.1.3|Management of change|Are planned temporary and permanent changes affecting OH&S controlled?
8.1.4|Procurement|Are procurement, contractors and outsourcing controlled for OH&S?
8.2|Emergency preparedness and response|Are emergency plans in place, with first aid, training, drills and documented reviews?
# 9 Performance evaluation
9.1|Monitoring, measurement and evaluation of compliance|Is OH&S performance and legal compliance monitored and evaluated, with evidence retained?
9.2|Internal audit|Is there an internal audit programme with impartial auditors and results reported to workers and managers?
9.3|Management review|Does top management review the OH&S system at planned intervals with documented results?
# 10 Improvement
10.1|Improvement opportunities|Are improvement opportunities determined and implemented?
10.2|Incident, nonconformity and corrective action|Are incidents reported, investigated with worker participation, root causes addressed and records retained?
10.3|Continual improvement|Is OH&S performance and culture continually improved?
`);

export const iso22301 = parse(`
# 4 Context of the organization
4.1|Understanding the organization and its context|Are internal and external issues relevant to business continuity determined?
4.2|Interested parties and legal requirements|Are interested parties, their requirements and applicable legal obligations determined and documented?
4.3|Scope of the BCMS|Is the scope documented, covering products, services and locations, with exclusions explained?
4.4|Business continuity management system|Is the BCMS established, implemented, maintained and continually improved?
# 5 Leadership
5.1|Leadership and commitment|Does top management demonstrate commitment to the BCMS?
5.2|Business continuity policy|Is there a documented business continuity policy that is communicated and available?
5.3|Roles, responsibilities and authorities|Are business continuity roles and authorities assigned and communicated?
# 6 Planning
6.1|Risks and opportunities|Are risks and opportunities for the BCMS determined and acted on?
6.2|Business continuity objectives|Are measurable continuity objectives documented, with plans to achieve them?
6.3|Planning changes to the BCMS|Are BCMS changes carried out in a planned manner?
# 7 Support
7.1|Resources|Are the resources for the BCMS provided?
7.2|Competence|Is competence ensured and evidenced?
7.3|Awareness|Are people aware of the policy and their role before, during and after disruption?
7.4|Communication|Are internal and external BCMS communications determined?
7.5|Documented information|Is documented information identified, approved, controlled and retained?
# 8 Operation
8.1|Operational planning and control|Are BCMS processes planned, controlled and documented, including outsourced ones?
8.2.2|Business impact analysis|Is there a business impact analysis with impact types, maximum tolerable periods, recovery time objectives, priorities and dependencies?
8.2.3|Risk assessment|Are risks of disruption to prioritized activities identified, analysed and evaluated?
8.3|Continuity strategies and solutions|Are strategies and solutions selected and resourced based on the impact analysis and risk assessment?
8.4.2|Response structure|Is there a response structure with competent teams, thresholds and responsibilities?
8.4.3|Warning and communication|Are there documented procedures for warning and communicating during a disruption?
8.4.4|Business continuity plans|Are there documented, usable continuity plans with roles, activation criteria, actions and resources?
8.4.5|Recovery|Are there documented processes to restore and return activities from temporary measures?
8.5|Exercise programme|Are plans exercised and tested at planned intervals, with reports, findings and follow-up?
8.6|Evaluation of documentation and capabilities|Are impact analyses, plans, procedures and supplier capabilities evaluated and updated?
# 9 Performance evaluation
9.1|Monitoring, measurement, analysis and evaluation|Is BCMS performance monitored and evaluated, with evidence retained?
9.2|Internal audit|Is there an internal audit programme with impartial auditors and retained evidence?
9.3|Management review|Does top management review the BCMS at planned intervals with documented results?
# 10 Improvement
10.1|Nonconformity and corrective action|Are nonconformities corrected, causes addressed and records retained?
10.2|Continual improvement|Is the BCMS continually improved?
`);
