"""Grounding Verification & Report Compilation (Steps 7-8)."""

from __future__ import annotations

import html
import re
from typing import Any

NUMBER_PATTERN = re.compile(r"(?<![A-Za-z_])-?\d+(?:,\d{3})*(?:\.\d+)?%?")


def _collect_known_numbers(obj: Any, out: set[float]) -> None:
    if isinstance(obj, bool):
        return
    if isinstance(obj, (int, float)):
        out.add(round(float(obj), 4))
        out.add(round(float(obj), 3))
        out.add(round(float(obj), 2))
        out.add(round(float(obj), 1))
        out.add(float(int(obj)))
    elif isinstance(obj, dict):
        for v in obj.values():
            _collect_known_numbers(v, out)
    elif isinstance(obj, list):
        for v in obj:
            _collect_known_numbers(v, out)


def verify_numbers_against_artifacts(
    insights: dict[str, Any],
    eda: dict[str, Any],
    stats_tests: dict[str, Any],
    profile: dict[str, Any],
) -> dict[str, Any]:
    """
    Lightweight grounding verifier: checks that numeric values cited in Agent 5's
    narrative match real numbers computed in profile, EDA, or statistical test artifacts.
    """
    known: set[float] = {0.0, 1.0, 2.0, 3.0, 4.0, 5.0, 10.0, 95.0, 100.0, 0.05}
    _collect_known_numbers(profile, known)
    _collect_known_numbers(eda, known)
    _collect_known_numbers(stats_tests, known)

    text_chunks = [insights.get("executive_summary", "")]
    for key in ("key_insights", "anomalies_and_risks", "limitations", "recommendations"):
        val = insights.get(key, [])
        if isinstance(val, list):
            text_chunks.extend(str(item) for item in val)
    full_text = "\n".join(text_chunks)

    found_tokens = NUMBER_PATTERN.findall(full_text)
    verified = 0
    unverified: list[str] = []

    for tok in found_tokens:
        cleaned = tok.replace(",", "").rstrip("%")
        try:
            val = float(cleaned)
        except ValueError:
            continue
        matched = any(abs(val - k) <= max(0.05, abs(k) * 0.02) for k in known)
        if matched:
            verified += 1
        else:
            if tok not in unverified:
                unverified.append(tok)

    total = verified + len(unverified)
    score = round((verified / total) * 100, 1) if total > 0 else 100.0
    return {
        "numbers_checked": total,
        "numbers_verified": verified,
        "unverified_numbers": unverified[:10],
        "grounding_score_pct": score,
    }


def render_markdown_report(
    dataset_name: str,
    run_id: str,
    profile: dict[str, Any],
    eda: dict[str, Any],
    stats_tests: dict[str, Any],
    insights: dict[str, Any],
    grounding: dict[str, Any],
    charts_meta: list[dict[str, Any]],
) -> str:
    """Compile a clean, portable Markdown report covering Steps 1-8."""
    lines = [
        f"# Noetrix Analytics Report — {dataset_name}",
        "",
        f"**Run ID:** `{run_id}`  ",
        f"**Rows:** {eda.get('row_count', profile.get('row_count', 0)):,} · "
        f"**Columns:** {eda.get('column_count', profile.get('column_count', 0))} · "
        f"**Grounding Score:** {grounding.get('grounding_score_pct', 100)}%",
        "",
        "## Executive Summary",
        insights.get("executive_summary", ""),
        "",
        "## Key Insights",
    ]
    for item in insights.get("key_insights", []):
        lines.append(f"- {item}")

    lines.extend(["", "## Anomalies & Risks"])
    for item in insights.get("anomalies_and_risks", []):
        lines.append(f"- {item}")

    lines.extend(["", "## Statistical Highlights"])
    strong_pairs = eda.get("correlations", {}).get("strong_pairs", [])
    if strong_pairs:
        lines.append("### Strong Correlations")
        for p in strong_pairs[:6]:
            lines.append(
                f"- **{p['col_a']}** ↔ **{p['col_b']}**: Pearson `r = {p['pearson_r']}` "
                f"({p['strength']} {p['direction']})"
            )
    sig_tests = [
        r
        for r in (
            *stats_tests.get("ttest_results", []),
            *stats_tests.get("anova_results", []),
            *stats_tests.get("chi2_results", []),
        )
        if r.get("significant")
    ]
    if sig_tests:
        lines.extend(["", "### Significant Hypothesis Tests"])
        for t in sig_tests[:8]:
            lines.append(
                f"- **{t['test']}**: p = `{t['p_value']}` · {t['note']} "
                f"(effect: `{t.get('effect_size')}` {t.get('effect_metric', '')})"
            )

    if charts_meta:
        lines.extend(["", "## Generated Visualizations"])
        for c in charts_meta:
            lines.append(f"- **{c['title']}** (`{c['chart_type']}`) — {c['caption']}")

    lines.extend(["", "## Recommendations"])
    for item in insights.get("recommendations", []):
        lines.append(f"- {item}")

    lines.extend(["", "## Limitations"])
    for item in insights.get("limitations", []):
        lines.append(f"- {item}")

    lines.append("")
    return "\n".join(lines)


def render_html_report(
    dataset_name: str,
    run_id: str,
    profile: dict[str, Any],
    eda: dict[str, Any],
    stats_tests: dict[str, Any],
    insights: dict[str, Any],
    grounding: dict[str, Any],
    charts_meta: list[dict[str, Any]],
) -> str:
    """Compile a standalone warm-editorial HTML report safe for download & sharing."""
    esc = html.escape

    def _li(items: list[str]) -> str:
        return "".join(f"<li>{esc(str(x))}</li>" for x in items) or "<li>None noted.</li>"

    sig_rows = ""
    for t in (
        *stats_tests.get("ttest_results", []),
        *stats_tests.get("anova_results", []),
        *stats_tests.get("chi2_results", []),
    )[:12]:
        badge = "Significant" if t.get("significant") else "Not sig."
        badge_bg = "#E6F5EE" if t.get("significant") else "#F4F3EF"
        badge_fg = "#0F5132" if t.get("significant") else "#52525B"
        sig_rows += (
            f"<tr>"
            f"<td>{esc(str(t.get('test')))}</td>"
            f"<td>{esc(str(t.get('note')))}</td>"
            f"<td><code>{esc(str(t.get('p_value')))}</code></td>"
            f"<td><code>{esc(str(t.get('effect_size')))}</code> {esc(str(t.get('effect_metric', '')))}</td>"
            f"<td><span style='background:{badge_bg};color:{badge_fg};padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600'>{badge}</span></td>"
            f"</tr>"
        )

    chart_cards = "".join(
        f"<div class='card'><strong>{esc(c['title'])}</strong><p>{esc(c['caption'])}</p></div>"
        for c in charts_meta
    )

    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Noetrix Report — {esc(dataset_name)}</title>
  <style>
    body {{ font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif; background: #FAF9F7; color: #18181B; margin: 0; padding: 40px 20px; line-height: 1.6; }}
    .wrap {{ max-width: 920px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E4E2DA; border-radius: 20px; padding: 40px; box-shadow: 0 12px 36px rgba(24,24,27,0.05); }}
    h1 {{ font-family: Georgia, serif; font-size: 34px; margin: 0 0 8px; letter-spacing: -0.02em; }}
    h2 {{ font-family: Georgia, serif; font-size: 22px; margin: 28px 0 10px; color: #0F5132; border-bottom: 1px solid #EFECE4; padding-bottom: 6px; }}
    .meta {{ color: #52525B; font-size: 13px; margin-bottom: 24px; }}
    .kpis {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin: 20px 0; }}
    .kpi {{ background: #FAF9F7; border: 1px solid #E4E2DA; border-radius: 12px; padding: 14px; }}
    .kpi .label {{ font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #71717A; }}
    .kpi .value {{ font-family: Georgia, serif; font-size: 28px; color: #18181B; margin-top: 4px; }}
    ul {{ padding-left: 20px; }}
    li {{ margin-bottom: 6px; }}
    table {{ width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 12px; }}
    th, td {{ text-align: left; padding: 10px; border-bottom: 1px solid #EFECE4; }}
    th {{ background: #FAF9F7; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #71717A; }}
    code {{ background: #F4F3EF; padding: 2px 6px; border-radius: 5px; font-size: 12px; }}
    .card {{ background: #FAF9F7; border: 1px solid #E4E2DA; border-radius: 12px; padding: 12px 14px; margin-bottom: 10px; }}
    .card p {{ margin: 4px 0 0; font-size: 13px; color: #52525B; }}
    .bar {{ height: 4px; border-radius: 4px; background: linear-gradient(90deg, #0F5132, #0F766E, #1D4ED8, #D95D39); margin-bottom: 24px; }}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="bar"></div>
    <h1>{esc(dataset_name)}</h1>
    <div class="meta">Noetrix Analytics Report · Run <code>{esc(run_id)}</code> · Grounding Score: <strong>{grounding.get('grounding_score_pct', 100)}%</strong></div>

    <div class="kpis">
      <div class="kpi"><div class="label">Rows</div><div class="value">{eda.get('row_count', profile.get('row_count', 0)):,}</div></div>
      <div class="kpi"><div class="label">Columns</div><div class="value">{eda.get('column_count', profile.get('column_count', 0))}</div></div>
      <div class="kpi"><div class="label">Hypothesis Tests</div><div class="value">{stats_tests.get('summary', {}).get('total_tests', 0)}</div></div>
      <div class="kpi"><div class="label">Charts Generated</div><div class="value">{len(charts_meta)}</div></div>
    </div>

    <h2>Executive Summary</h2>
    <p>{esc(insights.get('executive_summary', ''))}</p>

    <h2>Key Insights</h2>
    <ul>{_li(insights.get('key_insights', []))}</ul>

    <h2>Anomalies &amp; Risks</h2>
    <ul>{_li(insights.get('anomalies_and_risks', []))}</ul>

    <h2>Hypothesis Test Summary</h2>
    <table>
      <thead><tr><th>Test</th><th>Finding</th><th>p-value</th><th>Effect</th><th>Status</th></tr></thead>
      <tbody>{sig_rows or "<tr><td colspan='5'>No group comparison or independence tests applicable.</td></tr>"}</tbody>
    </table>

    <h2>Visualizations</h2>
    {chart_cards or "<p>No charts generated.</p>"}

    <h2>Prioritized Recommendations</h2>
    <ul>{_li(insights.get('recommendations', []))}</ul>

    <h2>Limitations</h2>
    <ul>{_li(insights.get('limitations', []))}</ul>
  </div>
</body>
</html>"""
