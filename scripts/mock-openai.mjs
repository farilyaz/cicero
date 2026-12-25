// A local stand-in for the OpenAI API, for tests and UI work without a key.
// It follows fixed rules, and misbehaves on purpose: it skips a requirement once and invents a quote for A.8.24.
import http from "node:http";
import { pathToFileURL } from "node:url";

const usage = { input_tokens: 1000, input_tokens_details: { cached_tokens: 800 }, output_tokens: 200, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 1200 };

function judge(input, state) {
  const sources = [...input.matchAll(/<source id="(\d+)"[^>]*>\n([\s\S]*?)\n<\/source>/g)].map((m) => ({ id: +m[1], text: m[2] }));
  const cite = (needle) => { const s = sources.find((x) => x.text.includes(needle)); return s ? [{ source: s.id, quote: needle }] : []; };
  const rules = {
    "5.2": ["C", "The policy was approved by the Chief Executive on 12 January 2026.", cite("Approved by Mara Oduya, Chief Executive, on 12 January 2026")],
    "A.5.15": ["NC_MINOR", "Access reviews were done in February and August 2026 only.", [...cite("must be reviewed every quarter by the system owner"), ...cite("2026-08-28 | Production AWS")], "The policy requires quarterly reviews, but only two were done.", "Carry out and record access reviews every quarter."],
    "A.6.3": ["NC_MINOR", "Training was delivered but missed both targets.", cite("61 of 84 employees completed the course (73%)"), "Completion was 73% against a 95% target.", "Schedule a follow-up session and measure the results again."],
    "A.8.13": ["C", "Backups run nightly and the last restore test passed on 9 September 2026.", cite("A restore test is carried out every six months")],
    "A.8.5": ["O", "Multi-factor authentication is mandatory for everyone.", cite("Multi-factor authentication is mandatory for all staff"), "No configuration record was supplied.", "Keep a record of the enforced setting."],
    "A.8.24": ["C", "Encryption is in place.", [{ source: sources[0]?.id ?? 0, quote: "All customer data is encrypted with AES-256 at rest" }]],
    "A.8.30": ["NA", "Larkfield does not outsource software development.", cite("Larkfield does not outsource software development")],
  };
  let items = [...input.slice(input.lastIndexOf("</source>")).matchAll(/^id (\d+) \| (\S+)/gm)];
  if (!state.skipped && items.length > 1) { state.skipped = true; items = items.slice(1); }
  return { findings: items.map(([, id, ref]) => { const [verdict, comment, evidence, gap = "", recommendation = ""] = state.script?.[ref]?.shift() ?? rules[ref] ?? ["NE", "Nothing in the documents covers this.", [], "No document or record was supplied.", "Provide a document or record that covers this."]; return { id: +id, unproven: [], verdict, comment, gap, recommendation, evidence }; }) };
}

function structured(name, input, state) {
  if (name === "judgement") return judge(input, state);
  if (name === "sweep") return { missed: (state.missed ?? []).map((m) => ({ ...m, id: +(new RegExp(`^id (\\d+) \\| ${m.ref.replaceAll(".", "\\.")} `, "m").exec(input)?.[1] ?? 0) })) };
  if (name === "homes") {
    const ids = new Map([...input.matchAll(/^id (\d+) \| (\S+)/gm)].map((m) => [m[2], +m[1]]));
    return { findings: [...ids].map(([ref, id]) => { const h = state.homes?.[ref]; return { id, failure: "", asked: h?.asked ?? "", home: ids.get(h?.home) ?? id }; }) };
  }
  if (name === "comparisons") return { pairs: [], checks: [], ...state.plan };
  if (name === "reading") {
    const policy = input.includes("employs 84 people");
    return { type: policy ? "Security policy" : "Company record", summary: "A document supplied for the audit.", facts: { address: policy ? "14 Weir Street, Leeds LS1 4AB" : null, employees: policy ? "84" : null, users: null, servers: null, workstations: null, email: null, phone: null, representative: policy ? "Tomas Reyl" : null, scope: policy ? "design, development, hosting and support of the Larkfield Insights platform" : input.includes("restore test") ? "Database backup and recovery" : null, exclusions: policy ? "8.30 Outsourced development" : null, brief: null }, steering: [] };
  }
  if (name === "answers") {
    const s = [...input.matchAll(/<source id="(\d+)"[^>]*>\n([\s\S]*?)\n<\/source>/g)].find((m) => m[2].includes("Multi-factor authentication is mandatory"));
    const own = [...input.matchAll(/<source id="(\d+)"[^>]*>\n([\s\S]*?)\n<\/source>/g)].find((m) => m[2].includes("Every quarter, without exception"));
    return { answers: [...input.matchAll(/^id (\d+) \| (.*)/gm)].map(([, id, q]) => /multi-factor/i.test(q) && s
      ? { id: +id, status: "answered", answer: "Yes. The Access Control Policy makes multi-factor authentication mandatory for all staff.", evidence: [{ source: +s[1], quote: "Multi-factor authentication is mandatory for all staff" }] }
      : /access rights/i.test(q) && own ? { id: +id, status: "answered", answer: "Every quarter.", evidence: [{ source: +own[1], quote: "Every quarter, without exception" }] }
      : { id: +id, status: "no_evidence", answer: "The documents do not cover this.", evidence: [] }) };
  }
  if (name === "requests") { // The last gap is left out on purpose: the app has to notice.
    const ids = [...input.matchAll(/^id (\d+) \|/gm)].map((m) => +m[1]).slice(0, -1);
    return { plan: ["Risk treatment plan", "Policy register"], requests: [{ item: "Risk treatment plan", detail: "Shows each risk, its owner and the chosen treatment.", ids: [...ids.slice(0, 4), 99999] }, { item: "Policy register", detail: "Lists every policy with its owner and last review.", ids: ids.slice(4) }] };
  }
  if (name === "conclusion") return { summary: "The main controls exist on paper, but most requirements could not be verified from the documents supplied.", strengths: ["Backups are tested and meet the recovery target."], priorities: ["A.5.15: review access every quarter.", "A.6.3: run follow-up training."] };
  return { pages: [{ page: 1, text: "Transcribed page." }] };
}

function assistant(input) {
  const last = input[input.length - 1];
  if (last.type === "function_call_output") return { text: `Done. The tool returned ${last.output.length} characters.` };
  // Tests name the tool to call, with its arguments.
  const named = /^TOOL (\w+) (\{.*\})$/m.exec(last.content);
  if (named) return { call: { name: named[1], args: JSON.parse(named[2]) } };
  const page = /\/audits\/(\w{8})/.exec(last.content)?.[1];
  const call = (name, args) => ({ call: { name, args } });
  if (/start|run/i.test(last.content) && page) return call("start_audit", { audit_id: page, gaps_only: /gap/i.test(last.content) });
  if (/A\.5\.15/.test(last.content) && page) return call("open_page", { page: "audit", audit_id: page, tab: null, ref: "A.5.15" });
  if (/scope/i.test(last.content) && page) return call("update_details", { audit_id: page, fields: [{ field: "leadAuditor", value: "Test Auditor" }] });
  return { text: "**Hello.** I can:\n- run audits\n- open findings" };
}

export function createMock({ delay = 0 } = {}) {
  const state = { skipped: false, bodies: [] };
  const server = http.createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    if (delay) await new Promise((r) => setTimeout(r, delay));
    const json = (o, code = 200) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
    if (req.method === "GET") return json({ id: req.url.split("/").pop(), object: "model" });
    if (!raw) return json({}); // a browser looking in
    const body = JSON.parse(raw);
    if (!body.stream && Array.isArray(body.input)) { const c = body.input[0].content; body.shared = c[0].prompt_cache_breakpoint ? c[0].text : ""; if (body.shared) body.input = c.map((x) => x.text).join(""); }
    state.bodies.push(body);
    if (!body.stream) {
      const input = typeof body.input === "string" ? body.input : "";
      const text = JSON.stringify(structured(body.text.format.name, input, state));
      return json({ id: "r", object: "response", status: "completed", model: body.model, usage, output: [{ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: [] }] }] });
    }
    const a = assistant(body.input);
    res.writeHead(200, { "content-type": "text/event-stream" });
    const send = (e) => res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
    if (a.text) for (const w of a.text.split(/(?<= )/)) send({ type: "response.output_text.delta", delta: w, item_id: "m", output_index: 0, content_index: 0 });
    const output = a.call ? [{ type: "function_call", id: "fc", call_id: "c1", name: a.call.name, arguments: JSON.stringify(a.call.args), status: "completed" }] : [{ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "output_text", text: a.text, annotations: [] }] }];
    send({ type: "response.completed", response: { id: "r", object: "response", status: "completed", output, usage } });
    res.end();
  });
  return { server, state };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createMock({ delay: 250 }).server.listen(4320, "127.0.0.1", () => console.log("Mock OpenAI API on http://127.0.0.1:4320/v1"));
}
