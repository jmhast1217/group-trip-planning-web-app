import { keyOf, respond } from "@/lib/respond";
import { viewTrip } from "@/lib/trips";

type Ctx = { params: Promise<{ id: string }> };

export const GET = (req: Request, { params }: Ctx) => respond(async () => viewTrip((await params).id, keyOf(req)));
