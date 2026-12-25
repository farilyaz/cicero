// Scores the grading against a made-up company with planted failures. It uses the real AI, about $0.02 to $0.05 a run:
//   SITE=http://localhost:4310 npm run score -- <gdpr or soc2> <runs> [existing audit id]
// Delete the test audit afterwards.
// Use a copy that runs on your own computer. A hosted one pays about 20 storage writes a run, and Vercel's free plan locks
// all storage for 30 days after 2,000 in a month.
const B = process.env.SITE;
if (!B) { console.error("Set SITE to the address of a running Cicero."); process.exit(1); }
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(B) && process.env.USE_HOSTED !== "yes") { console.error("This would use up the hosted site’s storage allowance. Run Cicero locally, or set USE_HOSTED=yes."); process.exit(1); }
const [which = "gdpr", runs = 1, given] = process.argv.slice(2);
if (!["gdpr", "soc2"].includes(which)) { console.error("Choose gdpr or soc2."); process.exit(1); }
const { framework, company, leaveOut, docs, key, planted } = await import(`./score/${which}.mjs`);
const json = async (p, o) => (await fetch(B + p, o)).json();

let id = given;
if (!id) {
  id = (await json("/api/audits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ framework, company, leaveOut }) })).id;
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
  const failed = d.findings.filter((f) => f.verdict.startsWith("NC")).map((f) => `${f.comment} ${f.gap} ${f.evidence.map((e) => e.quote).join(" ")}`).join("\n");
  for (const [what, words] of Object.entries(planted)) if (!words.test(failed)) console.log(` MISSED: ${what}`);
  for (const f of wrong) console.log(` ${f.ref} is ${f.verdict}, expected ${key[f.ref].join("/")}\n    ${f.comment}\n    Gap: ${f.gap}`);
  if (process.env.ALL) for (const f of d.findings) console.log(" ", f.ref, f.verdict, (f.gap || f.comment).slice(0, 170));
  if (process.env.ALL) console.log(d.audit.conclusion, d.audit.requests);
}
