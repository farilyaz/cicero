import type { Requirement } from "./parse.ts";
import { iso27001 } from "./iso27001.ts";
import { soc2 } from "./soc2.ts";
import { iso9001, iso14001, iso45001, iso22301 } from "./management.ts";
import { hipaa, gdpr } from "./regulatory.ts";

export type { Requirement };
export type Framework = {
  id: string;
  name: string;
  short: string;
  system: string;
  about: string;
  reportTitle: string;
  kind: "iso" | "attestation" | "regulation" | "custom";
  requirements: Requirement[];
  /** Sections the user may leave out when creating the audit. */
  optional?: { key: string; label: string; test: (r: Requirement) => boolean }[];
};

const starts = (prefix: string) => (r: Requirement) => r.ref.startsWith(prefix);
const iso = { reportTitle: "CERTIFICATION AUDIT REPORT", kind: "iso" as const };

export const frameworks: Framework[] = [
  { id: "iso27001", name: "ISO/IEC 27001:2022", short: "ISO 27001", system: "ISMS", about: "Information security management, with all 93 Annex A controls", requirements: iso27001, ...iso },
  {
    id: "soc2", name: "SOC 2 Trust Services Criteria", short: "SOC 2", system: "TSC", about: "Readiness for a SOC 2 examination",
    reportTitle: "SOC 2 READINESS REPORT", kind: "attestation", requirements: soc2,
    optional: [
      { key: "availability", label: "Availability", test: starts("A1.") },
      { key: "confidentiality", label: "Confidentiality", test: starts("C1.") },
      { key: "integrity", label: "Processing integrity", test: starts("PI1.") },
      { key: "privacy", label: "Privacy", test: (r) => /^P\d/.test(r.ref) },
    ],
  },
  { id: "iso9001", name: "ISO 9001:2015", short: "ISO 9001", system: "QMS", about: "Quality management", requirements: iso9001, ...iso },
  { id: "iso14001", name: "ISO 14001:2015", short: "ISO 14001", system: "EMS", about: "Environmental management", requirements: iso14001, ...iso },
  { id: "iso45001", name: "ISO 45001:2018", short: "ISO 45001", system: "OH&S", about: "Occupational health and safety", requirements: iso45001, ...iso },
  { id: "iso22301", name: "ISO 22301:2019", short: "ISO 22301", system: "BCMS", about: "Business continuity management", requirements: iso22301, ...iso },
  { id: "hipaa", name: "HIPAA Security and Breach Rules", short: "HIPAA", system: "ePHI", about: "Safeguards for electronic health information", reportTitle: "COMPLIANCE ASSESSMENT REPORT", kind: "regulation", requirements: hipaa },
  { id: "gdpr", name: "GDPR", short: "GDPR", system: "Data protection", about: "EU personal data protection", reportTitle: "COMPLIANCE ASSESSMENT REPORT", kind: "regulation", requirements: gdpr },
  { id: "custom", name: "Custom questionnaire", short: "Custom", system: "Custom criteria", about: "Your own Excel questions become the requirements", reportTitle: "AUDIT REPORT", kind: "custom", requirements: [] },
];

export const getFramework = (id: string) => frameworks.find((f) => f.id === id);
