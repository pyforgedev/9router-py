import SystemTelemetryCard from "./SystemTelemetryCard";

export const dynamic = "force-dynamic";

// Home. The Endpoint & Key page that used to render here lives at /dashboard/endpoint, which is
// where the sidebar already points, so nothing was moved for those links to keep working.
export default function HomePage() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <header className="flex flex-col justify-between gap-4 border-b border-border pb-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-text-main sm:text-2xl">Dashboard</h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-2.5 py-0.5 text-xs font-mono text-success">
              <span className="size-1.5 rounded-full bg-success" />
              Router Online
            </span>
          </div>
          <p className="mt-1 text-xs text-text-muted sm:text-sm">
            Live overview of the host the router runs on.
          </p>
        </div>
      </header>

      <SystemTelemetryCard />
    </div>
  );
}