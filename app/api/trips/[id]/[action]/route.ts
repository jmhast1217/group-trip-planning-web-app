import { UserError } from "@/lib/errors";
import { keyOf, readBody, respond } from "@/lib/respond";
import * as trips from "@/lib/trips";

export const maxDuration = 300; // seconds; the AI can take a minute or two

const actions = new Map<string, (id: string, key: string | null, body: any) => Promise<void>>([
  ["answers", trips.saveAnswers],
  ["remove", trips.removePerson],
  ["suggest", trips.suggest],
  ["vote", trips.vote],
  ["close", trips.closeVoting],
  ["tiebreak", trips.breakTie],
  ["reopen", trips.reopen],
]);

type Ctx = { params: Promise<{ id: string; action: string }> };

/** Does the action, then sends back the updated trip. */
export const POST = (req: Request, { params }: Ctx) =>
  respond(async () => {
    const { id, action } = await params;
    const run = actions.get(action);
    if (!run) throw new UserError("Unknown action.", 404);
    await run(id, keyOf(req), await readBody(req));
    return trips.viewTrip(id, keyOf(req));
  });
