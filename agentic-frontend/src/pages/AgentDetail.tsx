import { useEffect, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { Layout } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ArrowLeft, ExternalLink, Info, CheckCircle, XCircle } from "lucide-react";
import { useEvaluationStore } from "@/store/useEvaluationStore";
import { createApiClient } from "@/lib/api";

// ----- DEMO seed + adapter so page works without backend or prior navigation -----
import { demoEvaluation } from "@/demo/demoEvaluation";              // named export
import { adaptToLegacySchema } from "@/lib/adapters";               // maps R&Q -> Assumption Control

type MetricKey = "instruction_following" | "coherence_accuracy" | "hallucination_detection" | "relevance_quality";
const METRIC_LABEL: Record<MetricKey, string> = {
  instruction_following: "Instruction Following",
  coherence_accuracy: "Coherence & Accuracy",
  hallucination_detection: "Hallucination Detection",
  relevance_quality: "Relevance & Quality",
};
const METRIC_ORDER: MetricKey[] = [
  "instruction_following",
  "hallucination_detection",
  "relevance_quality",
  "coherence_accuracy",
];

const pct = (v?: number) => (typeof v === "number" ? `${Math.round(v * 100)}%` : "--");
const joinContext = (ctx: string[] | string | null | undefined) =>
  !ctx ? "" : Array.isArray(ctx) ? ctx.join(" ") : ctx;

export default function AgentDetail() {
  const params = useParams();
const id =
  (params.id as string | undefined) ??
  (params.agentId as string | undefined) ??
  (params.agent as string | undefined) ??
  '';
  const navigate = useNavigate();
  const { evaluationResult, setEvaluationResult, settings } = useEvaluationStore();
  const apiClient = createApiClient(settings.baseUrl);

  useEffect(() => {
  if (!evaluationResult) {
    setEvaluationResult(demoEvaluation); // or adaptToLegacySchema(demoEvaluation)
  }
}, [evaluationResult, setEvaluationResult]);

if (!evaluationResult) {
  return (
    <Layout title="Agent Details">
      <Card className="shadow-card">
        <CardContent className="p-6">
          <div className="text-lg font-semibold">Loading demo agent…</div>
          <p className="text-muted-foreground">Seeding demo data for agent_00.</p>
        </CardContent>
      </Card>
    </Layout>
  );
}

  // new
const raw = (evaluationResult as any) ?? null;
const agents = raw?.agent_results ?? [];


  // Flexible agent finder
  const agent = useMemo(() => {
    if (!id || agents.length === 0) return undefined;

    // normalize variants
    const idStr = String(id);
    const numeric = /^\d+$/.test(idStr) ? Number(idStr) : NaN;
    const pad2 = (n: number) => n.toString().padStart(2, "0");

    // try exact match first
    let found = agents.find((a: any) => a.agent_id === idStr);
    if (found) return found;

    // support "agent00" → "agent_00"
    if (!found && idStr.startsWith("agent") && !idStr.includes("_")) {
      const candidate = "agent_" + idStr.replace(/^agent/, "");
      found = agents.find((a: any) => a.agent_id === candidate);
      if (found) return found;
    }

    // support numeric index "0" → "agent_00"
    if (!found && Number.isFinite(numeric)) {
      const alt = `agent_${pad2(numeric as number)}`;
      found = agents.find((a: any) => a.agent_id === alt) ?? agents[numeric as number];
      if (found) return found;
    }

    // final fallback: match by name
    found = agents.find((a: any) => a.agent_name.toLowerCase() === idStr.toLowerCase());
    return found;
  }, [id, agents]);

  if (!agent) {
    return (
      <Layout title="Agent Details">
        <Card className="shadow-card">
          <CardContent className="p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="text-lg font-semibold">Agent not found</div>
              <Button variant="outline" onClick={() => navigate(-1)}>
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back
              </Button>
            </div>
            <p className="text-muted-foreground">
              Open this page from the Dashboard leaderboard after loading an evaluation (or use the demo button).
            </p>
          </CardContent>
        </Card>
      </Layout>
    );
  }

  const tests = agent.test_results ?? [];

  // metric averages
  const averages = METRIC_ORDER.reduce<Record<MetricKey, number>>((acc, k) => {
    const vals = tests
      .map((t: any) => t.metric_scores?.[k]?.score)
      .filter((v: any) => typeof v === "number");
    acc[k] = vals.length ? vals.reduce((s: number, v: number) => s + v, 0) / vals.length : 0;
    return acc;
  }, { instruction_following:0, coherence_accuracy:0, hallucination_detection:0, relevance_quality:0 });

  const overall =
    typeof agent.overall_score === "number"
      ? agent.overall_score
      : METRIC_ORDER.reduce((s, k) => s + (averages[k] ?? 0), 0) / METRIC_ORDER.length;

  const passed = overall >= 0.5;
  const totalPass = tests.filter((t: any) =>
    METRIC_ORDER.every((k) => t.metric_scores?.[k]?.success !== false)
  ).length;

  return (
    <Layout title={`Agent: ${agent.agent_name}`}>
      <div className="space-y-8">
        {/* Header */}
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl font-bold">{agent.agent_name}</h1>
            <p className="text-sm text-muted-foreground">
              ID: {agent.agent_id} • Domain: {agent.domain ?? "general"} • Tests: {tests.length}
            </p>
          </div>
          <div className="flex gap-2">
            <Badge variant={passed ? "default" : "destructive"} className="text-base px-3 py-1">
              {passed ? (
                <span className="inline-flex items-center gap-1">
                  <CheckCircle className="h-4 w-4" /> PASS ({pct(overall)})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <XCircle className="h-4 w-4" /> FAIL ({pct(overall)})
                </span>
              )}
            </Badge>
            <Button
              variant="outline"
              onClick={() => window.open(apiClient.getAgentUrl(agent.agent_id), "_blank")}
            >
              <ExternalLink className="mr-2 h-4 w-4" />
              Open HTML Report
            </Button>
            <Button variant="outline" onClick={() => navigate(-1)}>
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back
            </Button>
          </div>
        </div>

        {/* Metric summary */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="shadow-card">
            <CardHeader>
              <CardTitle>Metric Averages</CardTitle>
              <CardDescription>Average score across all tests</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {METRIC_ORDER.map((k) => (
                  <div key={k} className="flex items-center justify-between rounded-lg border p-3">
                    <div className="flex items-center gap-2">
                      <Info className="h-4 w-4 text-muted-foreground" />
                      <span className="text-sm font-medium">{METRIC_LABEL[k]}</span>
                    </div>
                    <span className="text-sm font-semibold">{pct(averages[k])}</span>
                  </div>
                ))}
              </div>
              <div className="mt-4 text-sm text-muted-foreground">
                Overall: <span className="font-semibold">{pct(overall)}</span> •
                Tests passed (all metrics success):{" "}
                <span className="font-semibold">
                  {totalPass}/{tests.length}
                </span>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Per-test table */}
        <Card className="shadow-card">
          <CardHeader>
            <CardTitle>Per-Test Results</CardTitle>
            <CardDescription>
              Scores, thresholds, success flags, I/O, context, and per-metric reasoning
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>#</TableHead>
                  {METRIC_ORDER.map((k) => (
                    <TableHead key={k}>
                      <div className="flex flex-col">
                        <span>{METRIC_LABEL[k]}</span>
                        <span className="text-[10px] text-muted-foreground">score / threshold / success</span>
                      </div>
                    </TableHead>
                  ))}
                  <TableHead>Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tests.map((t: any, i: number) => {
                  const ms = t.metric_scores || {};
                  const cell = (k: MetricKey) => {
                    const m = ms[k];
                    if (!m) return <div className="text-muted-foreground">—</div>;
                    return (
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{pct(m.score)}</span>
                        <span className="text-xs text-muted-foreground">/ {pct(m.threshold)}</span>
                        <Badge variant={m.success ? "default" : "destructive"} className="ml-1">
                          {m.success ? "PASS" : "FAIL"}
                        </Badge>
                      </div>
                    );
                  };

                  return (
                    <TableRow key={t.test_case_id ?? i} className="align-top">
                      <TableCell className="whitespace-nowrap">{t.test_case_id ?? i + 1}</TableCell>
                      {METRIC_ORDER.map((k) => (
                        <TableCell key={k}>{cell(k)}</TableCell>
                      ))}
                      <TableCell>
                        <details className="rounded-md border p-3 open:shadow-sm">
                          <summary className="cursor-pointer text-sm font-medium">View</summary>
                          <div className="mt-3 space-y-3 text-sm">
                            <div>
                              <div className="text-xs uppercase text-muted-foreground mb-1">Input</div>
                              <pre className="whitespace-pre-wrap bg-muted/30 p-2 rounded-md">{t.input || "—"}</pre>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              <div>
                                <div className="text-xs uppercase text-muted-foreground mb-1">Expected Output</div>
                                <pre className="whitespace-pre-wrap bg-muted/30 p-2 rounded-md">
                                  {t.expected_output || "—"}
                                </pre>
                              </div>
                              <div>
                                <div className="text-xs uppercase text-muted-foreground mb-1">Actual Output</div>
                                <pre className="whitespace-pre-wrap bg-muted/30 p-2 rounded-md">
                                  {t.actual_output || "—"}
                                </pre>
                              </div>
                            </div>
                            <div>
                              <div className="text-xs uppercase text-muted-foreground mb-1">Context</div>
                              <pre className="whitespace-pre-wrap bg-muted/30 p-2 rounded-md">
                                {joinContext(t.context) || "—"}
                              </pre>
                            </div>

                            <div className="space-y-2">
                              <div className="text-xs uppercase text-muted-foreground">Per-Metric Reasoning</div>
                              {METRIC_ORDER.map((k) => {
                                const m = ms[k];
                                return (
                                  <div key={k} className="rounded-md border p-2">
                                    <div className="flex items-center justify-between">
                                      <div className="text-sm font-medium">{METRIC_LABEL[k]}</div>
                                      {m && (
                                        <div className="text-xs text-muted-foreground">
                                          score {pct(m.score)} / threshold {pct(m.threshold)} •{" "}
                                          <span className={m.success ? "text-green-600" : "text-red-600"}>
                                            {m.success ? "PASS" : "FAIL"}
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                    <div className="mt-2 text-sm whitespace-pre-wrap">
                                      {m?.reasoning?.trim() || "—"}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </details>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
}
