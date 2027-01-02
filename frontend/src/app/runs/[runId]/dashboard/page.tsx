import { Suspense } from "react";
import { BiDashboard } from "@/components/BiDashboard";

async function DashboardLoader({
  params,
}: {
  params: Promise<{ runId: string }>;
}) {
  const { runId } = await params;
  return <BiDashboard runId={runId} />;
}

export default function DashboardPage({
  params,
}: {
  params: Promise<{ runId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen studio-shell bg-desk-canvas px-6 py-12">
          <div className="mx-auto max-w-6xl space-y-6">
            <div className="skeleton-shimmer h-20 rounded-2xl border border-desk-line" />
            <div className="grid gap-4 sm:grid-cols-2">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="skeleton-shimmer h-72 rounded-2xl border border-desk-line"
                />
              ))}
            </div>
          </div>
        </div>
      }
    >
      <DashboardLoader params={params} />
    </Suspense>
  );
}
