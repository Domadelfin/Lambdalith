"use client";

import { useEffect, useState, type FormEvent } from "react";

// Inlined at build time. Set it in Vercel/Amplify project settings, or in .env.local for dev.
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

interface OrgEvent {
  id: string;
  title: string;
  startsAt: string;
}

type Status = "loading" | "ready" | "error";

async function fetchEvents(): Promise<OrgEvent[]> {
  const res = await fetch(`${API_URL}/events`);
  if (!res.ok) throw new Error(`API responded ${res.status}`);
  return (await res.json()) as OrgEvent[];
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function EventsPanel() {
  const [events, setEvents] = useState<OrgEvent[]>([]);
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [saving, setSaving] = useState(false);

  // Bumping this re-runs the effect below, which reloads the list.
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchEvents().then(
      (data) => {
        if (cancelled) return;
        setEvents(data);
        setStatus("ready");
      },
      (err: unknown) => {
        if (cancelled) return;
        setError(errorMessage(err));
        setStatus("error");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/events`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title, startsAt: new Date(startsAt).toISOString() }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(body?.message ?? `API responded ${res.status}`);
      }
      setTitle("");
      setStartsAt("");
      setReloadKey((k) => k + 1);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="w-full space-y-6">
      <form onSubmit={onSubmit} className="flex flex-col gap-3 sm:flex-row">
        <input
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Event title"
          className="flex-1 rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
        />
        <input
          required
          type="datetime-local"
          value={startsAt}
          onChange={(e) => setStartsAt(e.target.value)}
          className="rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
        />
        <button
          disabled={saving}
          className="rounded-md bg-zinc-900 px-4 py-2 font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {saving ? "Saving…" : "Add event"}
        </button>
      </form>

      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}

      {status === "loading" && <p className="text-zinc-500">Loading events…</p>}
      {status === "ready" && events.length === 0 && (
        <p className="text-zinc-500">No events yet. Add one above.</p>
      )}
      <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
        {events.map((ev) => (
          <li key={ev.id} className="flex justify-between py-3">
            <span className="font-medium">{ev.title}</span>
            <time className="text-zinc-500" dateTime={ev.startsAt}>
              {new Date(ev.startsAt).toLocaleString()}
            </time>
          </li>
        ))}
      </ul>
    </section>
  );
}
