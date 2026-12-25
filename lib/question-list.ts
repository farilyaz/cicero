/**
 * Reads questions that stand below each other as plain text, as in many questionnaires made in Word or saved as PDF.
 * What stands under a question may be its answer or the next heading. A heading taken for an answer puts words in the
 * company's mouth, so in doubt a line is left out.
 */
export type Listed = { ref: string; question: string; given: string; /** A short line right below an unanswered question, taken for a heading. */ passed?: string };
type Block = { ref: string; letter: boolean; lines: string[]; tail: string[] };

const NUMBER = /^(?:(Q(?:uestion)?[ .#-]*\d+(?:\.\d+)*[a-z]?|[A-Z]{1,5}[-.]\d+(?:[-.]\d+)*|\d{1,3}(?:\.\d{1,3})*[a-z]?)(?:[.):]+\s*|\s+)|(?=\())(?=\S)/i;
const LETTER = /^\(?([a-z]|[ivx]{1,4})[.)]\s+/i, BULLET = /^[•·●○▪■*–-]\s+/;
const ASKS = /^(?:is|are|was|were|do|does|did|has|have|had|can|could|will|would|should|may|must|how|what|when|where|which|who|whom|whose|why)\b/i;
const TELLS = /^(?:please|describe|provide|list|explain|state|confirm|specify|indicate|outline|detail|identify|give|attach|summari[sz]e|name)\b/i;
const MORE = /^(?:please|if|describe|provide|explain|attach|specify|when|for example|e\.g|including|and|or|\()/i;
const LABEL = /^(?:(?:vendor|supplier|company|your|our)(?:['’]s)? )?(?:answer|response|reply|comments?)\s*[:.–-]\s*|^A\s*[:.](?:\s+|$)|^(?:answer|response)$/i;
const VERDICT = /^(?:yes|no|n\/a|not applicable|partly|partially|none|in progress|planned)\b/i;
const TICKED = "(?:☑|☒|✓|✔|✅|\\[x\\]|\\[ticked\\])", EMPTY = "(?:☐|□|\\[ ?\\]|\\[not ticked\\])";

/** What was filled in: ticked choices by name, and nothing for a line to write on. */
function filled(s: string): string {
  let t = s.replace(LABEL, "").replace(/click or tap (?:here )?to enter (?:text|a date)\.?|choose an item\.?/gi, "").replace(/_{2,}|\.{4,}|…{2,}/g, " ");
  // "Yes ☐ No ☒" has its boxes behind the words, "☐ Yes ☒ No" in front of them.
  const boxes = new RegExp(`${TICKED}|${EMPTY}`, "i").test(t);
  const behind = boxes && new RegExp(`^\\s*[^☐□☑☒✓✔✅[]*[\\p{L}\\p{N}/][^☐□☑☒✓✔✅[]*(?:${TICKED}|${EMPTY})`, "iu").test(t) && new RegExp(`(?:${TICKED}|${EMPTY})\\s*$`, "i").test(t);
  if (behind) t = [...t.matchAll(new RegExp(`([^☐□☑☒✓✔✅[]*)(${TICKED}|${EMPTY})`, "gi"))].filter((m) => new RegExp(TICKED, "i").test(m[2])).map((m) => m[1].trim()).join(" and ");
  else if (boxes) {
    // An unticked box takes its word with it, up to the next box.
    t = t.replace(new RegExp(`${EMPTY}[^☐□☑☒✓✔✅[]*`, "gi"), " ").replace(new RegExp(TICKED, "gi"), " ");
  }
  t = t.replace(/\s+/g, " ").replace(/^[|:\s–-]+|[|\s]+$/g, "");
  // "Yes / No" printed for the reader to choose from is no answer.
  return /^(?:yes|no|n\/a|partial(?:ly)?|partly|not applicable)(?:\s*[/|,]\s*|\s+or\s+|\s+)(?:(?:yes|no|n\/a|partial(?:ly)?|partly|not applicable)(?:\s*[/|,]\s*|\s+or\s+|\s+|$))+$/i.test(`${t} `) ? "" : t;
}

/** Cuts "Is MFA used? Yes, everywhere" in two. A request such as "If so, how?" still belongs to the question. */
function cut(s: string): [string, string] {
  let end = s.indexOf("?") + 1;
  if (!end) return [s, ""];
  for (;;) {
    const rest = s.slice(end).trimStart();
    const next = rest.indexOf("?"), stop = /[.:](?:\s|$)/.exec(rest)?.index ?? -1;
    if (!rest || !(MORE.test(rest) || (ASKS.test(rest) && next >= 0))) break;
    const to = next >= 0 && (stop < 0 || next < stop) ? next : stop >= 0 ? stop : rest.length - 1;
    end = s.length - rest.length + to + 1;
  }
  return [s.slice(0, end).trim(), s.slice(end).trim()];
}
const heading = (s: string) => s.split(" ").length <= 7 && !/[.!?;,:](?:\s|$)/.test(s) && /^[\p{Lu}\d]/u.test(s) && !VERDICT.test(s);

/** Lines that stand at the top or foot of several pages belong to the paper, not to the questions. */
function withoutEdges(pages: string[][]): string[] {
  const key = (s: string) => s.replace(/\d+/g, "#").toLowerCase(), seen = new Map<string, number>();
  // A sentence at the edge of two pages is more likely the same answer given twice.
  const own = (s: string) => VERDICT.test(s) || s.includes("?") || (/[.]$/.test(s) && !/©|copyright|confidential|all rights/i.test(s));
  const place = (p: string[], i: number) => (i < 2 ? `top ${i}` : i >= p.length - 2 ? `foot ${p.length - i}` : "");
  const edges = (p: string[]) => new Set(p.flatMap((s, i) => (place(p, i) && !own(s) ? [`${place(p, i)} ${key(s)}`] : [])));
  if (pages.length > 1) for (const p of pages) for (const k of edges(p)) seen.set(k, (seen.get(k) ?? 0) + 1);
  return pages.flatMap((p) => p.filter((s, i) => !(/^(?:page\s*)?\d+(?:\s*(?:of|\/)\s*\d+)?$/i.test(s) || (!!place(p, i) && !own(s) && (seen.get(`${place(p, i)} ${key(s)}`) ?? 0) > 1))));
}

/** `wrapped` says that a line ends where the paper ends, as in a PDF. In Word each line is a whole paragraph, and "# " marks a heading. */
export function listedQuestions(pages: string[], wrapped: boolean): Listed[] {
  const lines = withoutEdges(pages.map((p) => p.split("\n").map((l) => l.replace(/ \| /g, " ").replace(/\s+/g, " ").trim().slice(0, 4000)).filter(Boolean)));
  const blocks: Block[] = [];
  let now = null as Block | null, open = false;
  const loose: string[] = [];
  const start = (ref: string, letter: boolean, text: string) => { now = { ref, letter, lines: [text], tail: [] }; blocks.push(now); open = wrapped && !text.includes("?") && !(TELLS.test(text) && /[.:]$/.test(text)); };
  for (const raw of lines) {
    const titled = raw.startsWith("# "), s = titled ? raw.slice(2).trim() : raw, no = NUMBER.exec(s)?.[1] ? NUMBER.exec(s) : null, letter = no ? null : LETTER.exec(s), bullet = no || letter ? null : BULLET.exec(s);
    const text = s.slice((no ?? letter ?? bullet)?.[0].length ?? 0), asks = text.includes("?") || ASKS.test(text) || TELLS.test(text), at: Block | null = now;
    if (LABEL.test(s) && at) { open = false; at.tail.push(s); continue; }
    // "… was on / 3 November 2026" goes on with the line above.
    const beside = at?.lines.at(-1) ?? "", above = at?.tail.at(-1) ?? (beside.includes("?") ? beside : ""), goesOn = wrapped && /^\d+ /.test(s) && !asks && above.length >= 45 && !/[.!?:]$/.test(above);
    if (no && !goesOn && !(open && /^\d/.test(s) && !/^\d+(?:\.\d+)*[.):]/.test(s) && !asks)) { start(no[1].replace(/^question\s*/i, "Q"), false, text); continue; }
    if ((letter || bullet) && (text.includes("?") || (letter && asks))) { start(letter?.[1] ?? "", true, text); continue; }
    if (titled && !text.includes("?")) { now = null; open = false; continue; }
    // The rest of a line that did not fit on the paper.
    if (open && at && !letter && !bullet && !(/^\p{Lu}/u.test(text) && ((ASKS.test(text) && !ASKS.test(at.lines[0])) || (at.lines.at(-1)!.length < 45 && (asks || heading(text) || VERDICT.test(text)))))) {
      at.lines.push(text);
      if (text.includes("?") || (TELLS.test(at.lines[0]) && /[.:]$/.test(text))) open = false;
      continue;
    }
    open = false;
    // A question without a number shows only on its last line that it is one, so its first lines are taken back.
    if (wrapped && text.includes("?") && /^[\p{Ll}\d]/u.test(text)) {
      const pool = at ? at.tail : loose, from = pool.findLastIndex((l) => /^\p{Lu}/u.test(l));
      if (from >= 0 && pool.length - from <= 3 && pool.slice(from).every((l) => l.length >= 45 && !/[.!?:]$/.test(l)) && !VERDICT.test(pool[from])) { start("", false, [...pool.splice(from), text].join(" ")); continue; }
    }
    if (text.includes("?") && !VERDICT.test(text) && /^[\p{Lu}"“(]/u.test(text)) { start("", false, text); continue; }
    if (ASKS.test(text) && text.endsWith(":")) { start("", false, text); continue; }
    if (wrapped && ASKS.test(text) && /^\p{Lu}/u.test(text) && text.length >= 45) { start("", false, text); continue; }
    (at ? at.tail : loose).push(raw);
  }
  const made = blocks.map((b) => {
    const whole = b.lines.join(" "), [question, rest] = cut(whole);
    return { ...b, question, beside: !!rest, tail: rest ? [rest, ...b.tail] : b.tail, asks: question.includes("?") || ((!!b.ref || b.letter) && (TELLS.test(question) || ASKS.test(question))) || (ASKS.test(question) && question.endsWith(":")) };
  });
  // Some questionnaires hold statements to agree with, and ask nothing.
  let found = made.filter((b) => b.asks);
  if (found.length < 3) { const stated = made.filter((b) => b.ref && (b.asks || b.question.split(" ").length >= 5)); if (stated.length > found.length && stated.length >= 3) found = stated; }
  const sure = (l: string) => LABEL.test(l) || VERDICT.test(filled(l)) || BULLET.test(l) || !heading(l);
  const answers = found.filter((b) => b.tail.some((l) => sure(l) && filled(l))).length >= found.length / 2;
  const out: Listed[] = [];
  let parent: { ref: string; question: string } | null = null;
  for (const b of found) {
    const under = b.tail.find((l) => !/^(?:if|please)\b/i.test(l)) ?? "";
    // "If yes, give the date" is printed on the form. A short heading with a sentence below it opens the next section.
    while (b.tail.length && /^(?:if|please)\b/i.test(b.tail[0])) b.tail.shift();
    if (!b.beside && b.tail.length > 1 && b.tail[0].length < 45 && heading(b.tail[0]) && !heading(b.tail[1]) && !LABEL.test(b.tail[1]) && !BULLET.test(b.tail[1])) b.tail.length = 0;
    // The next heading comes last, so everything above a line that is surely an answer belongs to the answer.
    const last = b.tail.findLastIndex((l, i) => sure(l) || (i > 0 && LABEL.test(b.tail[i - 1]) && !filled(b.tail[i - 1])));
    // A section's introduction stands below a heading, and an instruction tells what to do. A plain sentence is an answer.
    const written = !!b.tail[0] && !heading(b.tail[0]) && !MORE.test(b.tail[0]) && !TELLS.test(b.tail[0]);
    const next = b.tail.findIndex((l, i) => i > 0 && heading(l) && /[.!?]$/.test(b.tail[i - 1]) && !LABEL.test(l)), stop = next < 0 ? last + 1 : Math.min(next, last + 1);
    const marked = answers || written || b.tail.some((l) => LABEL.test(l) || VERDICT.test(filled(l)) || new RegExp(TICKED, "i").test(l));
    const given = marked ? b.tail.slice(0, stop).map((l) => filled(l.replace(BULLET, ""))).filter(Boolean).join(" ") : "";
    const passed = !given && under && heading(under) && filled(under) ? { passed: under } : {};
    if (b.letter && parent && b.ref && (/^\p{Ll}/u.test(b.question) || b.question.split(" ").length < 5)) { out.push({ ref: `${parent.ref}${parent.ref ? b.ref : ""}`, question: `${parent.question.replace(/:$/, "")} ${b.question}`, given, ...passed }); continue; }
    if (!b.letter) parent = { ref: b.ref, question: b.question };
    out.push({ ref: b.letter && parent && b.ref ? `${parent.ref}${b.ref}` : b.ref, question: b.question, given, ...passed });
  }
  // "Do you encrypt data:" only opens the questions a, b and c below it.
  return out.filter((q, i) => !(q.question.endsWith(":") && !q.given && out[i + 1]?.question.startsWith(q.question.slice(0, -1)))).filter((q) => q.question.length >= 8);
}
