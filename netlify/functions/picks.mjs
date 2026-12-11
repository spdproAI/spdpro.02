import { getStore } from "@netlify/blobs";
const reply = (body, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

export default async (req) => {
  const pass = process.env.TEAM_PASSCODE;
  if (!pass) return reply({ error: "TEAM_PASSCODE is not set in Netlify." }, 500);
  if (req.headers.get("x-passcode") !== encodeURIComponent(pass)) return reply({ error: "Wrong passcode." }, 401);
  const input = req.method === "POST" ? await req.json() : null;
  if (input && !/^\d{10}$/.test(input.hu)) return reply({ error: "Invalid HU." }, 400);
  if (input && !input.finish && !/^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{2,20}$/.test(input.u)) return reply({ error: "Invalid User ID." }, 400);
  const store = getStore({ name: "picktrack", consistency: "strong" });
  for (let i = 0; i < 10; i++) {
    const cur = await store.getWithMetadata("picks", { type: "json" });
    const all = cur?.data || {}, now = Date.now();
    for (const hu in all) if (all[hu].s <= now - 7 * 864e5) delete all[hu];
    if (!input) return reply(all);
    const old = all[input.hu];
    if (input.finish) {
      if (!old || old.e) return reply({ error: "HU is not in process. Scan again to check." }, 409);
      if (now - old.s < 5000) return reply({ error: "Double scan ignored. HU just started." }, 409);
      all[input.hu] = { ...old, e: now };
    } else {
      if (old) return reply({ error: "HU already started on another device." }, 409);
      all[input.hu] = { u: input.u, s: now, e: 0 };
    }
    // Write only if no other device saved in between; otherwise retry
    const { modified } = await store.setJSON("picks", all, cur ? { onlyIfMatch: cur.etag } : { onlyIfNew: true });
    if (modified) return reply(all);
    await new Promise((r) => setTimeout(r, Math.random() * 200));
  }
  return reply({ error: "Server busy. Scan again." }, 503);
};
export const config = { path: "/api/picks" };
