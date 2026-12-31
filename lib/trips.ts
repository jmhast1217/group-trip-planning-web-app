// Everything people can do with a trip. The web routes are thin wrappers around this file,
// so a future phone app can use exactly the same rules.
import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { sql } from "./db.ts";
import { suggestTrips, type Traveler } from "./ai.ts";
import { UserError } from "./errors.ts";
import { findWindows, isDate, isFree, personTotal } from "./plan.ts";
import { CURRENCIES, MAX_PEOPLE, type Answers, type Idea, type OptionView, type TripView } from "./types.ts";

const limit = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return value?.trim() && Number.isInteger(n) && n >= 0 ? n : fallback;
};
const tripLimit = () => limit(process.env.AI_TRIP_LIMIT, 3);
const dailyLimit = () => limit(process.env.AI_DAILY_LIMIT, 30);

const today = () => new Date().toISOString().slice(0, 10);

// Each browser makes a random secret key per trip. We only store a fingerprint of it.
function fingerprint(key: string | null) {
  if (!key || !/^[0-9a-f]{64}$/.test(key)) throw new UserError("This device isn't recognized. Reload the page.", 401);
  return createHash("sha256").update(key).digest("hex");
}

function text(value: unknown, label: string, max: number) {
  const s = typeof value === "string" ? value.trim().replace(/\0/g, "") : "";
  if (!s) throw new UserError(`${label} is missing.`);
  if (s.length > max) throw new UserError(`${label} is too long (limit ${max} characters).`);
  return s;
}

function readAnswers(body: any): Answers {
  const budget = Number(body?.budget);
  if (!Number.isInteger(budget) || budget < 50 || budget > 100_000)
    throw new UserError("Enter a budget between 50 and 100,000, without cents.");
  const latest = `${new Date().getUTCFullYear() + 2}-12-31`;
  const dates = Array.isArray(body?.dates) ? body.dates : [];
  if (dates.length < 1 || dates.length > 5) throw new UserError("Add between 1 and 5 sets of dates.");
  return {
    name: text(body?.name, "Your name", 40),
    budget,
    city: text(body?.city, "Your starting city", 60),
    interests: text(body?.interests, "What you like to do", 500),
    dates: dates.map((d: any) => {
      if (!isDate(d?.start) || !isDate(d?.end)) throw new UserError("Fill in both dates.");
      if (d.end <= d.start) throw new UserError("The last day must be after the first day.");
      if (d.end <= today()) throw new UserError("Those dates have already passed.");
      if (d.end > latest) throw new UserError("Choose dates within the next two years.");
      return { start: d.start, end: d.end };
    }),
  };
}

async function getTrip(id: string) {
  const [trip] = await sql("select * from trips where id = $1", [id]);
  if (!trip) throw new UserError("We can't find this trip. Check the link.", 404);
  return trip;
}

async function getPeople(tripId: string) {
  return sql("select * from people where trip_id = $1 order by created_at, id", [tripId]);
}

async function requireOrganizer(id: string, key: string | null) {
  const trip = await getTrip(id);
  if (trip.organizer_hash !== fingerprint(key)) throw new UserError("Only the trip creator can do that.", 403);
  return trip;
}

export async function tripName(id: string): Promise<string | null> {
  const [trip] = await sql("select name from trips where id = $1", [id]);
  return trip?.name ?? null;
}

export async function createTrip(body: any, key: string | null) {
  const name = text(body?.name, "Trip name", 60);
  if (!CURRENCIES.includes(body?.currency)) throw new UserError("Choose a currency.");
  const id = randomBytes(12).toString("base64url");
  await sql("insert into trips (id, name, currency, organizer_hash) values ($1, $2, $3, $4)", [
    id, name, body.currency, fingerprint(key),
  ]);
  return { id };
}

/** What one visitor is allowed to see. Other people's budgets are never included. */
export async function viewTrip(id: string, key: string | null): Promise<TripView> {
  let trip = await getTrip(id);
  if (trip.status === "generating") {
    // If the server stopped halfway through, don't leave people on the loading screen forever.
    const [stuck] = await sql(
      `update trips set status = 'collecting' where id = $1 and status = 'generating'
       and gen_started < now() - interval '6 minutes' returning *`,
      [id],
    );
    trip = stuck ?? trip;
  }
  const print = fingerprint(key);
  const [people, options, votes] = await Promise.all([
    getPeople(id),
    sql("select * from options where trip_id = $1 order by position", [id]),
    sql("select v.* from votes v join people p on p.id = v.person_id where p.trip_id = $1", [id]),
  ]);
  const me = people.find((p) => p.key_hash === print);
  const closed = trip.status === "closed";
  const count = (optionId: string) => votes.filter((v) => v.option_id === optionId).length;

  let winnerId: string | null = null;
  let tiedIds: string[] = [];
  if (closed) {
    const most = Math.max(...options.map((o) => count(o.id)));
    const leaders = options.filter((o) => count(o.id) === most).map((o) => o.id as string);
    winnerId = trip.winner_id ?? (leaders.length === 1 ? leaders[0] : null);
    if (!winnerId) tiedIds = leaders;
  }

  return {
    id: trip.id,
    name: trip.name,
    currency: trip.currency,
    status: trip.status,
    isOrganizer: trip.organizer_hash === print,
    people: people.map((p) => ({ id: p.id, name: p.name, voted: votes.some((v) => v.person_id === p.id) })),
    me: me
      ? {
          id: me.id, name: me.name, budget: me.budget, city: me.city, interests: me.interests, dates: me.dates,
          vote: votes.find((v) => v.person_id === me.id)?.option_id ?? null,
        }
      : null,
    options: options.map((o): OptionView => {
      const { travel: _private, ...idea } = o.idea as Idea;
      const costs = people.map((p) => ({ personId: p.id, name: p.name, total: personTotal(o.idea, p.id) }));
      return {
        ...idea,
        id: o.id,
        costs,
        datesWorkFor: people.filter((p) => isFree(p.dates, idea.startDate, idea.endDate)).length,
        fitsAllBudgets: people.every((p, i) => costs[i].total <= p.budget),
        overMyBudget: !!me && personTotal(o.idea, me.id) > me.budget,
        iAmFree: !me || isFree(me.dates, idea.startDate, idea.endDate),
        votes: closed ? count(o.id) : null,
      };
    }),
    winnerId,
    tiedIds,
    aiLeft: Math.max(0, tripLimit() - trip.ai_count),
  };
}

export async function saveAnswers(id: string, key: string | null, body: any) {
  await getTrip(id);
  const print = fingerprint(key);
  const a = readAnswers(body);
  const [existing] = await sql("select id from people where trip_id = $1 and key_hash = $2", [id, print]);
  if (!existing && (await getPeople(id)).length >= MAX_PEOPLE)
    throw new UserError(`This trip is full (${MAX_PEOPLE} people).`, 409);
  // "for share" makes this wait if suggestions are starting at this very moment.
  const saved = await sql(
    `insert into people (id, trip_id, key_hash, name, budget, city, interests, dates)
     select $1::text, t.id, $3::text, $4::text, $5::int, $6::text, $7::text, $8::jsonb
     from (select id from trips where id = $2 and status = 'collecting' for share) t
     on conflict (trip_id, key_hash) do update set
       name = excluded.name, budget = excluded.budget, city = excluded.city,
       interests = excluded.interests, dates = excluded.dates
     returning id`,
    [randomUUID(), id, print, a.name, a.budget, a.city, a.interests, JSON.stringify(a.dates)],
  );
  if (!saved.length) throw new UserError("Answers are closed. Ask the trip creator to reopen them.", 409);
}

export async function removePerson(id: string, key: string | null, body: any) {
  await requireOrganizer(id, key);
  const gone = await sql(
    `delete from people p using trips t
     where p.id = $2 and p.trip_id = t.id and t.id = $1 and t.status = 'collecting' returning p.id`,
    [id, String(body?.personId ?? "")],
  );
  if (!gone.length) throw new UserError("That person can't be removed right now.", 409);
}

export async function suggest(id: string, key: string | null) {
  const trip = await requireOrganizer(id, key);
  const ticket = randomUUID();

  // Claim one of this trip's AI requests. A double tap can't claim twice.
  const claimed = await sql(
    `update trips set status = 'generating', gen_id = $2, gen_started = now(), ai_count = ai_count + 1
     where id = $1 and ai_count < $3
       and status = 'collecting'
     returning id`,
    [id, ticket, tripLimit()],
  );
  if (!claimed.length) {
    if (trip.ai_count >= tripLimit()) throw new UserError("This trip has used all its AI requests.", 429);
    throw new UserError("Trips are already being suggested.", 409);
  }

  try {
    const people = (await getPeople(id)) as Traveler[];
    if (people.length < 2) throw new UserError("At least 2 people need to answer first.");
    const { count, windows } = findWindows(people.map((p) => p.dates), today());
    if (!windows.length) throw new UserError("Everyone's dates have passed. Update them first.");

    // Claim one of today's AI requests, shared by the whole app.
    const allowed = await sql(
      `insert into ai_usage (day, count) select (now() at time zone 'utc')::date, 1 where $1::int > 0
       on conflict (day) do update set count = ai_usage.count + 1 where ai_usage.count < $1::int
       returning count`,
      [dailyLimit()],
    );
    if (!allowed.length) throw new UserError("The app has reached today's AI limit. Try again tomorrow.", 429);

    const ideas = await suggestTrips({
      people, windows, windowCount: count, currency: trip.currency, today: today(),
    });
    await sql(
      `with t as (update trips set status = 'voting' where id = $1 and gen_id = $2 and status = 'generating' returning id)
       insert into options (id, trip_id, position, idea)
       select gen_random_uuid()::text, t.id, x.n, x.idea
       from t, jsonb_array_elements($3::jsonb) with ordinality as x(idea, n)`,
      [id, ticket, JSON.stringify(ideas)],
    );
  } catch (e) {
    // Give the trip its request back. The daily count stays, because a failed call may still cost money.
    await sql(
      `update trips set status = 'collecting', ai_count = ai_count - 1
       where id = $1 and gen_id = $2 and status = 'generating'`,
      [id, ticket],
    );
    throw e;
  }
}

export async function vote(id: string, key: string | null, body: any) {
  const saved = await sql(
    `insert into votes (person_id, option_id)
     select p.id, o.id
     from (select id from trips where id = $1 and status = 'voting' for share) t
     join people p on p.trip_id = t.id and p.key_hash = $2
     join options o on o.trip_id = t.id and o.id = $3
     on conflict (person_id) do update set option_id = excluded.option_id
     returning person_id`,
    [id, fingerprint(key), String(body?.optionId ?? "")],
  );
  if (!saved.length) throw new UserError("Your vote wasn't counted. Voting may have closed.", 409);
}

export async function closeVoting(id: string, key: string | null) {
  await requireOrganizer(id, key);
  const done = await sql(
    `update trips set status = 'closed' where id = $1 and status = 'voting'
     and exists (select 1 from votes v join people p on p.id = v.person_id where p.trip_id = $1) returning id`,
    [id],
  );
  if (!done.length) throw new UserError("Voting can close once at least one person has voted.", 409);
}

export async function breakTie(id: string, key: string | null, body: any) {
  await requireOrganizer(id, key);
  const { tiedIds } = await viewTrip(id, key);
  if (!tiedIds.includes(body?.optionId)) throw new UserError("Pick one of the tied trips.");
  await sql("update trips set winner_id = $2 where id = $1 and status = 'closed' and winner_id is null", [id, body.optionId]);
}

export async function reopen(id: string, key: string | null) {
  await requireOrganizer(id, key);
  // Removing the old ideas also removes their votes.
  await sql(
    `with t as (update trips set status = 'collecting', winner_id = null
                where id = $1 and status in ('voting', 'closed') returning id)
     delete from options o using t where o.trip_id = t.id`,
    [id],
  );
}
