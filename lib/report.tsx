import path from "node:path";
import { Fragment, type ComponentProps, type ReactNode } from "react";
import { Document, Font, Image, Page, Path, StyleSheet, Svg, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { standings } from "./editions.ts";
import type { State } from "./audits.ts";
import { getFramework } from "./frameworks/index.ts";
import { closingTopics, countVerdicts, failures, openingTopics, outcomeOf, outcomes, verdicts, type Attendee, type Finding, type Outcome, type Verdict, progress, progressNames } from "./types.ts";

const files = path.join(process.cwd(), "node_modules/@fontsource/caladea/files");
for (const [family, subset] of [["Caladea", "latin"], ["CaladeaExt", "latin-ext"]])
  Font.register({
    family,
    fonts: ([["normal", 400], ["normal", 700], ["italic", 400], ["italic", 700]] as const).map(([fontStyle, fontWeight]) => ({
      src: path.join(files, `caladea-${subset}-${fontWeight}-${fontStyle}.woff`), fontStyle, fontWeight,
    })),
  });
Font.registerHyphenationCallback((w) => [w]);

const line = "0.75pt solid #4a4a4a";
const s = StyleSheet.create({
  page: { fontFamily: ["Caladea", "CaladeaExt"], fontSize: 9.5, paddingTop: 112, paddingBottom: 58, paddingHorizontal: 42, color: "#111" },
  header: { position: "absolute", top: 24, left: 42, right: 42, height: 66, flexDirection: "row", border: line },
  logo: { width: 104, alignItems: "center", justifyContent: "center", padding: 6 },
  footer: { position: "absolute", bottom: 24, left: 42, right: 42, height: 18, border: line, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 6, fontSize: 7.5 },
  b: { fontWeight: 700 },
  table: { borderTop: line },
  row: { flexDirection: "row", borderLeft: line },
  head: { flexDirection: "row", borderLeft: line, borderTop: line },
  cell: { borderRight: line, borderBottom: line, paddingVertical: 3, paddingHorizontal: 5 },
  bar: { borderLeft: line, borderRight: line, borderBottom: line, padding: 3, textAlign: "center", fontWeight: 700, fontSize: 10.5, backgroundColor: "#f0f0f0" },
  h: { fontSize: 13, fontWeight: 700, textAlign: "center", marginBottom: 10 },
  h2: { fontSize: 11.5, fontWeight: 700, marginTop: 16, marginBottom: 6 },
  small: { fontSize: 8, color: "#444" },
});
const red = "#c00000";
const tone: Record<Verdict, string> = { C: "#1f6b3a", O: "#8a5a00", NC_MINOR: red, NC_MAJOR: red, NE: red, NA: "#555", PENDING: "#555" };

// The font carries Latin only, so other characters are replaced instead of printing as boxes.
const t = (v: string) => v.replace(/₹/g, "INR ").replace(/[^\n\u0020-\u007e\u00a0-\u024f\u2010-\u2026\u20ac\u2122]/g, "?");
const or = (v: string) => (v.trim() ? t(v) : "Not provided");
export function date(v: string) {
  const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(v);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : t(v);
}

export type MarkKind = "tick" | "cross" | "none";
type Style = Exclude<ComponentProps<typeof View>["style"], readonly unknown[] | undefined>;
const Mark = ({ kind, color = "#111", size = 10 }: { kind: MarkKind; color?: string; size?: number }) => (
  <Svg viewBox="0 0 12 12" style={{ width: size, height: size }}>
    {kind === "tick" ? <Path d="M2 6.5 L5 9.5 L10.5 2.5" stroke={color} strokeWidth={1.6} fill="none" /> : null}
    {kind === "cross" ? <Path d="M2.5 2.5 L9.5 9.5 M9.5 2.5 L2.5 9.5" stroke={color} strokeWidth={1.6} fill="none" /> : null}
  </Svg>
);
const markOf = (v: Verdict): MarkKind => (v === "C" || v === "O" ? "tick" : v === "NC_MAJOR" || v === "NC_MINOR" ? "cross" : "none");

const Cell = ({ w, children, style = {} }: { w?: number | string; children?: ReactNode; style?: Style }) => (
  <View style={[s.cell, w == null ? { flex: 1 } : { width: w }, style]}>{typeof children === "string" ? <Text>{children}</Text> : children}</View>
);
const Pair = ({ k, v, bold = false }: { k: string; v: string; bold?: boolean }) => (
  <View style={s.row}><Cell w={140}>{k}</Cell><Cell><Text style={bold ? s.b : {}}>{v}</Text></Cell></View>
);

function Meeting({ title, attendees, topics, done }: { title: string; attendees: Attendee[]; topics: string[]; done: string[] }) {
  const people = attendees.filter((a) => a.name.trim());
  const pairs = Array.from({ length: Math.ceil(people.length / 2) }, (_, i) => [people[i * 2], people[i * 2 + 1]]);
  return (
    <View>
      <Text style={s.h}>{title}</Text>
      {pairs.length ? (
        <View style={s.table}>
          <View style={s.row}>{["Attendees", "Designation", "Attendees", "Designation"].map((h, i) => <Cell key={i}><Text style={{ fontWeight: 700, fontStyle: "italic", color: "#1f6fb5", textAlign: "center" }}>{h}</Text></Cell>)}</View>
          {pairs.map((p, i) => <View key={i} style={s.row} wrap={false}>{[p[0].name, p[0].designation, p[1]?.name ?? "", p[1]?.designation ?? ""].map((v, j) => <Cell key={j}><Text style={{ textAlign: "center" }}>{t(v)}</Text></Cell>)}</View>)}
        </View>
      ) : <Text style={s.small}>No attendees were recorded for this meeting.</Text>}
      <View style={[s.table, { marginTop: 16 }]}>
        <View style={s.row}><Cell><Text style={[s.b, { fontSize: 11 }]}>TOPICS FOR DISCUSSION</Text></Cell><Cell w={44} /></View>
        {topics.map((topic) => (
          <View key={topic} style={s.row} wrap={false}><Cell style={{ paddingVertical: 5 }}>{topic}</Cell><Cell w={44} style={{ alignItems: "center", justifyContent: "center" }}><Mark kind={done.includes(topic) ? "tick" : "none"} /></Cell></View>
        ))}
      </View>
      {done.length < topics.length ? <Text style={[s.small, { marginTop: 5 }]}>Topics without a tick have not been confirmed as discussed.</Text> : null}
    </View>
  );
}

const long = (f: Finding) => f.comment.length + f.gap.length > 2500;

function Requirement({ f }: { f: Finding }) {
  const bad = f.verdict === "NC_MAJOR" || f.verdict === "NC_MINOR" || f.verdict === "NE";
  const seen = [...new Map(f.evidence.map((e) => [`${e.document}|${e.locator}`, e.locator === "part 1 of 1" ? e.document : `${e.document} (${e.locator})`])).values()];
  // Rows stay on one page unless the text is too long to fit on one.
  return (
    <View style={s.row} wrap={long(f)}>
      <Cell w="42%"><Text style={s.b}>{t(`${f.ref} ${f.title}`)}</Text>{f.question !== f.title ? <Text>{t(f.question)}</Text> : null}</Cell>
      <Cell w={48} style={{ alignItems: "center", justifyContent: "center" }}>
        <Text style={{ fontWeight: 700, fontSize: 11, color: tone[f.verdict] }}>{verdicts[f.verdict].code}</Text>
        <Mark kind={markOf(f.verdict)} color={tone[f.verdict]} size={9} />
      </Cell>
      <Cell>
        <Text>{t(f.comment || verdicts[f.verdict].help)}</Text>
        {f.gap ? <Text style={{ color: bad ? red : "#111", marginTop: 4 }}>{t(f.gap)}</Text> : null}
        {seen.length ? <Text style={[s.small, { marginTop: 4 }]}><Text style={s.b}>Evidence: </Text>{t(seen.join("; "))}</Text> : null}
        {f.source === "you" || f.source === "assistant" ? <Text style={[s.small, { marginTop: 3, fontStyle: "italic" }]}>{f.agentVerdict !== f.verdict && f.agentVerdict !== "PENDING" ? `Result set by reviewer. Cicero's result was ${verdicts[f.agentVerdict].label}.` : "Reviewed and edited by reviewer."}</Text> : null}
      </Cell>
    </View>
  );
}

const Todo = ({ f }: { f: Finding }) => (
  <>
    <Text>{t(f.recommendation || f.gap || "None recorded.")}</Text>
    {f.action ? <Text style={[s.small, { marginTop: 3 }]}>{t([f.action.owner && `Owner: ${f.action.owner}`, f.action.due && `Due: ${date(f.action.due)}`, f.action.fixedOn && `Reported fixed: ${date(f.action.fixedOn)}`].filter(Boolean).join(". "))}</Text> : null}
  </>
);

export async function renderReport({ audit, findings, documents, logos }: State): Promise<Buffer> {
  const old = standings(documents);
  const moved = progress(findings);
  const fw = getFramework(audit.framework)!;
  const p = audit.profile;
  const standard = fw.kind === "iso" ? `${fw.name.replace("ISO/IEC", "ISO")} (${fw.system})` : fw.name;
  const counts = countVerdicts(findings);
  const outcome = outcomeOf(counts);
  const sections = [...new Set(findings.map((f) => f.section))];
  // One row for each problem, not for each requirement it breaks.
  const problems = failures(findings);
  const missing = findings.filter((f) => f.verdict === "NE"), better = findings.filter((f) => f.verdict === "O");
  // Without a date from the company, the day Cicero did the work is the date of the audit.
  const ran = (audit.run.finishedAt || audit.run.startedAt).slice(0, 10), sentence = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);
  const total = findings.length;

  const Chrome = () => (
    <>
      <View style={s.header} fixed>
        <View style={s.logo}>{logos.body ? <Image src={logos.body} style={{ maxWidth: 88, maxHeight: 52, objectFit: "contain" }} /> : <Text style={[s.b, { textAlign: "center" }]}>{t(p.auditBody) || "Cicero"}</Text>}</View>
        <View style={{ flex: 1, borderLeft: line, borderRight: line, alignItems: "center", justifyContent: "center" }}>
          <Text style={[s.b, { fontSize: 13 }]}>{fw.reportTitle}</Text>
          <Text style={{ fontSize: 11.5, fontStyle: "italic", fontWeight: 700 }}>{standard}</Text>
        </View>
        <View style={{ width: 104 }}>
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 4 }}>{logos.company ? <Image src={logos.company} style={{ maxWidth: 92, maxHeight: 36, objectFit: "contain" }} /> : <Text style={[s.b, { textAlign: "center", fontSize: 8.5 }]}>{t(audit.company)}</Text>}</View>
          <View style={{ borderTop: line, height: 16, justifyContent: "center" }}><Text style={{ textAlign: "center", fontWeight: 700, fontSize: 8.5 }} render={({ pageNumber, totalPages }) => `Page: ${pageNumber}/${totalPages}`} /></View>
        </View>
      </View>
      <View style={s.footer} fixed>
        <Text>Prepared with Cicero from documents supplied by the organization. This report is not a certificate.</Text>
        <Text style={{ width: 80, textAlign: "right" }} render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
      </View>
    </>
  );

  const choice = (rows: [string, boolean][]) => (
    <View style={[s.table, { marginBottom: 12 }]}>{rows.map(([label, on]) => <View key={label} style={s.row}><Cell w={34}><Text style={s.b}>{on ? "Yes" : ""}</Text></Cell><Cell>{label}</Cell></View>)}</View>
  );

  const doc = (
    <Document title={`${fw.short} report, ${audit.company}`} author={p.leadAuditor || "Cicero"} creator="Cicero" producer="Cicero">
      <Page size="A4" style={s.page}>
        <Chrome />
        <View style={{ marginTop: 150, alignItems: "center" }}>
          <Text style={{ fontSize: 17, fontWeight: 700 }}>{fw.reportTitle}</Text>
          <Text style={{ fontSize: 15, fontWeight: 700, marginTop: 20 }}>{audit.auditType}</Text>
          <Text style={{ fontSize: 11.5, marginTop: 34 }}><Text style={s.b}>Audited company: </Text>{t(audit.company)}</Text>
          <View style={[s.table, { width: 420, marginTop: 50 }]}>
            {[["", "Name and Surname", "Date"], ["Report prepared by Lead auditor", t(p.leadAuditor), date(p.preparedDate)], ["Reviewed by", t(p.reviewer), date(p.reviewedDate)]].map((r, i) => (
              <View key={i} style={s.row}>{r.map((c, j) => <Cell key={j} style={{ minHeight: 22, justifyContent: "center" }}><Text style={{ textAlign: "center", fontWeight: i === 0 || j === 0 ? 700 : 400 }}>{c}</Text></Cell>)}</View>
            ))}
          </View>
        </View>
      </Page>

      <Page size="A4" style={s.page}><Chrome /><Meeting title="OPENING MEETING" attendees={p.attendees} topics={openingTopics} done={p.openingTopics} /></Page>

      <Page size="A4" style={s.page}>
        <Chrome />
        <View style={s.table}>
          <Pair k="Name of the Organization" v={t(audit.company)} bold />
          {([["Address", p.address], ["Site Address (if any)", p.siteAddress], ["No. of Employees", p.employees], ["No. of Users", p.users], ["No. of Servers", p.servers], ["No. of Workstations", p.workstations], ["Email", p.email], ["Management representative", p.representative], ["Telephone", p.phone], ["Scope", sentence(p.scope)], ["EA Code/Technical Category", p.eaCode], ["Exclusions", p.exclusions], ["Audit Team", p.auditTeam], ["Date of Audit", date(p.auditDate || ran)], ["Brief about the organization", p.brief], ["Audit Objective", p.objective]] as const).map(([k, v]) => <Pair key={k} k={k} v={or(v)} />)}
        </View>
        <View style={[s.table, { marginTop: 14 }]} wrap={false}>
          <Text style={[s.bar, { textAlign: "left" }]}>Audit Duration and Changes</Text>
          {([["Are quoted man-days adequate?", p.manDaysAdequate], ["Any change in employee detail since the last audit?", p.changeEmployees], ["Any change in scope since the last audit?", p.changeScope], ["Any additional information regarding change since the last audit?", p.changeOther]] as const).map(([k, v]) => <View key={k} style={s.row}><Cell>{k}</Cell><Cell w={120}>{or(v)}</Cell></View>)}
        </View>
        <View wrap={false}>
          <Text style={s.h2}>Type of audit</Text>
          {choice(["Gap assessment", "Stage 1 audit", "Stage 2 audit", "1st surveillance audit", "2nd surveillance audit", "Recertification audit", "Internal audit"].map((x) => [x, x === audit.auditType]))}
        </View>
      </Page>

      <Page size="A4" style={s.page}>
        <Chrome />
        <View>
          <View style={s.head} fixed>
            <Cell w="42%"><Text style={s.b}>{t(fw.short)} Requirements</Text></Cell>
            <Cell w={48}><Text style={[s.b, { fontSize: 8, textAlign: "center" }]}>C/O/NC</Text></Cell>
            <Cell><Text style={[s.b, { textAlign: "center" }]}>Comments</Text></Cell>
          </View>
          {sections.map((name) => {
            const [first, ...rest] = findings.filter((f) => f.section === name);
            // The heading travels with its first row, so it never sits alone at the foot of a page.
            return (
              <View key={name}>
                <View wrap={long(first)}><Text style={s.bar}>{t(name)}</Text><Requirement f={first} /></View>
                {rest.map((f) => <Requirement key={f.id} f={f} />)}
              </View>
            );
          })}
        </View>
        <Text style={[s.small, { marginTop: 6 }]}>C: conforms. O: conforms, with an opportunity for improvement. NC: nonconformity. NE: not evidenced in the documents supplied. NA: not applicable.</Text>
      </Page>

      <Page size="A4" style={s.page}>
        <Chrome />
        <Text style={s.h}>AUDIT CONCLUSION</Text>
        <Text style={{ border: line, padding: 6, fontStyle: "italic", marginBottom: 12 }}>
          {`Requirements assessed: ${total - counts.PENDING} of ${total}. Major nonconformities: ${counts.NC_MAJOR}. Minor nonconformities: ${counts.NC_MINOR}.${problems.length && problems.length < counts.NC_MAJOR + counts.NC_MINOR ? ` These come from ${problems.length} ${problems.length === 1 ? "problem that breaks" : "problems, some of which break"} more than one requirement.` : ""} Not evidenced: ${counts.NE}. Opportunities for improvement: ${counts.O}. Conforming: ${counts.C}. Not applicable: ${counts.NA}.`}
        </Text>
        {audit.conclusion ? (
          <View style={{ marginBottom: 12 }}>
            <Text>{t(audit.conclusion.summary)}</Text>
            {audit.conclusion.strengths.length ? <Text style={s.h2}>Strengths</Text> : null}
            {audit.conclusion.strengths.map((x, i) => <Text key={i} style={{ marginBottom: 2 }}>• {t(x)}</Text>)}
            {audit.conclusion.priorities.length ? <Text style={s.h2}>Priorities</Text> : null}
            {audit.conclusion.priorities.map((x, i) => <Text key={i} style={{ marginBottom: 2 }}>{i + 1}. {t(x)}</Text>)}
          </View>
        ) : null}
        <View wrap={false}>
        <Text style={s.h2}>Recommendation</Text>
        <View style={s.table}>
          {(["complies", "minor", "evidence", "major", ...(outcome === "incomplete" ? ["incomplete"] : [])] as Outcome[]).map((o) => (
            <View key={o} style={s.row} wrap={false}>
              <Cell w={34} style={o === outcome ? { backgroundColor: o === "complies" ? "#6fae45" : o === "minor" ? "#e0a92e" : "#c0392b" } : {}}><Text style={{ fontWeight: 700, color: "#fff" }}>{o === outcome ? "Yes" : ""}</Text></Cell>
              <Cell><Text><Text style={s.b}>{outcomes[o].title}: </Text>{outcomes[o].text}</Text></Cell>
            </View>
          ))}
        </View>
        </View>
      </Page>

      {moved.compared && audit.run.status === "done" ? (
        <Page size="A4" style={s.page}>
          <Chrome />
          <Text style={s.h}>{`PROGRESS SINCE THE PREVIOUS CHECK${audit.run.previous ? ` (${date(audit.run.previous.slice(0, 10))})` : ""}`}</Text>
          <Text style={{ border: line, padding: 6, marginBottom: 12 }}>{`Of ${moved.closed.length + moved.open.length + moved.excluded.length + moved.worse.filter((f) => f.prior === "NE" || f.prior === "NC_MINOR").length} requirements that were not met or not evidenced at the previous check, ${moved.closed.length} ${moved.closed.length === 1 ? "is" : "are"} now met. New or worse results: ${moved.worse.length}.`}</Text>
          {(["closed", "worse", "open", "excluded"] as const).map((k) => { const same = moved[k].filter((f) => f.prior === f.verdict), rows = moved[k].filter((f) => f.prior !== f.verdict); return moved[k].length ? (
            <Fragment key={k}>
              <Text style={s.h2} minPresenceAhead={60}>{progressNames[k]} ({moved[k].length})</Text>
              {rows.length ? <View>
                <View style={s.head} fixed>{([["Ref", 62], ["Requirement", undefined], ["Before", 90], ["Now", 90]] as const).map(([h, w]) => <Cell key={h} w={w}><Text style={s.b}>{h}</Text></Cell>)}</View>
                {rows.map((f) => <View key={f.id} style={s.row} wrap={false}><Cell w={62}><Text style={s.b}>{t(f.ref)}</Text></Cell><Cell>{t(f.title)}</Cell><Cell w={90}>{verdicts[f.prior!].label}</Cell><Cell w={90}><Text style={{ color: tone[f.verdict], fontWeight: 700 }}>{verdicts[f.verdict].label}</Text></Cell></View>)}
              </View> : null}
              {/* The register of findings gives these in full. */}
              {same.length ? <Text style={{ marginTop: rows.length ? 6 : 0 }}>With the same result as before: {t(same.map((f) => f.ref).join(", "))}.</Text> : null}
            </Fragment>
          ) : null; })}
        </Page>
      ) : null}

      {problems.length + missing.length + better.length ? (
        <Page size="A4" style={s.page}>
          <Chrome />
          <Text style={s.h}>REGISTER OF FINDINGS</Text>
          {problems.length ? (
            <>
            <Text style={[s.h2, { marginTop: 0 }]} minPresenceAhead={80}>Problems to correct ({problems.length})</Text>
            <View>
              <View style={s.head} fixed>{([["Ref", 62], ["Grade", 62], ["Problem", undefined], ["Recommended action", 180]] as const).map(([h, w]) => <Cell key={h} w={w}><Text style={s.b}>{h}</Text></Cell>)}</View>
              {problems.map(([f, ...also]) => {
                const verdict = [f, ...also].some((x) => x.verdict === "NC_MAJOR") ? "NC_MAJOR" : f.verdict;
                return (
                  <View key={f.id} style={s.row} wrap={long(f)}>
                    <Cell w={62}><Text style={s.b}>{t(f.ref)}</Text></Cell>
                    <Cell w={62}><Text style={{ color: tone[verdict], fontWeight: 700 }}>{verdicts[verdict].label}</Text></Cell>
                    <Cell><Text style={s.b}>{t(f.title)}</Text><Text>{t(f.gap || f.comment)}</Text>{also.length ? <Text style={[s.small, { marginTop: 3 }]}>Also breaks {t(also.map((x) => x.ref).join(", "))}</Text> : null}</Cell>
                    <Cell w={180}><Todo f={f} /></Cell>
                  </View>
                );
              })}
            </View>
            </>
          ) : null}
          {([["Evidence still needed", "What to supply", missing], ["Opportunities for improvement", "Suggestion", better]] as const).map(([title, what, list]) => list.length ? (
            <Fragment key={title}>
            <Text style={s.h2} minPresenceAhead={80}>{title} ({list.length})</Text>
            <View>
              <View style={s.head} fixed><Cell w={62}><Text style={s.b}>Ref</Text></Cell><Cell w="36%"><Text style={s.b}>Requirement</Text></Cell><Cell><Text style={s.b}>{what}</Text></Cell></View>
              {list.map((f) => <View key={f.id} style={s.row} wrap={false}><Cell w={62}><Text style={s.b}>{t(f.ref)}</Text></Cell><Cell w="36%">{t(f.title)}</Cell><Cell><Todo f={f} /></Cell></View>)}
            </View>
            </Fragment>
          ) : null)}
        </Page>
      ) : null}

      <Page size="A4" style={s.page}>
        <Chrome />
        <Text style={s.h}>{fw.kind === "iso" ? "DETAILS FOR CERTIFICATE PRINTING" : "DETAILS AND DECLARATIONS"}</Text>
        <View style={s.table}>
          <Pair k="Organization name" v={t(audit.company)} /><Pair k="Physical location(s)" v={or(p.address)} /><Pair k="Scope" v={or(sentence(p.scope))} />
          <Pair k="Next audit type" v={or(p.nextAuditType)} /><Pair k="Next audit date" v={or(date(p.nextAuditDate))} />
        </View>
        <View style={[s.table, s.row, { marginTop: 18 }]} wrap={false}>
          {([["Auditor declares that all the documents shall be kept confidential.", "Reviewer", p.reviewer], ["Client declares that they agree with the audit report, including next audit schedule, nonconformities and recommendations, and have received a copy of the report.", "Client representative", p.representative]] as const).map(([text, role, name]) => (
            <Cell key={role} style={{ minHeight: 150 }}><Text>{text}</Text><Text style={[s.b, { marginTop: 14 }]}>{role}</Text><Text>Name: {t(name)}</Text><Text style={{ marginTop: 6 }}>Signature:</Text></Cell>
          ))}
        </View>
        <Text style={s.h2} minPresenceAhead={60}>Documents reviewed</Text>
        <View>
          <View style={s.head} fixed><Cell><Text style={s.b}>File</Text></Cell><Cell><Text style={s.b}>Type</Text></Cell></View>
          {documents.filter((d) => d.status === "ready").map((d) => <View key={d.id} style={s.row} wrap={false}><Cell>{t(d.name)}</Cell><Cell>{t((d.docType || (d.kind === "questionnaire" ? "Questionnaire" : "Not classified")) + ({ older: " (older version, not in force)", draft: " (draft, not in force)", unsure: " (version in force not clear)", "": "" })[old.get(d.id)?.kind ?? ""])}</Cell></View>)}
        </View>
      </Page>

      <Page size="A4" style={s.page}><Chrome /><Meeting title="CLOSING MEETING" attendees={p.attendees} topics={closingTopics} done={p.closingTopics} /></Page>
    </Document>
  );
  return renderToBuffer(doc);
}
