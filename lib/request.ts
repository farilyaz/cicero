/** Checks what a request holds before anything is done with it. Anyone can send anything to a public address. */
import { z } from "zod";
import { UserError } from "./llm.ts";
import { auditTypes, profileFields, verdicts, type Verdict } from "./types.ts";

const unreadable = () => new UserError("That request could not be read. Reload the page and try again.");

/** The JSON of a request in exactly this shape. Anything else in it is left out. */
export async function sent<T extends z.ZodType>(req: Request, shape: T): Promise<z.infer<T>> {
  let raw: unknown;
  try { raw = await req.json(); } catch { throw unreadable(); }
  const r = shape.safeParse(raw);
  if (!r.success) throw unreadable();
  return r.data;
}
export async function sentForm(req: Request): Promise<FormData> { try { return await req.formData(); } catch { throw unreadable(); } }

const words = z.string().max(20_000), person = z.object({ name: words, designation: words });
const profile = z.object({ ...Object.fromEntries(profileFields.map(([k]) => [k, words])) as Record<(typeof profileFields)[number][0], z.ZodString>, attendees: z.array(person).max(200), openingTopics: z.array(words).max(100), closingTopics: z.array(words).max(100) }).partial();
const auditType = z.string().refine((t) => auditTypes.includes(t));
/** An empty change would still cost one of the few storage writes that the free plan allows. */
const some = (o: object) => Object.values(o).some((v) => v !== undefined);

export const shapes = {
  newAudit: z.object({ framework: words, company: words, auditType: auditType.optional(), leaveOut: z.array(words).max(50).optional(), profile: profile.optional() }),
  audit: z.object({ company: words, auditType, profile: profile.refine(some) }).partial().refine(some),
  finding: z.object({ verdict: z.enum(Object.keys(verdicts) as [Verdict, ...Verdict[]]), comment: words, gap: words, recommendation: words }).partial().refine(some),
  action: z.object({ owner: words, due: words, fixed: z.boolean() }).partial().refine(some),
  stored: z.object({ pathname: words, name: words, kind: words.optional() }),
  question: z.object({ message: z.string(), page: z.string().optional(), past: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string() })).max(1000).optional() }),
};
