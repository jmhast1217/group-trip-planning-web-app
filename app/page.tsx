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
        <h1>One trip the whole group can say yes to</h1>
        <p>Share a link. Everyone adds their budget, dates and interests. Get three ideas and vote.</p>
      </header>
      <main>
        <form className="card" onSubmit={create}>
          <h2>Start a trip</h2>
          <label>
            Trip name
            <input name="name" required maxLength={60} placeholder="Summer with the old crew" autoComplete="off" />
          </label>
          <label>
            Currency for budgets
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
