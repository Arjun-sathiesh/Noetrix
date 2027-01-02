"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Upload,
} from "lucide-react";
import { createRun } from "@/lib/api";

const ACCEPTED_EXT = [".csv", ".tsv", ".xlsx", ".xls", ".json", ".jsonl"];

export function UploadDropzone() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [objective, setObjective] = useState("full");
  const [uploading, setUploading] = useState(false);
  const [allowCloud, setAllowCloud] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = useCallback((file: File | undefined) => {
    setError(null);
    if (!file) return;
    const lower = file.name.toLowerCase();
    const valid = ACCEPTED_EXT.some((ext) => lower.endsWith(ext));
    if (!valid) {
      setError(`Unsupported format. Upload one of: ${ACCEPTED_EXT.join(", ")}`);
      return;
    }
    setSelectedFile(file);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setDragging(false);
      handleFile(e.dataTransfer.files?.[0]);
    },
    [handleFile],
  );

  const handleLaunch = async () => {
    if (!selectedFile) return;
    setUploading(true);
    setError(null);
    try {
      const state = await createRun(selectedFile, objective, allowCloud);
      router.push(`/runs/${encodeURIComponent(state.run_id)}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not upload dataset. Ensure FastAPI is running on port 8000.",
      );
      setUploading(false);
    }
  };

  return (
    <div className="studio-upload">
      <label className="mb-4 block text-xs text-desk-body">
        Analysis objective
        <select
          value={objective}
          onChange={(e) => setObjective(e.target.value)}
          disabled={uploading}
          className="mt-2 block w-full rounded-lg border border-desk-line bg-desk-inset p-3 text-sm text-desk-ink"
        >
          <option value="full">Full analysis</option>
          <option value="visual">
            Explore charts without hypothesis tests
          </option>
          <option value="statistical">
            Statistical report without automatic charts
          </option>
        </select>
      </label>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_EXT.join(",")}
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />

      <motion.div
        role="button"
        tabIndex={uploading ? -1 : 0}
        aria-disabled={uploading}
        onKeyDown={(e) => {
          if (!uploading && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => !uploading && inputRef.current?.click()}
        animate={{
          scale: dragging ? 1.01 : 1,
          borderColor: dragging ? "#ff996f" : "#825864",
          backgroundColor: dragging ? "#48262c" : "#21171e",
        }}
        transition={{ type: "spring", stiffness: 320, damping: 26 }}
        className="cursor-pointer rounded-xl border border-dashed px-6 py-12 text-center transition-colors"
      >
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-desk-strong bg-desk-tint text-desk-action shadow-sm">
          {selectedFile ? (
            <FileSpreadsheet className="h-5 w-5" />
          ) : (
            <Upload className="h-5 w-5" />
          )}
        </div>

        <AnimatePresence mode="wait">
          {selectedFile ? (
            <motion.div
              key="selected"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              <p className="text-sm font-medium text-desk-ink break-all">
                {selectedFile.name}
              </p>
              <p className="mt-1 font-mono text-xs text-desk-body">
                {(selectedFile.size / 1024).toFixed(1)} KB · Click to replace
              </p>
            </motion.div>
          ) : (
            <motion.div
              key="empty"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              <p className="text-sm font-medium text-desk-ink break-all">
                Drop a dataset here, or{" "}
                <span className="text-desk-action underline underline-offset-4">
                  browse files
                </span>
              </p>
              <p className="mt-1.5 font-mono text-[11px] text-desk-body">
                CSV · TSV · XLSX · JSON · JSONL — up to 100 MB
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="mt-4 overflow-hidden"
          >
            <div className="flex items-start gap-2.5 rounded-lg border border-[#754452] bg-desk-error px-3.5 py-2.5 text-xs text-desk-rose">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mt-5 flex flex-col gap-3 ">
        <label className="flex items-start gap-2 text-xs leading-relaxed text-desk-body">
          <input type="checkbox" checked={allowCloud} disabled={uploading}
            onChange={(event) => setAllowCloud(event.target.checked)} className="mt-0.5" />
          <span>Use Gemini for this dataset. I agree to send metadata, selected analysis results
            and my ML goals to Google. These may contain data values. Leave this unchecked for local analysis.</span>
        </label>
        <div className="flex items-center gap-2 text-xs text-desk-body">
          <CheckCircle2 className="h-3.5 w-3.5 text-desk-action" />
          <span>You approve changes before cleaning.</span>
        </div>

        <motion.button
          type="button"
          whileHover={selectedFile && !uploading ? { y: -1 } : {}}
          whileTap={selectedFile && !uploading ? { scale: 0.98 } : {}}
          disabled={!selectedFile || uploading}
          onClick={() => void handleLaunch()}
          className="studio-launch"
        >
          {uploading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Profiling dataset…
            </>
          ) : (
            <>
              Start Analysis
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </motion.button>
      </div>
    </div>
  );
}
