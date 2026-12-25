import { toGather } from "@/lib/frameworks/gather";

/** Shown until the first run. After that, the "Still needed" list takes over with what is really missing. */
export function Gather({ framework }: { framework: string }) {
  return (
    <section>
      <h2 className="font-semibold">What to gather</h2>
      <p className="mt-1 max-w-prose text-sm text-soft">Start with whatever you have, under any file name. After the first run, Cicero lists what is still missing.</p>
      <ul className="mt-4 grid gap-x-10 border-t border-line text-sm sm:grid-cols-2">
        {toGather(framework).map((i) => <li key={i.name} className="border-b border-line py-2.5"><p className="font-medium">{i.name}</p><p className="text-soft">{i.proof}</p></li>)}
      </ul>
    </section>
  );
}
