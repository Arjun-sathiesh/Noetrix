import type {
  AuthUser,
  AutoMlResponse,
  ChartItem,
  ChartsArtifact,
  CleaningOperation,
  DashboardMeta,
  DashboardSnapshot,
  EdaArtifact,
  HealthStatus,
  InsightsArtifact,
  MlSpec,
  ProfileArtifact,
  RunHistoryItem,
  RunState,
  StatsTestsArtifact,
  TuningResponse,
} from "./types";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8000";

// All API requests use an HttpOnly session cookie. No credentials enter JS storage.
function authHeaders(extra?: HeadersInit): HeadersInit {
  return { "X-Noetrix-Request": "1", ...(extra as Record<string, string> | undefined) };
}

function apiFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  return fetch(input, { ...init, credentials: "include",
    headers: { ...authHeaders(), ...(init.headers as Record<string, string> | undefined) } });
}

async function parseError(res: Response): Promise<string> {
  try {
    const body = await res.json();
    if (typeof body?.detail === "string") return body.detail;
  } catch {
    // ignore JSON parse failure
  }
  return `Request failed (${res.status})`;
}

export async function getHealth(): Promise<HealthStatus> {
  const res = await apiFetch(`${API_BASE}/health`, { cache: "no-store" });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function createRun(file: File, objective = "full", allowCloud = false): Promise<RunState> {
  const form = new FormData();
  form.append("file", file);
  form.append("objective", objective);
  form.append("allow_cloud_analysis", String(allowCloud));
  const res = await apiFetch(`${API_BASE}/runs`, {
    method: "POST",
    headers: authHeaders(),
    body: form,
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function listRuns(): Promise<{ runs: RunHistoryItem[]; authenticated: boolean }> {
  const res = await apiFetch(`${API_BASE}/runs`, {
    cache: "no-store",
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function deleteRunById(runId: string): Promise<void> {
  const res = await apiFetch(`${API_BASE}/runs/${encodeURIComponent(runId)}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(await parseError(res));
}

export async function authSignup(payload: {
  email: string;
  name: string;
  password: string;
}): Promise<{ message: string }> {
  const res = await apiFetch(`${API_BASE}/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function authLogin(payload: {
  email: string;
  password: string;
}): Promise<{ user?: AuthUser; challenge?: string }> {
  const res = await apiFetch(`${API_BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function authGoogle(idToken: string): Promise<{ user: AuthUser }> {
  const res = await apiFetch(`${API_BASE}/auth/google`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id_token: idToken }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function authLogout(): Promise<void> {
  const res = await apiFetch(`${API_BASE}/auth/logout`, {
    method: "POST",
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(await parseError(res));
}

export async function authMe(): Promise<{ user: AuthUser }> {
  const res = await apiFetch(`${API_BASE}/auth/me`, {
    cache: "no-store",
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function getRun(runId: string): Promise<RunState> {
  const res = await apiFetch(`${API_BASE}/runs/${encodeURIComponent(runId)}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function getProfileArtifact(runId: string): Promise<ProfileArtifact> {
  const res = await apiFetch(
    `${API_BASE}/runs/${encodeURIComponent(runId)}/artifacts/profile`,
    { cache: "no-store" }
  );
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function approveCleaning(
  runId: string,
  operations: CleaningOperation[]
): Promise<RunState> {
  const res = await apiFetch(
    `${API_BASE}/runs/${encodeURIComponent(runId)}/approve-cleaning`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operations }),
    }
  );
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function getEdaArtifact(runId: string): Promise<EdaArtifact> {
  const res = await apiFetch(
    `${API_BASE}/runs/${encodeURIComponent(runId)}/artifacts/eda`,
    { cache: "no-store" }
  );
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function getStatsTestsArtifact(
  runId: string
): Promise<StatsTestsArtifact> {
  const res = await apiFetch(
    `${API_BASE}/runs/${encodeURIComponent(runId)}/artifacts/stats_tests`,
    { cache: "no-store" }
  );
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function getChartsArtifact(runId: string): Promise<ChartsArtifact> {
  const res = await apiFetch(
    `${API_BASE}/runs/${encodeURIComponent(runId)}/artifacts/charts`,
    { cache: "no-store" }
  );
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function getInsightsArtifact(
  runId: string
): Promise<InsightsArtifact> {
  const res = await apiFetch(
    `${API_BASE}/runs/${encodeURIComponent(runId)}/artifacts/insights`,
    { cache: "no-store" }
  );
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export function getReportDownloadUrl(
  runId: string,
  format: "report_html" | "report_md"
): string {
  return `${API_BASE}/runs/${encodeURIComponent(runId)}/artifacts/${format}`;
}

export async function getDashboardMeta(runId: string): Promise<DashboardMeta> {
  const res = await apiFetch(
    `${API_BASE}/runs/${encodeURIComponent(runId)}/dashboard-meta`,
    { cache: "no-store" }
  );
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function queryDashboard(
  runId: string,
  filters: Record<string, string[]>,
  maxCharts = 20
): Promise<DashboardSnapshot> {
  const res = await apiFetch(
    `${API_BASE}/runs/${encodeURIComponent(runId)}/dashboard-query`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filters, max_charts: maxCharts }),
    }
  );
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function buildCustomDashboardChart(
  runId: string,
  payload: {
    chart_type: string;
    x_col: string;
    y_col?: string;
    group_col?: string;
    filters: Record<string, string[]>;
  }
): Promise<ChartItem> {
  const res = await apiFetch(
    `${API_BASE}/runs/${encodeURIComponent(runId)}/dashboard-custom-chart`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export function getCleanCsvExportUrl(runId: string): string {
  return `${API_BASE}/runs/${encodeURIComponent(runId)}/export/clean-csv`;
}

export async function frameAutoMlGoal(
  runId: string,
  goal: string
): Promise<{ ml_spec: MlSpec }> {
  const res = await apiFetch(
    `${API_BASE}/runs/${encodeURIComponent(runId)}/automl/frame`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ goal }),
    }
  );
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function approveAutoMlSettings(runId: string, mlSpec: MlSpec): Promise<{ml_spec: MlSpec}> {
  const response = await apiFetch(`${API_BASE}/runs/${encodeURIComponent(runId)}/automl/approve`, {
    method: "POST", headers: {"Content-Type": "application/json"},
    body: JSON.stringify({ml_spec: mlSpec}),
  });
  if (!response.ok) throw new Error(await parseError(response));
  return response.json();
}

export async function setCloudConsent(runId: string, allow: boolean): Promise<void> {
  const response = await apiFetch(`${API_BASE}/runs/${encodeURIComponent(runId)}/cloud-consent`, {
    method: "POST", headers: {"Content-Type": "application/json"},
    body: JSON.stringify({allow_cloud_analysis: allow}),
  });
  if (!response.ok) throw new Error(await parseError(response));
}

export async function trainAutoMlModels(
  runId: string,
  mlSpec: MlSpec
): Promise<AutoMlResponse> {
  const res = await apiFetch(
    `${API_BASE}/runs/${encodeURIComponent(runId)}/automl/train`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ml_spec: mlSpec }),
    }
  );
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export interface AutoMlStreamEvent {
  type:
    | "start"
    | "fold_prep"
    | "model_started"
    | "model_done"
    | "model_skipped"
    | "refitting_winner"
    | "complete"
    | "error";
  preset?: string;
  total_models?: number;
  cv_rows?: number;
  total_rows?: number;
  sampled?: boolean;
  models?: { key: string; name: string; family: string }[];
  key?: string;
  name?: string;
  family?: string;
  message?: string;
  index?: number;
  total?: number;
  entry?: import("./types").LeaderboardEntry;
  model?: string;
  reason?: string;
  rows?: number;
  payload?: AutoMlResponse;
}

export async function trainAutoMlModelsStream(
  runId: string,
  mlSpec: MlSpec,
  onEvent: (event: AutoMlStreamEvent) => void
): Promise<AutoMlResponse | null> {
  const res = await apiFetch(
    `${API_BASE}/runs/${encodeURIComponent(runId)}/automl/train-stream`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ml_spec: mlSpec }),
    }
  );
  if (!res.ok || !res.body) {
    throw new Error(await parseError(res));
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalPayload: AutoMlResponse | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() || "";
    for (const chunk of chunks) {
      const line = chunk.trim();
      if (!line.startsWith("data:")) continue;
      const jsonText = line.slice(5).trim();
      if (!jsonText) continue;
      const event = JSON.parse(jsonText) as AutoMlStreamEvent;
      onEvent(event);
      if (event.type === "complete" && event.payload) {
        finalPayload = event.payload;
      }
      if (event.type === "error") {
        throw new Error(event.message || "AutoML streaming failed.");
      }
    }
  }
  return finalPayload;
}

export function getModelDownloadUrl(runId: string, modelKey: string): string {
  return `${API_BASE}/runs/${encodeURIComponent(runId)}/automl/models/${encodeURIComponent(modelKey)}/download`;
}

export async function tuneAutoMlModel(
  runId: string,
  payload: {
    model_key: string;
    n_trials: number;
    allow_class_weight: boolean;
    baseline_score?: number | null;
    ml_spec?: MlSpec;
  }
): Promise<TuningResponse> {
  const res = await apiFetch(
    `${API_BASE}/runs/${encodeURIComponent(runId)}/automl/tune`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export function getTunedModelDownloadUrl(runId: string): string {
  return `${API_BASE}/runs/${encodeURIComponent(runId)}/automl/tuned-model/download`;
}

export function getPredictScriptDownloadUrl(runId: string): string {
  return `${API_BASE}/runs/${encodeURIComponent(runId)}/automl/predict-script/download`;
}

export async function verifyEmail(token: string): Promise<{message: string}> {
  const res = await apiFetch(`${API_BASE}/auth/verify`, {
    method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({token}),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function accountRecovery(email: string, resend = false) {
  const res = await apiFetch(`${API_BASE}/auth/${resend ? "resend-verification" : "recovery"}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({email}),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json() as Promise<{message: string}>;
}
export async function resetPassword(token: string, password: string) {
  const res = await apiFetch(`${API_BASE}/auth/reset-password`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({token, password}),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json() as Promise<{message: string}>;
}

export async function authLoginCode(challenge: string, code: string): Promise<{user: AuthUser}> {
  const res = await apiFetch(`${API_BASE}/auth/login-code`, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({challenge, code})});
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}
