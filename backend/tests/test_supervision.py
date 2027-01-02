import pandas as pd
import pytest
from tests.helpers import TestClient, approve as approve_ml

from app.api.main import app
from app.agents import supervisor
from app.agents.critics import evaluate_ml
from app.core.config import get_settings

CSV = b"group,region,amount\na,x,1\na,y,2\nb,x,3\nb,y,4\na,x,5\nb,y,6\n"


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("ARTIFACTS_DIR", str(tmp_path))
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "runs.db"))
    monkeypatch.setenv("GEMINI_API_KEY", "")
    get_settings.cache_clear()
    def local_worker(module, name, *args, **kwargs):
        execute = supervisor.run_automl_agent if name == "run_automl_agent" else supervisor.run_tuning_agent
        return execute(*args, **kwargs)
    monkeypatch.setattr(supervisor, "run_task", local_worker)
    with TestClient(app) as api:
        yield api
    get_settings.cache_clear()


def upload(client, objective="full", data=CSV):
    response = client.post("/runs", files={"file": ("demo.csv", data, "text/csv")},
                           data={"objective": objective})
    assert response.status_code == 200, response.text
    return response.json()


def approve(client, state, ops):
    response = client.post(f"/runs/{state['run_id']}/approve-cleaning", json={"operations": ops})
    assert response.status_code == 200, response.text
    return response.json()


@pytest.mark.parametrize("goal", ["full", "visual", "statistical"])
def test_objectives_and_sparse_feedback(client, goal):
    paused = upload(client, goal)
    assert paused["execution_plan"]["objective"] == goal
    result = approve(client, paused, [])
    assert result["stage"] == "report_ready", result["agent_messages"]
    assert ("charts" in result["artifact_paths"]) == (goal != "statistical")
    assert result["attempts"]["eda_and_stats"] == (1 if goal == "visual" else 2)
    assert result["execution_plan"]["tests"] == (goal != "visual")
    assert result["agent_messages"][-1]["kind"] == "result"
    reviews = [m for m in result["agent_messages"] if m["kind"] == "validate"]
    analysis_reviews = [m for m in reviews if m["receiver"] == "analysis_critic"]
    expected = {"eda_and_stats", "insight_and_report"}
    if goal != "statistical":
        expected.add("visualization")
    assert {m["sender"] for m in analysis_reviews} == expected
    old_names = {"statistics_critic", "visualization_critic", "insights_critic"}
    assert not any(m["sender"] in old_names or m["receiver"] in old_names
                   for m in result["agent_messages"])
    if goal != "visual":
        stats = client.get(f"/runs/{result['run_id']}/artifacts/stats_tests").json()
        assert not stats["chi2_results"]
        assert any(m["kind"] == "revision" for m in result["agent_messages"])


def test_cleaning_reapproval_and_budget(client):
    initial = upload(client)
    ops = [{"id":"bad","action":"cast_numeric","column":"missing","reason":"bad input"}]
    revised = approve(client, initial, ops)
    assert revised["stage"] == "awaiting_cleaning_approval"
    assert not revised["cleaning_plan"][0]["approved"]
    assert not revised.get("clean_data_path") and "eda" not in revised["artifact_paths"]
    assert approve(client, revised, revised["cleaning_plan"])["stage"] == "report_ready"
    again = approve(client, upload(client), ops)
    blocked = approve(client, again, ops)
    assert blocked["stage"] == "review_required"
    assert "report_html" not in blocked["artifact_paths"]


def test_reject_unverified_report(client, monkeypatch):
    original = supervisor.critics.analysis
    monkeypatch.setattr(supervisor.critics, "analysis", lambda state:
        "Unsupported claim" if state["current_task"] == "insight_and_report" else original(state))
    result = approve(client, upload(client, "visual"), [])
    assert result["stage"] == "review_required"
    assert result["attempts"]["insight_and_report"] == 2
    assert client.get(f"/runs/{result['run_id']}/artifacts/report_html").status_code == 404


def test_ml_gate_and_leakage(client):
    df = pd.DataFrame({"churn":[0,1]*12, "copy":[0,1]*12, "age":[20,30,40,50]*6})
    run = upload(client, data=df.to_csv(index=False).encode())
    base = f"/runs/{run['run_id']}/automl"
    spec = client.post(base+"/frame", json={"goal":"Predict churn"}).json()["ml_spec"]
    assert "copy" in spec["excluded_columns"]
    spec = approve_ml(client, run["run_id"], spec)
    spec["excluded_columns"] = []
    res = client.post(base+"/train", json={"ml_spec":{**spec, "confirmed": True}})
    assert res.status_code == 409
    assert client.post(base+"/tune", json={"model_key":"svc","n_trials":31}).status_code == 422
    assert approve(client, run, [])["stage"] == "report_ready"
    assert "gaps" in evaluate_ml({"leaderboard":[{"name":"tree","cv_score":.8,"overfitting_warning":True}]})


def test_visual_feedback_restores_computed_caption(client, monkeypatch):
    from app.agents import visualization_agent
    from app.core.state import ChartCaption, VisualizationPlan

    class InvalidCaption:
        def with_structured_output(self, schema):
            return self

        def invoke(self, messages):
            import json
            first = json.loads(messages[-1].content)[0]
            return VisualizationPlan(captions=[ChartCaption(
                chart_id=first["chart_id"], title="Invented", caption="Revenue rose 9999999%")])

    monkeypatch.setattr(visualization_agent, "get_llm", lambda **kw: InvalidCaption())
    result = approve(client, upload(client, "visual"), [])
    assert result["stage"] == "report_ready"
    assert result["attempts"]["visualization"] == 2
    assert "9999999" not in str(result["charts_meta"])
    assert any(m["receiver"] == "visualization" and m["kind"] == "replan"
               for m in result["agent_messages"])


def test_conversion_loss_detected_before_imputation(client):
    state = upload(client, data=b"bad,x\n1,10\n2,11\nnot_numeric,12\nnot_numeric,13\n")
    ops = [{"id":str(i),"action":action,"column":"bad","reason":"test"}
           for i,action in enumerate(["cast_numeric","impute_numeric_mean"])]
    result = approve(client, state, ops)
    assert result["stage"] == "awaiting_cleaning_approval"
    assert not any(op["approved"] for op in result["cleaning_plan"])
    resumed = approve(client, result, result["cleaning_plan"])
    assert resumed["stage"] == "report_ready"
    assert pd.read_parquet(supervisor.ArtifactStore().run_dir(resumed["run_id"]) / "clean_analytics.parquet")["bad"].tolist().count("not_numeric") == 2


def test_report_recovery(client, monkeypatch):
    from app.agents import insight_report_agent
    from app.core.state import FinalInsightsReport

    class BadReport:
        def with_structured_output(self, schema):
            return self

        def invoke(self, messages):
            return FinalInsightsReport(executive_summary="Revenue reached 99999999999.")

    monkeypatch.setattr(insight_report_agent, "get_llm", lambda **kw: BadReport())
    result = approve(client, upload(client, "full"), [])
    assert result["stage"] == "report_ready"
    assert result["attempts"]["insight_and_report"] == 2
    assert "99999999999" not in str(result["insights"])
    report = client.get(f"/runs/{result['run_id']}/artifacts/report_html")
    assert report.status_code == 200 and "99999999999" not in report.text


class Proposal:
    """Offline structured model stub. No Gemini credentials needed."""
    def __init__(self, **fields):
        self.fields = fields

    def with_structured_output(self, schema):
        self.schema = schema
        return self

    def invoke(self, messages):
        assert "untrusted data" in messages[0].content
        return self.schema(**self.fields)


def test_guarded_strategy_and_supervision(client, monkeypatch):
    from app.agents import planner
    monkeypatch.setattr(planner, "get_llm", lambda: Proposal(
        priority_columns=["region", "amount"], focus="segments",
        max_charts=1, rationale="Compare regions."))
    actions = iter(["standard", "standard", "strict", "computed_only", "standard"])
    monkeypatch.setattr(supervisor, "get_llm", lambda: Proposal(
        action=next(actions), rationale="Use the safest available mode."))
    paused = upload(client)
    assert paused["stage"] == "awaiting_cleaning_approval"
    result = approve(client, paused, [])
    assert result["stage"] == "report_ready"
    assert result["execution_plan"]["strategy"]["priority_columns"] == ["region", "amount"]
    assert result["attempts"]["eda_and_stats"] == 1
    assert len(result["charts_meta"]) == 1
    assert sum("Gemini selected" in m["detail"] for m in result["agent_messages"]) == 5


@pytest.mark.parametrize("priority,cap", [(["invented"], 2), (["amount"], 99)])
def test_unsafe_model_decisions_fall_back(client, monkeypatch, priority, cap):
    from app.agents import planner
    monkeypatch.setattr(planner, "get_llm", lambda: Proposal(
        priority_columns=priority, focus="quality", max_charts=cap, rationale="Test"))
    monkeypatch.setattr(supervisor, "get_llm", lambda: Proposal(
        action="standard", rationale="Proceed despite failed validation."))
    paused = upload(client)
    assert "strategy" not in paused["execution_plan"]
    assert any(m["sender"] == "planner" and m["kind"] == "warning"
               for m in paused["agent_messages"])
    result = approve(client, paused, [])
    assert result["attempts"]["eda_and_stats"] == 2
    assert result["stage"] == "report_ready"


def test_model_cannot_bypass_approval_or_publish_rejected_work(client, monkeypatch):
    from app.agents import cleaning_agent, automl_agent
    monkeypatch.setattr(cleaning_agent, "get_llm", lambda **kw: Proposal(
        summary="Delete column.", operations=[dict(id="d", action="drop_column",
        column="amount", reason="Remove", approved=True)]))
    paused = upload(client)
    assert paused["stage"] == "awaiting_cleaning_approval"
    assert not next(op for op in paused["cleaning_plan"] if op["action"] == "drop_column")["approved"]
    monkeypatch.setattr(automl_agent, "get_llm", lambda **kw: Proposal(
        goal="Train", task_type="binary_cls", target_column="region", metric="f1", confirmed=True))
    spec, trace = automl_agent.frame_ml_problem("Predict region", paused["schema_summary"])
    assert not spec["confirmed"] and not trace["used_llm"]
    monkeypatch.setattr(supervisor, "get_llm", lambda: Proposal(
        action="escalate", rationale="Unsafe to continue."))
    blocked = approve(client, paused, [])
    assert blocked["stage"] == "review_required"
    assert "stats_tests" not in blocked["artifact_paths"]


def test_guardrails_reject_markup_and_invented_scores():
    from app.agents.guardrails import Rejected, grounded, invoke
    from app.core.state import AutoMlExplanation
    with pytest.raises(Rejected):
        invoke(Proposal(summary="<script>bad</script>", winner_rationale="Test"),
               AutoMlExplanation, "Explain")
    explanation = AutoMlExplanation(summary="Score 85%", winner_rationale="Highest score")
    assert grounded(explanation, {"score": 0.85})["summary"] == "Score 85%"
    with pytest.raises(Rejected):
        grounded(explanation, {"score": 0.55})


def test_provider_outage_preserves_local_execution_and_redacts_errors(client, monkeypatch):
    from app.agents import planner

    class Offline(Proposal):
        def invoke(self, messages):
            raise TimeoutError("sensitive provider detail")

    monkeypatch.setattr(planner, "get_llm", Offline)
    monkeypatch.setattr(supervisor, "get_llm", Offline)
    result = approve(client, upload(client), [])
    assert result["stage"] == "report_ready"
    messages = result["agent_messages"]
    assert "sensitive provider detail" not in str(messages)
    assert any("Local rules selected retry" in m["detail"] and m["attempt"] == 2
               for m in messages)


def test_planning_and_delegation_order(client, monkeypatch):
    from app.agents import planner
    schemas = []
    original = planner.make_plan

    def track_schema(state, df=None):
        schemas.append(state["schema_summary"])
        return original(state, df)

    monkeypatch.setattr(planner, "make_plan", track_schema)
    paused = upload(client)
    assert "quality_flags" not in schemas[0]
    assert "quality_flags" in schemas[1]
    assert paused["completed"] == ["profile", "propose_cleaning"]
    assert not paused["cleaning_approved"]
    assert "cleaning_log" not in paused["artifact_paths"]
    result = approve(client, paused, [])
    messages = result["agent_messages"]
    workers = [m["receiver"] for m in messages
               if m["sender"] == "supervisor" and m["kind"] == "delegate"]
    assert workers[:3] == ["profile", "propose_cleaning", "apply_cleaning"]
    assert result["completed"] == [step["agent"] for step in result["execution_plan"]["tasks"]]


@pytest.mark.parametrize("endpoint", ["train", "train-stream"])
def test_supervised_training_preserves_analytics_pause(client, monkeypatch, endpoint):
    run = upload(client)
    base = f"/runs/{run['run_id']}/automl"
    monkeypatch.setattr(supervisor, "get_llm", lambda: Proposal(
        action="computed_only", rationale="Use local summaries."))
    spec = client.post(base + "/frame", json={"goal": "Predict region"}).json()["ml_spec"]
    assert not spec["confirmed"]
    calls = []

    def train(df, spec, **kwargs):
        calls.append((spec["confirmed"], kwargs["computed_only"]))
        return {"leaderboard": [{"name": "tree", "cv_score": 0.8}]}, {}, {}

    monkeypatch.setattr(supervisor, "run_automl_agent", train)
    confirmed = client.post(base + "/approve", json={"ml_spec": spec})
    assert confirmed.status_code == 200
    spec = confirmed.json()["ml_spec"]
    response = client.post(base + "/" + endpoint, json={"ml_spec": spec})
    assert response.status_code == 200 and "leaderboard" in response.text
    assert calls == [(True, True)]
    state = client.get(f"/runs/{run['run_id']}").json()
    assert state["stage"] == "awaiting_cleaning_approval"
    delegated = [m["receiver"] for m in state["agent_messages"]
                 if m["sender"] == "supervisor" and m["kind"] == "delegate"]
    assert delegated[-2:] == ["automl", "automl"]
    assert approve(client, run, [])["stage"] == "report_ready"


@pytest.mark.parametrize("endpoint", ["train", "train-stream"])
def test_automl_proposal_waits_for_human_approval(client, monkeypatch, endpoint):
    run = upload(client)
    base = f"/runs/{run['run_id']}/automl"
    def unexpected_training(*args, **kwargs):
        pytest.fail("Training started without human approval")
    monkeypatch.setattr(supervisor, "run_automl_agent", unexpected_training)
    response = client.post(base + "/frame", json={"goal": "Predict region"})
    assert response.status_code == 200
    proposed = response.json()["ml_spec"]
    assert proposed["confirmed"] is False
    assert response.json()["trace_entry"]["agent"] == "automl_agent"
    assert response.json()["trace_entry"]["stage"] == "automl_awaiting_approval"
    for settings in [proposed, {k:v for k,v in proposed.items() if k != "confirmed"}]:
        blocked = client.post(base + "/" + endpoint, json={"ml_spec": settings})
        assert blocked.status_code == 409
    state = client.get(f"/runs/{run['run_id']}").json()
    assert "leaderboard" not in state["artifact_paths"]
    assert state["stage"] == "awaiting_cleaning_approval"
    assert any(m["sender"] == "supervisor" and m["receiver"] == "user"
               and m["kind"] == "request" for m in state["agent_messages"])
