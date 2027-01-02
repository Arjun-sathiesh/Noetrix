import csv
import zipfile
from app.core.config import get_settings
from pathlib import Path
from typing import Any
import pandas as pd

SUPPORTED_EXTENSIONS = {".csv", ".tsv", ".xlsx", ".xls", ".json", ".jsonl"}
ENCODINGS_TO_TRY = ("utf-8-sig", "utf-8", "cp1252", "latin-1")


def _detect_delimiter(sample_text: str, default: str = ",") -> str:
    try:
        dialect = csv.Sniffer().sniff(sample_text, delimiters=",;\t|")
        return dialect.delimiter
    except csv.Error:
        first_line = sample_text.splitlines()[0] if sample_text.splitlines() else ""
        counts = {d: first_line.count(d) for d in (",", ";", "\t", "|")}
        best = max(counts, key=counts.get)  # type: ignore[arg-type]
        return best if counts[best] > 0 else default


def _deduplicate_columns(columns: list[Any]) -> tuple[list[str], int]:
    """Strip BOM/whitespace, replace empty names, and deduplicate repeated headers."""
    seen: dict[str, int] = {}
    cleaned: list[str] = []
    renamed_count = 0

    for idx, col in enumerate(columns):
        name = str(col).replace("\ufeff", "").strip()
        if not name:
            name = f"column_{idx + 1}"
            renamed_count += 1
        if name in seen:
            seen[name] += 1
            new_name = f"{name}_{seen[name]}"
            renamed_count += 1
            cleaned.append(new_name)
        else:
            seen[name] = 1
            cleaned.append(name)

    return cleaned, renamed_count


def _read_delimited(path: Path, force_delimiter: str | None = None) -> tuple[pd.DataFrame, dict[str, Any]]:
    raw_bytes = path.read_bytes()
    last_error: Exception | None = None

    for enc in ENCODINGS_TO_TRY:
        try:
            sample = raw_bytes[:16384].decode(enc)
            delimiter = force_delimiter or _detect_delimiter(sample)
            with path.open("r", encoding=enc, newline="") as fh:
                raw_header = next(csv.reader(fh, delimiter=delimiter), None)
            if not raw_header:
                raise ValueError("Delimited file has no header row.")
            deduped_header, renamed_count = _deduplicate_columns(raw_header)
            if len(deduped_header) > get_settings().max_columns:
                raise ValueError("Too many columns.")
            df = pd.read_csv(
                path,
                encoding=enc,
                sep=delimiter,
                header=0,
                names=deduped_header,
                keep_default_na=True,
                low_memory=False,
                nrows=get_settings().max_rows + 1,
            )
            return df, {
                "encoding": enc,
                "delimiter": delimiter,
                "renamed_headers": renamed_count,
            }
        except (UnicodeDecodeError, pd.errors.ParserError) as exc:
            last_error = exc
            continue

    raise ValueError(f"Could not decode or parse delimited file: {last_error}")


def load_dataset_with_meta(file_path: str | Path) -> tuple[pd.DataFrame, dict[str, Any]]:
    """
    Load CSV, TSV, Excel, JSON, or JSONL with real-world encoding, delimiter,
    header deduplication, and empty-row hardening.
    """
    path = Path(file_path)
    if not path.exists():
        raise FileNotFoundError(f"Dataset file not found: {path}")

    ext = path.suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise ValueError(
            f"Unsupported file format {ext!r}. Supported: {sorted(SUPPORTED_EXTENSIONS)}"
        )

    cfg = get_settings()
    if path.stat().st_size > cfg.max_upload_mb * 1024**2:
        raise ValueError("Upload exceeds size limit")
    if ext == ".xlsx":
        with zipfile.ZipFile(path) as archive:
            if (len(archive.infolist()) > 5000
                    or sum(info.file_size for info in archive.infolist()) > cfg.max_expanded_mb * 1024**2):
                raise ValueError("Workbook exceeds expansion limit")
    meta: dict[str, Any] = {"format": ext.lstrip(".")}

    if ext == ".csv":
        df, parse_meta = _read_delimited(path)
        meta.update(parse_meta)
    elif ext == ".tsv":
        df, parse_meta = _read_delimited(path, force_delimiter="\t")
        meta.update(parse_meta)
    elif ext in {".xlsx", ".xls"}:
        xl = pd.ExcelFile(path)
        meta["sheets"] = xl.sheet_names
        selected_sheet = None
        df = pd.DataFrame()
        for sheet in xl.sheet_names:
            candidate = xl.parse(sheet)
            if not candidate.empty and len(candidate.columns) > 0:
                df = candidate
                selected_sheet = sheet
                break
        if selected_sheet is None:
            raise ValueError("Excel workbook contains no non-empty sheets.")
        meta["selected_sheet"] = selected_sheet
    elif ext == ".jsonl":
        df = pd.read_json(path, lines=True)
    else:
        try:
            df = pd.read_json(path)
        except ValueError:
            df = pd.read_json(path, lines=True)
            meta["format"] = "jsonl"

    if (len(df) > cfg.max_rows or len(df.columns) > cfg.max_columns
            or df.size > cfg.max_cells):
        raise ValueError("Dataset exceeds processing dimensions")
    if df.empty or len(df.columns) == 0:
        raise ValueError("Uploaded dataset is empty or has no columns.")

    # Normalize & deduplicate column names (skip re-counting if already handled in _read_delimited)
    if "renamed_headers" not in meta:
        new_cols, renamed_count = _deduplicate_columns(list(df.columns))
        df.columns = new_cols
        meta["renamed_headers"] = renamed_count

    # Strip completely empty rows safely
    before_rows = len(df)
    df = df.dropna(how="all").reset_index(drop=True)
    meta["empty_rows_dropped"] = before_rows - len(df)

    if df.empty:
        raise ValueError("Uploaded dataset contains only empty rows.")

    return df, meta


def load_dataset(file_path: str | Path) -> pd.DataFrame:
    """Convenience wrapper returning only the loaded DataFrame."""
    df, _ = load_dataset_with_meta(file_path)
    return df
