export type AgentSpec = { name: string; type: string; domain?: string; model_name?: string };

export type TestCase = {
  test_case_id: number;
  prompt: string;
  reference?: string;
  context?: string;
};

export type StartEvalReq = { agents: AgentSpec[]; test_cases: TestCase[] };
export type StartEvalRes = { evaluation_id: string };

export type PollStatus =
  | { status: "pending" | "running"; progress?: number }
  | {
      status: "completed";
      responses: Array<{
        agent: string;
        domain?: string;
        prompt: string;
        response: string;
        reference?: string;
        context?: string;
        test_case_id: number;
        metric_scores?: {
          instruction_following?: { score: number; success?: boolean; threshold?: number; reasoning?: string };
          coherence_accuracy?: { score: number; success?: boolean; threshold?: number; reasoning?: string };
          hallucination_detection?: { score: number; success?: boolean; threshold?: number; reasoning?: string };
          relevance_quality?: { score: number; success?: boolean; threshold?: number; reasoning?: string };
        };
      }>;
    }
  | { status: "failed"; error?: string };

export class AgenticEvaluationClient {
  constructor(public baseUrl = "http://localhost:8000") {}

  async health() {
    const r = await fetch(`${this.baseUrl}/health`);
    if (!r.ok) throw new Error(`Health error: ${r.status}`);
    return r.json();
  }

  async listAgents() {
    const r = await fetch(`${this.baseUrl}/agents`);
    if (!r.ok) throw new Error(`Agents error: ${r.status}`);
    return r.json() as Promise<AgentSpec[]>;
  }

  async startEvaluation(req: StartEvalReq) {
    const r = await fetch(`${this.baseUrl}/evaluate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
    if (!r.ok) throw new Error(`Evaluate error: ${r.status}`);
    return (await r.json()) as StartEvalRes;
  }

  async pollResponses(evaluationId: string) {
    const r = await fetch(`${this.baseUrl}/results/${evaluationId}/responses`);
    if (!r.ok) throw new Error(`Results error: ${r.status}`);
    return (await r.json()) as PollStatus;
  }
}
