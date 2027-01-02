import { Mark } from "@/components/Signal";

export default function Loading() {
  return (
    <div role="status" className="nx-loader">
      <Mark />
      <span className="animate-pulse font-mono text-sm">Loading Noetrix…</span>
    </div>
  );
}
