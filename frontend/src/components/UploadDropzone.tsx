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
  const [uploading, setUploading] = useState(false);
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
    [handleFile]
  );

  const handleLaunch = async () => {
    if (!selectedFile) return;
    setUploading(true);
    setError(null);
    try {
      const state = await createRun(selectedFile);
      router.push(`/runs/${encodeURIComponent(state.run_id)}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not upload dataset. Ensure FastAPI is running on port 8000."
      );
      setUploading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-[#E4E2DA] bg-white p-6 shadow-[0_12px_40px_rgba(24,24,27,0.05)] sm:p-8">
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_EXT.join(",")}
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />

      <motion.div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => !uploading && inputRef.current?.click()}
        animate={{
          scale: dragging ? 1.01 : 1,
          borderColor: dragging ? "#2563EB" : "#CBD5E1",
          backgroundColor: dragging ? "#EEF2FF" : "#F8FAFC",
        }}
        transition={{ type: "spring", stiffness: 320, damping: 26 }}
        className="cursor-pointer rounded-xl border border-dashed px-6 py-10 text-center transition-colors"
      >
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[#C7D2FE] bg-white text-[#2563EB] shadow-sm">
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
              <p className="text-sm font-medium text-[#18181B]">
                {selectedFile.name}
              </p>
              <p className="mt-1 font-mono text-xs text-[#71717A]">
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
              <p className="text-sm font-medium text-[#18181B]">
                Drop a dataset here, or{" "}
                <span className="text-[#0F5132] underline underline-offset-4">
                  browse files
                </span>
              </p>
              <p className="mt-1.5 font-mono text-[11px] text-[#71717A]">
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
            <div className="flex items-start gap-2.5 rounded-lg border border-[#F5D0A9] bg-[#FFF8EB] px-3.5 py-2.5 text-xs text-[#92400E]">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-xs text-[#52525B]">
          <CheckCircle2 className="h-3.5 w-3.5 text-[#0F5132]" />
          <span>Pauses at HITL Gate 1 before mutating data</span>
        </div>

        <motion.button
          type="button"
          whileHover={selectedFile && !uploading ? { y: -1 } : {}}
          whileTap={selectedFile && !uploading ? { scale: 0.98 } : {}}
          disabled={!selectedFile || uploading}
          onClick={() => void handleLaunch()}
          className="inline-flex items-center justify-center gap-2 rounded-xl border-2 border-[#111111] bg-[#E84A27] px-5 py-2.5 text-sm font-semibold text-white shadow-[3px_3px_0px_#111111] transition hover:bg-[#C93A1B] disabled:cursor-not-allowed disabled:border-[#DFDDD4] disabled:bg-[#DFDDD4] disabled:text-[#71716A] disabled:shadow-none"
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
