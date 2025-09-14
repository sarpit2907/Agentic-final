export function adaptToLegacySchema<T>(data: T): T {
  const copy: any = (globalThis as any).structuredClone
    ? structuredClone(data)
    : JSON.parse(JSON.stringify(data));

  copy.agent_results = (copy.agent_results ?? []).map((a: any) => {
    const s = a.scores ?? {};
    return {
      ...a,
      scores: {
        "Instruction Following": s["Instruction Following"] ?? 0,
        "Hallucination Detection": s["Hallucination Detection"] ?? 0,
        "Coherence & Accuracy":   s["Coherence & Accuracy"] ?? 0,
        "Assumption Control":     s["Assumption Control"] ?? s["Relevance & Quality"] ?? 0,
      },
    };
  });
  return copy;
}
