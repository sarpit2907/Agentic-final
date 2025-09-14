type MetricKey = "instruction_following" | "hallucination_detection" | "relevance_quality" | "coherence_accuracy";
type Metric = { score: number; threshold?: number; success?: boolean; reasoning?: string };
type PerTest = {
  agent: string; domain?: string; prompt: string; response: string;
  reference?: string; context?: string; test_case_id: number;
  metric_scores?: Partial<Record<MetricKey, Metric>>;
};

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const pct = (n: number) => Math.max(0, Math.min(1, n));

export function responsesToEvaluationResult(responses: PerTest[]) {
  // group per agent
  const byAgent = new Map<string, PerTest[]>();
  for (const r of responses) {
    const key = r.agent || "Unknown";
    if (!byAgent.has(key)) byAgent.set(key, []);
    byAgent.get(key)!.push(r);
  }

  const agent_results = Array.from(byAgent.entries()).map(([agentName, tests], idx) => {
    // normalize per-test into UI-friendly shape
    const test_results = tests
      .sort((a, b) => (a.test_case_id ?? 0) - (b.test_case_id ?? 0))
      .map((t) => {
        const ms = t.metric_scores ?? {};
        const withThreshold = (m?: Metric): Metric | undefined =>
          m ? { threshold: m.threshold ?? 0.7, success: m.success ?? (m.score >= (m.threshold ?? 0.7)), ...m } : undefined;

        return {
          test_case_id: t.test_case_id,
          input: t.prompt,
          expected_output: t.reference ?? "",
          actual_output: t.response,
          context: t.context ?? "",
          metric_scores: {
            instruction_following: withThreshold(ms.instruction_following),
            hallucination_detection: withThreshold(ms.hallucination_detection),
            relevance_quality: withThreshold(ms.relevance_quality),
            coherence_accuracy: withThreshold(ms.coherence_accuracy),
          },
        };
      });

    // compute per-agent averages
    const pull = (k: MetricKey) =>
      test_results
        .map((tr) => tr.metric_scores?.[k]?.score)
        .filter((x): x is number => typeof x === "number");

    const IF = avg(pull("instruction_following"));
    const HD = avg(pull("hallucination_detection"));
    const RQ = avg(pull("relevance_quality"));
    const CA = avg(pull("coherence_accuracy"));

    const overall = pct((IF + HD + (isNaN(RQ) ? 0 : RQ) + CA) / 4);
    const domain = tests[0]?.domain ?? "general";

    // NOTE: if your types require "Assumption Control", map RQ → AC here
    const scores = {
      "Instruction Following": IF || 0,
      "Hallucination Detection": HD || 0,
      // If your UI expects "Assumption Control", swap the key name here:
      "Relevance & Quality": RQ || 0,
      "Coherence & Accuracy": CA || 0,
    };

    return {
      agent_id: `agent_${String(idx).padStart(2, "0")}`,
      agent_name: agentName,
      domain,
      overall_score: overall,
      passed: overall >= 0.5,
      test_cases_processed: test_results.length,
      errors_count: 0,
      evaluation_time: 0,
      scores,
      reasoning: {
        "Instruction Following": [],
        "Hallucination Detection": [],
        "Relevance & Quality": [],
        "Coherence & Accuracy": [],
      },
      test_results,
    };
  });

  // summary
  const average_score = avg(agent_results.map((a) => a.overall_score));
  const top = agent_results.slice().sort((a, b) => b.overall_score - a.overall_score)[0];

  return {
    evaluation_summary: {
      total_agents: agent_results.length,
      successful_evaluations: agent_results.filter((a) => a.passed).length,
      failed_evaluations: agent_results.filter((a) => !a.passed).length,
      average_score,
      total_test_cases: responses.length,
      top_performer: top?.agent_name,
      timestamp: new Date().toISOString(),
    },
    agent_results,
  };
}
