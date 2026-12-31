import { keyOf, readBody, respond } from "@/lib/respond";
import { createTrip } from "@/lib/trips";

export const POST = (req: Request) => respond(async () => createTrip(await readBody(req), keyOf(req)));
