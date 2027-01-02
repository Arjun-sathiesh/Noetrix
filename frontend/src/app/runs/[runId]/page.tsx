import { Suspense } from "react";
import { RunWorkspace } from "@/components/RunWorkspace";

async function RunWorkspaceLoader({
  params,
}: {
  params: Promise<{ runId: string }>;
}) {
  const { runId } = await params;
  return <RunWorkspace runId={runId} />;
}

export default function RunPage({
  params,
}: {
  params: Promise<{ runId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen studio-shell bg-desk-canvas px-6 py-24">
          <div className="mx-auto max-w-6xl space-y-6">
            <div className="skeleton-shimmer h-28 rounded-2xl border border-desk-line" />
            <div className="grid gap-4 sm:grid-cols-4">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="skeleton-shimmer h-24 rounded-xl border border-desk-line"
                />
              ))}
            </div>
            <div className="skeleton-shimmer h-72 rounded-2xl border border-desk-line" />
          </div>
        </div>
      }
    >
      <RunWorkspaceLoader params={params} />
    </Suspense>
  );
}
