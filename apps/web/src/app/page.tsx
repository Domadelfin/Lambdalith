import { EventsPanel } from "./events-panel";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 py-16">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Lambdalith</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          Next.js frontend → NestJS on AWS Lambda → Postgres. If the list below loads,
          the whole stack is working.
        </p>
      </header>
      <EventsPanel />
    </main>
  );
}
