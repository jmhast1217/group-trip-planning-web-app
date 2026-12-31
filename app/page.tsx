"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CURRENCIES } from "@/lib/types";
import { api, keyName, newKey } from "./client";

export default function Home() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const key = newKey();
      const { id } = await api<{ id: string }>("/api/trips", key, {
        name: form.get("name"),
        currency: form.get("currency"),
      });
      localStorage.setItem(keyName(id), key);
      router.push(`/t/${id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <>
      <header className="top home">
        <h1>Plan a group trip</h1>
        <p>Share a link, collect everyone's budget and dates, then vote on three trip ideas.</p>
      </header>
      <main>
        <form className="card" onSubmit={create}>
          <label>
            Trip or group name
            <input name="name" required maxLength={60} placeholder="Enter a trip or group name" autoComplete="off" />
          </label>
          <label>
            Currency
            <select name="currency" defaultValue="USD">
              {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary" disabled={busy}>{busy ? "Creating…" : "Create trip"}</button>
        </form>
      </main>
    </>
  );
}
