export type Requirement = { ref: string; section: string; title: string; question: string };

/** "# Section" lines open a section; every other line is "ref|title|question". */
export function parse(source: string): Requirement[] {
  let section = "";
  const out: Requirement[] = [];
  for (const raw of source.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("# ")) {
      section = line.slice(2);
      continue;
    }
    const [ref, title, question] = line.split("|");
    if (!ref || !title || !question || !section) throw new Error(`Bad framework line: ${line}`);
    out.push({ ref, section, title, question });
  }
  return out;
}
