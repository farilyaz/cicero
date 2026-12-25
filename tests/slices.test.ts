import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createMock } from "../scripts/mock-openai.mjs";

test("an audit longer than one function call hands itself on and finishes", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cicero-test-"));
  Object.assign(process.env, { CICERO_DATA_DIR: dir, OPENAI_API_KEY: "sk-test-not-a-real-key", CICERO_SAVE_MS: "20", CICERO_SLICE_MS: "250" });
  const mock = createMock({ delay: 30 });
  await new Promise<void>((r) => mock.server.listen(0, "127.0.0.1", r));
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${(mock.server.address() as { port: number }).port}/v1`;
  const store = await import("../lib/audits.ts"), agents = await import("../lib/agents.ts");
  try {
    const { id } = await store.createAudit({ framework: "iso27001", company: "Acme" });
    await store.addDocument(id, "p.md", Buffer.from("Multi-factor authentication is mandatory for all staff."), "auto", async () => ({ parts: [], unsure: [] }));
    await agents.startAudit(id);
    let slices = 1;
    while (await agents.runSlice(id)) slices++;
    const { data: s } = await store.load(id);
    assert.ok(slices > 1, "the work was split");
    assert.equal(s.audit.run.status, "done");
    assert.equal(s.findings.filter((f) => f.verdict === "PENDING").length, 0);
    const stage = s.audit.run.stages.find((x) => x.key === "audit")!;
    assert.deepEqual([stage.done, stage.total], [118, 118], "progress carries across slices");
  } finally { mock.server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
