/** Writes Outlook (.msg) files for the tests, laid out as Microsoft's papers on the format describe. */
export type Tree = { [name: string]: Buffer | Tree };
export function disk(tree: Tree): Buffer {
  type E = { name: string; type: number; child: number; right: number; start: number; size: number; data?: Buffer };
  const NONE = 0xffffffff, END = 0xfffffffe, entries: E[] = [{ name: "Root Entry", type: 5, child: NONE, right: NONE, start: END, size: 0 }];
  const add = (t: Tree, parent: number) => {
    let last = -1;
    for (const [name, v] of Object.entries(t)) {
      const i = entries.push({ name, type: Buffer.isBuffer(v) ? 2 : 1, child: NONE, right: NONE, start: END, size: 0, data: Buffer.isBuffer(v) ? v : undefined }) - 1;
      if (last < 0) entries[parent].child = i; else entries[last].right = i;
      last = i;
      if (!Buffer.isBuffer(v)) add(v, i);
    }
  };
  add(tree, 0);
  const sectors: Buffer[] = [], next: number[] = [], minis: Buffer[] = [], miniNext: number[] = [];
  const put = (data: Buffer, list: Buffer[], table: number[], size: number) => {
    const first = list.length, n = Math.ceil(data.length / size);
    for (let i = 0; i < n; i++) { const b = Buffer.alloc(size); data.copy(b, 0, i * size); list.push(b); table.push(i === n - 1 ? END : first + i + 1); }
    return n ? first : END;
  };
  const table = (list: number[]) => { const b = Buffer.alloc(Math.ceil(list.length / 128) * 512, 0xff); list.forEach((n, i) => b.writeUInt32LE(n, i * 4)); return b; };
  for (const e of entries) if (e.data) { e.size = e.data.length; e.start = e.size < 4096 ? put(e.data, minis, miniNext, 64) : put(e.data, sectors, next, 512); }
  const small = Buffer.concat(minis);
  entries[0].size = small.length; entries[0].start = put(small, sectors, next, 512);
  const dir = Buffer.alloc(Math.ceil(entries.length / 4) * 512);
  entries.forEach((e, i) => {
    const o = i * 128; dir.write(e.name, o, "utf16le"); dir.writeUInt16LE(e.name.length * 2 + 2, o + 64); dir[o + 66] = e.type; dir[o + 67] = 1;
    [NONE, e.right, e.child].forEach((n, k) => dir.writeUInt32LE(n, o + 68 + k * 4)); dir.writeUInt32LE(e.start, o + 116); dir.writeUInt32LE(e.size, o + 120);
  });
  const dirAt = put(dir, sectors, next, 512), miniAt = put(table(miniNext), sectors, next, 512), from = sectors.length;
  // The table lists its own sectors too, and beyond 109 of them the list goes on elsewhere.
  let n = 0, more = 0;
  for (;;) { const a = Math.ceil((from + n + more) / 128), b = Math.max(0, Math.ceil((a - 109) / 127)); if (a === n && b === more) break; n = a; more = b; }
  for (let i = 0; i < n; i++) next.push(0xfffffffd);
  for (let i = 0; i < more; i++) next.push(0xfffffffc);
  const fat = table(next), own = Array.from({ length: n }, (_, i) => from + i), head = Buffer.alloc(512, 0);
  Buffer.from("d0cf11e0a1b11ae1", "hex").copy(head); head.writeUInt16LE(0x3e, 24); head.writeUInt16LE(3, 26); head.writeUInt16LE(0xfffe, 28); head.writeUInt16LE(9, 30); head.writeUInt16LE(6, 32);
  head.writeUInt32LE(n, 44); head.writeUInt32LE(dirAt, 48); head.writeUInt32LE(4096, 56); head.writeUInt32LE(miniAt, 60); head.writeUInt32LE(Math.ceil(miniNext.length / 128), 64);
  head.writeUInt32LE(more ? from + n : END, 68); head.writeUInt32LE(more, 72);
  for (let i = 0; i < 109; i++) head.writeUInt32LE(own[i] ?? NONE, 76 + i * 4);
  const extra = Array.from({ length: more }, (_, k) => { const b = Buffer.alloc(512, 0xff); own.slice(109 + k * 127, 236 + k * 127).forEach((x, i) => b.writeUInt32LE(x, i * 4)); b.writeUInt32LE(k === more - 1 ? END : from + n + k + 1, 508); return b; });
  return Buffer.concat([head, ...sectors, fat, ...extra]);
}
export const wide = (s: string) => Buffer.from(s, "utf16le");
/** Short values, each with its number, after a heading of `head` bytes. */
export function props(head: number, values: Record<string, number | Date | boolean>): Buffer {
  return Buffer.concat([Buffer.alloc(head), ...Object.entries(values).map(([id, v]) => {
    const b = Buffer.alloc(16); b.writeUInt32LE(parseInt(id, 16), 0); b.writeUInt32LE(6, 4);
    if (v instanceof Date) b.writeBigUInt64LE(BigInt(+v + 11_644_473_600_000) * 10_000n, 8); else b.writeUInt32LE(Number(v), 8);
    return b;
  })]);
}
