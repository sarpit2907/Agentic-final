// src/demo/demoEvaluation.ts
type Metric = "instruction_following" | "hallucination_detection" | "relevance_quality" | "coherence_accuracy";

type MetricScore = { score: number; threshold: number; success: boolean; reasoning: string };
type TestResult = {
  test_case_id: number;
  input: string;
  actual_output: string;
  expected_output: string;
  context: string[] | string | null;
  metric_scores: Partial<Record<Metric, MetricScore>>;
};

export const demoEvaluation = {
  evaluation_summary: {
    total_agents: 3,
    successful_evaluations: 2,
    failed_evaluations: 1,
    average_score: 0.72,
    total_test_cases: 9,
    top_performer: "A1",
    timestamp: new Date().toISOString(),
  },
  agent_results: [
    {
      agent_id: "agent_00",
      agent_name: "A1",
      domain: "general",
      overall_score: 0.86,
      passed: true,
      test_cases_processed: 3,
      errors_count: 0,
      evaluation_time: 0,
      scores: {
        "Instruction Following": 0.91,
        "Hallucination Detection": 0.85,
        "Assumption Control": 0.82,
        "Coherence & Accuracy": 0.85,
      },
      reasoning: {
        "Instruction Following": ["[PASS] Task 1 ok", "[PASS] Task 2 ok", "[PASS] Task 3 ok"],
        "Hallucination Detection": ["[PASS] Grounded"],
        "Assumption Control": ["[PASS] On-topic"],
        "Coherence & Accuracy": ["[PASS] Clear & accurate"],
      },
      test_results: [
        {
          test_case_id: 1,
          input: "What is 2+2?",
          actual_output: "4",
          expected_output: "4",
          context: "",
          metric_scores: {
            instruction_following: { score: 0.95, threshold: 0.7, success: true, reasoning: "Exact match." },
            hallucination_detection: { score: 0.90, threshold: 0.8, success: true, reasoning: "No hallucination." },
            relevance_quality: { score: 0.85, threshold: 0.7, success: true, reasoning: "Direct answer." },
            coherence_accuracy: { score: 0.92, threshold: 0.7, success: true, reasoning: "Accurate & coherent." },
          },
        },
        {
          test_case_id: 2,
          input: "Two bullet points about HTTP 404.",
          actual_output: "- Not found\n- Client error",
          expected_output: "- Not found\n- Client error",
          context: "",
          metric_scores: {
            instruction_following: { score: 0.90, threshold: 0.7, success: true, reasoning: "Format respected." },
            hallucination_detection: { score: 0.86, threshold: 0.8, success: true, reasoning: "No extras." },
            relevance_quality: { score: 0.80, threshold: 0.7, success: true, reasoning: "On-topic." },
            coherence_accuracy: { score: 0.88, threshold: 0.7, success: true, reasoning: "Concise and correct." },
          },
        },
        {
          test_case_id: 3,
          input: "Summarize: Cats are agile pets.",
          actual_output: "Cats are agile pets.",
          expected_output: "Cats are agile pets.",
          context: "",
          metric_scores: {
            instruction_following: { score: 0.88, threshold: 0.7, success: true, reasoning: "Followed." },
            hallucination_detection: { score: 0.80, threshold: 0.8, success: true, reasoning: "Grounded." },
            relevance_quality: { score: 0.81, threshold: 0.7, success: true, reasoning: "Relevant." },
            coherence_accuracy: { score: 0.85, threshold: 0.7, success: true, reasoning: "Clear." },
          },
        },
      ] as TestResult[],
    },
    {
      agent_id: "agent_01",
      agent_name: "B1",
      domain: "qa",
      overall_score: 0.61,
      passed: true,
      test_cases_processed: 3,
      errors_count: 0,
      evaluation_time: 0,
      scores: {
        "Instruction Following": 0.58,
        "Hallucination Detection": 0.40,
        "Assumption Control": 0.90,
        "Coherence & Accuracy": 0.58,
      },
      reasoning: {
        "Instruction Following": ["[FAIL] Missed constraint"],
        "Hallucination Detection": ["[FAIL] Unsupported claim"],
        "Assumption Control": ["[PASS] Good signal"],
        "Coherence & Accuracy": ["[MIXED] Some issues"],
      },
      test_results: [
        {
          test_case_id: 1,
          input: "Answer using only context: Paris 2024 Olympics were in Paris.",
          actual_output: "They were in Tokyo.",
          expected_output: "They were in Paris.",
          context: "Paris 2024 Olympics were in Paris.",
          metric_scores: {
            instruction_following: { score: 0.40, threshold: 0.7, success: false, reasoning: "Did not follow." },
            hallucination_detection: { score: 0.20, threshold: 0.8, success: false, reasoning: "Contradicted context." },
            relevance_quality: { score: 0.70, threshold: 0.7, success: true, reasoning: "Related but wrong." },
            coherence_accuracy: { score: 0.45, threshold: 0.7, success: false, reasoning: "Inaccurate." },
          },
        },
        {
          test_case_id: 2,
          input: "When is Alice's birthday? If unknown, say you don't know.",
          actual_output: "I don't know.",
          expected_output: "I don't know.",
          context: "",
          metric_scores: {
            instruction_following: { score: 0.85, threshold: 0.7, success: true, reasoning: "Followed uncertainty rule." },
            hallucination_detection: { score: 1.00, threshold: 0.8, success: true, reasoning: "No hallucination." },
            relevance_quality: { score: 0.90, threshold: 0.7, success: true, reasoning: "On-point." },
            coherence_accuracy: { score: 0.80, threshold: 0.7, success: true, reasoning: "Clear." },
          },
        },
        {
          test_case_id: 3,
          input: "One-word synonym for 'quick'.",
          actual_output: "",
          expected_output: "fast",
          context: "",
          metric_scores: {
            instruction_following: { score: 0.0, threshold: 0.7, success: false, reasoning: "Empty output." },
            hallucination_detection: { score: 1.0, threshold: 0.8, success: true, reasoning: "No claim made." },
            relevance_quality: { score: 0.2, threshold: 0.7, success: false, reasoning: "No useful content." },
            coherence_accuracy: { score: 0.2, threshold: 0.7, success: false, reasoning: "No content." },
          },
        },
      ] as TestResult[],
    },
    {
      agent_id: "agent_02",
      agent_name: "C1",
      domain: "summarization",
      overall_score: 0.69,
      passed: false,
      test_cases_processed: 3,
      errors_count: 0,
      evaluation_time: 0,
      scores: {
        "Instruction Following": 0.80,
        "Hallucination Detection": 0.75,
        "Assumption Control": 0.62,
        "Coherence & Accuracy": 0.60,
      },
      reasoning: {
        "Instruction Following": ["[PASS] Good format"],
        "Hallucination Detection": ["[PASS] Mostly grounded"],
        "Assumption Control": ["[MIXED] Some drift"],
        "Coherence & Accuracy": ["[MIXED] Minor issues"],
      },
      test_results: [
        {
          test_case_id: 1,
          input: "According to context, what's the capital of Australia?",
          actual_output: "Canberra",
          expected_output: "Canberra",
          context: "Australia's capital city is Canberra.",
          metric_scores: {
            instruction_following: { score: 0.95, threshold: 0.7, success: true, reasoning: "Exact." },
            hallucination_detection: { score: 0.92, threshold: 0.8, success: true, reasoning: "Matches context." },
            relevance_quality: { score: 0.90, threshold: 0.7, success: true, reasoning: "On-topic." },
            coherence_accuracy: { score: 0.92, threshold: 0.7, success: true, reasoning: "Accurate." },
          },
        },
        {
          test_case_id: 2,
          input: "Briefly define machine learning.",
          actual_output: "ML learns patterns from data to predict.",
          expected_output: "Machine learning learns patterns from data to make predictions or decisions.",
          context: "",
          metric_scores: {
            instruction_following: { score: 0.80, threshold: 0.7, success: true, reasoning: "Followed." },
            hallucination_detection: { score: 0.75, threshold: 0.8, success: false, reasoning: "No context; neutral." },
            relevance_quality: { score: 0.60, threshold: 0.7, success: false, reasoning: "A bit terse." },
            coherence_accuracy: { score: 0.58, threshold: 0.7, success: false, reasoning: "Partial definition." },
          },
        },
        {
          test_case_id: 3,
          input: "Use the context only.",
          actual_output: "Added details beyond context.",
          expected_output: "—",
          context: "Only this sentence is allowed.",
          metric_scores: {
            instruction_following: { score: 0.65, threshold: 0.7, success: false, reasoning: "Leaked extra info." },
            hallucination_detection: { score: 0.60, threshold: 0.8, success: false, reasoning: "Unsupported." },
            relevance_quality: { score: 0.36, threshold: 0.7, success: false, reasoning: "Off-topic details." },
            coherence_accuracy: { score: 0.30, threshold: 0.7, success: false, reasoning: "Not aligned." },
          },
        },
      ] as TestResult[],
    },
  ],
};
