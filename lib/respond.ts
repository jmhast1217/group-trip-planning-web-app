import "server-only";
import { UserError } from "./errors.ts";

/** Runs an action and turns the result, or any problem, into a reply for the screen. */
export async function respond(action: () => Promise<unknown>) {
  const headers = { "Cache-Control": "no-store" };
  try {
    return Response.json((await action()) ?? { ok: true }, { headers });
  } catch (e) {
    if (e instanceof UserError) return Response.json({ error: e.message }, { status: e.status, headers });
    console.error(e);
    return Response.json({ error: "Something went wrong on our side. Try again." }, { status: 500, headers });
  }
}

export async function readBody(req: Request): Promise<any> {
  const raw = await req.text();
  if (raw.length > 10_000) throw new UserError("That's too much text.", 413);
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new UserError("We couldn't read that request.");
  }
}

export const keyOf = (req: Request) => req.headers.get("x-trip-key");
