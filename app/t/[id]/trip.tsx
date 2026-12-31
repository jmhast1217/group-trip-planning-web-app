"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, keyName, newKey } from "@/app/client";
import type { DateRange, OptionView, TripView } from "@/lib/types";

const dateRange = (start: string, end: string) =>
  new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
    .formatRange(new Date(start + "T00:00:00Z"), new Date(end + "T00:00:00Z"));

const nights = (o: OptionView) => (Date.parse(o.endDate) - Date.parse(o.startDate)) / 86_400_000;

type Act = (action: string, body?: unknown) => Promise<boolean>;

export default function Trip({ id }: { id: string }) {
  const [trip, setTrip] = useState<TripView | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const key = useRef("");
  const latest = useRef(0); // stops a slow, older reply from overwriting a newer one

  const refresh = useCallback(async () => {
    if (!key.current) return;
    const turn = ++latest.current;
    try {
      const next = await api<TripView>(`/api/trips/${id}`, key.current);
      if (turn === latest.current) setTrip(next);
    } catch (e) {
      if (turn === latest.current) setTrip((t) => (t ? t : (setError((e as Error).message), null)));
    }
  }, [id]);

  useEffect(() => {
    // A private organizer link ends in #key=... so the creator can continue on another device.
    const fromLink = location.hash.match(/^#key=([0-9a-f]{64})$/)?.[1];
    const saved = localStorage.getItem(keyName(id));
    if (fromLink) history.replaceState(null, "", location.pathname);
    if (fromLink && fromLink !== saved && confirm("This is the private organizer link. Control the trip from this device?")) {
      key.current = fromLink;
    } else {
      key.current = saved ?? newKey();
    }
    localStorage.setItem(keyName(id), key.current);
    refresh();
    const timer = setInterval(() => document.visibilityState === "visible" && refresh(), 5000);
    const wake = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", wake);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [id, refresh]);

  const act: Act = async (action, body = {}) => {
    setBusy(action);
    setError("");
    try {
      if (action !== "suggest") latest.current++;
      const next = await api<TripView>(`/api/trips/${id}/${action}`, key.current, body);
      latest.current++;
      setTrip(next);
      return true;
    } catch (e) {
      setError((e as Error).message);
      refresh();
      return false;
    } finally {
      setBusy("");
    }
  };

  if (!trip) {
    return (
      <main className="alone">
        {error ? (
          <>
            <p className="error" role="alert">{error}</p>
            <button onClick={() => { setError(""); refresh(); }}>Try again</button>
          </>
        ) : (
          <p>Opening the trip…</p>
        )}
      </main>
    );
  }

  const waiting = trip.status === "generating" || busy === "suggest";
  const stage = waiting ? 1 : { collecting: 0, generating: 1, voting: 2, closed: 3 }[trip.status];

  return (
    <>
      <header className="top">
        <h1>{trip.name}</h1>
        <ol className="stages" aria-label="Progress">
          {["Answers", "Ideas", "Vote", "Winner"].map((s, i) => (
            <li key={s} className={i <= stage ? "on" : ""} aria-current={i === stage ? "step" : undefined}>{s}</li>
          ))}
        </ol>
      </header>
      <main>
        {error && <p className="error" role="alert">{error}</p>}
        {waiting ? (
          <section className="card center" role="status">
            <div className="spinner" />
            <h2>Finding three trips</h2>
            <p>This can take a minute or two. You can leave this page and come back.</p>
          </section>
        ) : trip.status === "collecting" ? (
          <Collecting trip={trip} act={act} busy={busy} tripKey={key.current} />
        ) : (
          <Voting trip={trip} act={act} busy={busy} />
        )}
      </main>
    </>
  );
}

type Part = { trip: TripView; act: Act; busy: string };

function Collecting({ trip, act, busy, tripKey }: Part & { tripKey: string }) {
  const [editing, setEditing] = useState(false);
  const link = `${location.origin}/t/${trip.id}`;
  return (
    <>
      {trip.isOrganizer && (
        <section className="card">
          <h2>Invite your friends</h2>
          <p>They open this link and answer. No account needed.</p>
          <ShareButton link={link} title={trip.name} />
          <details>
            <summary>Use another device</summary>
            <p>This private link gives control of the trip and shows your answers. Keep it to yourself.</p>
            <CopyButton text={`${link}#key=${tripKey}`} label="Copy my private link" />
          </details>
        </section>
      )}

      {trip.me && !editing ? (
        <section className="card">
          <h2>You're in, {trip.me.name}</h2>
          <p>
            {trip.isOrganizer
              ? "Ask for ideas once everyone has answered."
              : "The trip creator will ask for ideas once everyone has answered. Keep this link to come back and vote."}
          </p>
          <button onClick={() => setEditing(true)}>Change my answers</button>
        </section>
      ) : (
        <AnswerForm trip={trip} act={act} busy={busy} done={() => setEditing(false)} />
      )}

      <section className="card">
        <h2>{trip.people.length === 1 ? "1 person has answered" : `${trip.people.length} people have answered`}</h2>
        <ul className="people">
          {trip.people.map((p) => (
            <li key={p.id}>
              <span>{p.name}</span>
              {trip.isOrganizer && p.id !== trip.me?.id && (
                <button
                  className="quiet"
                  aria-label={`Remove ${p.name}`}
                  disabled={!!busy}
                  onClick={() => confirm(`Remove ${p.name} and their answers?`) && act("remove", { personId: p.id })}
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
        {trip.isOrganizer && (
          <>
            <button
              className="primary"
              disabled={!!busy || trip.people.length < 2 || trip.aiLeft === 0}
              onClick={() =>
                confirm(`Get ideas for these ${trip.people.length} people? Nobody can join or change answers while you vote.`) &&
                act("suggest")
              }
            >
              Get 3 trip ideas
            </button>
            <p className="note">
              {trip.people.length < 2
                ? "At least 2 people need to answer first."
                : `${trip.aiLeft} of this trip's AI requests left.`}
            </p>
          </>
        )}
      </section>
    </>
  );
}

function AnswerForm({ trip, act, busy, done }: Part & { done: () => void }) {
  const me = trip.me;
  const [dates, setDates] = useState<DateRange[]>(me?.dates ?? [{ start: "", end: "" }]);
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const change = (i: number, part: Partial<DateRange>) =>
    setDates(dates.map((d, n) => (n === i ? { ...d, ...part } : d)));

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const ok = await act("answers", {
      name: f.get("name"),
      budget: Number(f.get("budget")),
      city: f.get("city"),
      interests: f.get("interests"),
      dates,
    });
    if (ok) done();
  }

  return (
    <form className="card" onSubmit={save}>
      <h2>Your answers</h2>
      <label>
        Your name
        <input name="name" required maxLength={40} defaultValue={me?.name} placeholder="Enter your name" autoComplete="given-name" />
      </label>
      <label>
        Most you can spend, in {trip.currency}
        <input name="budget" type="number" inputMode="numeric" required min={50} max={100000} step={1} defaultValue={me?.budget} placeholder="Enter your maximum budget" aria-describedby="budget-note" />
        <span className="note" id="budget-note">For the whole trip, travel included. Your friends won't see this number.</span>
      </label>
      <label>
        City you'd leave from
        <input name="city" required maxLength={60} defaultValue={me?.city} placeholder="Enter your city" autoComplete="address-level2" />
      </label>
      <fieldset>
        <legend>When you're free</legend>
        {dates.map((d, i) => (
          <div className="dates" key={i}>
            <label>
              First day
              <input type="date" required min={today} value={d.start} onChange={(e) => change(i, { start: e.target.value })} />
            </label>
            <label>
              Last day
              <input type="date" required min={d.start || today} value={d.end} onChange={(e) => change(i, { end: e.target.value })} />
            </label>
            {dates.length > 1 && (
              <button type="button" className="quiet" onClick={() => setDates(dates.filter((_, n) => n !== i))}>
                Remove these dates
              </button>
            )}
          </div>
        ))}
        {dates.length < 5 && (
          <button type="button" onClick={() => setDates([...dates, { start: "", end: "" }])}>Add more dates</button>
        )}
      </fieldset>
      <label>
        What you like to do
        <textarea name="interests" required maxLength={500} rows={3} defaultValue={me?.interests} placeholder="Enter activities, food and places you enjoy" />
      </label>
      <p className="note">
        Your budget, city, dates and interests are used by an AI service to suggest trips. Your name isn't sent to it.
      </p>
      <div className="row">
        <button className="primary" disabled={!!busy}>{busy === "answers" ? "Saving…" : "Save my answers"}</button>
        {me && <button type="button" onClick={done}>Cancel</button>}
      </div>
    </form>
  );
}

function Voting({ trip, act, busy }: Part) {
  const voted = trip.people.filter((p) => p.voted).length;
  const closed = trip.status === "closed";
  const winner = trip.options.find((o) => o.id === trip.winnerId);
  const others = trip.options.filter((o) => o !== winner);
  const noneFit = trip.options.every((o) => !o.fitsAllBudgets || o.datesWorkFor < trip.people.length);

  return (
    <>
      {trip.options.some((o) => o.sample) && (
        <p className="notice"><strong>Sample trips.</strong> These are made up. Add an AI key to get real ideas.</p>
      )}
      {closed && winner && (
        <section className="winner">
          <p>The group chose</p>
          <h2>{winner.destination}</h2>
          <Ticket option={winner} trip={trip} />
        </section>
      )}
      {closed && !winner && (
        <section className="card">
          <h2>It's a tie</h2>
          <p>{trip.isOrganizer ? "You have the deciding vote. Pick one of the tied trips below." : "The trip creator will make the final pick."}</p>
        </section>
      )}
      {!closed && (
        <section className="intro">
          <h2>{trip.me ? "Pick your favorite" : "Voting has started"}</h2>
          <p>
            {trip.me
              ? "You get one vote and can change it until voting closes."
              : "Only people who answered can vote. Ask the trip creator to reopen answers if you want to join."}
          </p>
          {noneFit && <p className="notice">No trip fits everyone's dates and budget, so these are the closest matches.</p>}
        </section>
      )}

      {closed && winner && <h2 className="others">The other ideas</h2>}
      {others.map((o) => {
        const mine = trip.me?.vote === o.id;
        return (
          <article key={o.id} className={mine && !closed ? "card option mine" : "card option"}>
            <h3>{o.destination}</h3>
            <Ticket option={o} trip={trip} />
            {!closed && trip.me && (
              <button className="primary" aria-pressed={mine} disabled={!!busy || mine} onClick={() => act("vote", { optionId: o.id })}>
                {mine ? "Your vote" : "Vote for this trip"}
              </button>
            )}
            {closed && trip.isOrganizer && trip.tiedIds.includes(o.id) && (
              <button className="primary" disabled={!!busy} onClick={() => act("tiebreak", { optionId: o.id })}>Choose this trip</button>
            )}
          </article>
        );
      })}

      {!closed && (
        <section className="card">
          <h2>{voted} of {trip.people.length} voted</h2>
          <ul className="people">
            {trip.people.map((p) => (
              <li key={p.id}><span>{p.name}</span><span className="note">{p.voted ? "Voted" : "Not yet"}</span></li>
            ))}
          </ul>
          {trip.isOrganizer && (
            <button
              className="primary"
              disabled={!!busy || voted === 0}
              onClick={() =>
                (voted === trip.people.length || confirm("Some people haven't voted. Close voting anyway?")) && act("close")
              }
            >
              Close voting and show the winner
            </button>
          )}
        </section>
      )}
      {trip.isOrganizer && (
        <section className="again">
          <button disabled={!!busy} onClick={() => confirm("Go back to answers? This deletes these ideas and all votes.") && act("reopen")}>
            Go back to answers
          </button>
          <p className="note">Lets people join or change answers. {trip.aiLeft} AI requests left for new ideas.</p>
        </section>
      )}
    </>
  );
}

function Ticket({ option: o, trip }: { option: OptionView; trip: TripView }) {
  const money = (n: number) =>
    new Intl.NumberFormat(undefined, { style: "currency", currency: trip.currency, maximumFractionDigits: 0 }).format(n);
  const totals = o.costs.map((c) => c.total);
  const [low, high] = [Math.min(...totals), Math.max(...totals)];
  const mine = o.costs.find((c) => c.personId === trip.me?.id);
  const everyoneFree = o.datesWorkFor === trip.people.length;
  return (
    <>
      {o.tagline && <p className="tagline">{o.tagline}</p>}
      <dl className="facts">
        <div>
          <dt>Dates</dt>
          <dd>{dateRange(o.startDate, o.endDate)}</dd>
          <dd className="note">{nights(o) === 1 ? "1 night" : `${nights(o)} nights`}</dd>
        </div>
        <div>
          <dt>{mine ? "Your rough cost" : "Rough cost each"}</dt>
          <dd>{mine ? money(mine.total) : low === high ? money(low) : `${money(low)} – ${money(high)}`}</dd>
          {mine && <dd className="note">Group: {low === high ? money(low) : `${money(low)} – ${money(high)}`}</dd>}
        </div>
      </dl>
      <ul className="fit">
        <li className={everyoneFree ? "yes" : "no"}>
          {everyoneFree ? "Everyone is free" : `Dates work for ${o.datesWorkFor} of ${trip.people.length} people`}
          {!o.iAmFree && ", but not for you"}
        </li>
        <li className={o.fitsAllBudgets ? "yes" : "no"}>
          {o.overMyBudget ? "Over your budget" : o.fitsAllBudgets ? "Within everyone's budget" : "Over budget for someone"}
        </li>
        {o.votes !== null && <li className="count">{o.votes === 1 ? "1 vote" : `${o.votes} votes`}</li>}
      </ul>
      {o.why && <p>{o.why}</p>}
      {o.highlights.length > 0 && (
        <ul className="highlights">{o.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
      )}
      <details>
        <summary>Cost details</summary>
        <table>
          <tbody>
            <tr><th scope="row">Place to stay</th><td>{money(o.lodging)}</td></tr>
            <tr><th scope="row">Food</th><td>{money(o.food)}</td></tr>
            <tr><th scope="row">Activities</th><td>{money(o.activities)}</td></tr>
          </tbody>
        </table>
        <p className="note">Totals per person, including travel from their city:</p>
        <table>
          <tbody>
            {o.costs.map((c) => <tr key={c.personId}><th scope="row">{c.name}</th><td>{money(c.total)}</td></tr>)}
          </tbody>
        </table>
        <p className="note">These are rough estimates, not live prices. Check before you book.</p>
      </details>
    </>
  );
}

function CopyButton({ text, label, primary }: { text: string; label: string; primary?: boolean }) {
  const [state, setState] = useState<"" | "copied" | "failed">("");
  return (
    <>
      <button
        className={primary ? "primary" : ""}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setState("copied");
            setTimeout(() => setState(""), 2000);
          } catch {
            setState("failed");
          }
        }}
      >
        {state === "copied" ? "Copied" : label}
      </button>
      {state === "failed" && <input readOnly value={text} aria-label="Link to copy" onFocus={(e) => e.target.select()} />}
    </>
  );
}

function ShareButton({ link, title }: { link: string; title: string }) {
  return (
    <>
      <p className="link">{link}</p>
      <div className="row">
        {typeof navigator.share === "function" && (
          <button className="primary" onClick={() => navigator.share({ title, url: link }).catch(() => {})}>Share link</button>
        )}
        <CopyButton text={link} label="Copy link" primary={typeof navigator.share !== "function"} />
      </div>
    </>
  );
}
