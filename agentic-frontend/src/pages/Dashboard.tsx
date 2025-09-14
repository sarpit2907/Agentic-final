import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Layout } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow
} from "@/components/ui/table";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from "recharts";
import {
  Trophy, Users, TrendingUp, CheckCircle, XCircle, Search, ExternalLink, Eye, BarChart3, Upload
} from "lucide-react";
import { useEvaluationStore } from "@/store/useEvaluationStore";
import { createApiClient } from "@/lib/api";

/** =================== Types that match your JSON =================== */
type MetricKey =
  | "instruction_following"
  | "coherence_accuracy"
  | "hallucination_detection"
  | "relevance_quality";

type MetricScore = {
  score: number; threshold: number; success: boolean; reasoning: string;
};

type TestResult = {
  test_case_id: number;
  input: string;
  actual_output: string;
  expected_output: string;
  context: string[] | string | null;
  metric_scores: Partial<Record<MetricKey, MetricScore>>;
};

type RawAgent = {
  agent_name: string;
  domain?: string;
  test_results: TestResult[];
  overall_score?: number;           // present in your file
  success_rate?: number;
  evaluation_time?: number;
  errors?: unknown[];
};

type RawEvaluation = {
  evaluation_summary: {
    timestamp?: string;
    total_agents: number;
    total_test_cases: number;
    total_metrics: number;
    groq_model?: string;
    batch_processing?: boolean;
    evaluation_time?: number;
    successful_evaluations: number;
    failed_evaluations: number;
    // NOTE: your JSON did not include average_score/top_performer; we'll compute
  };
  agent_results: RawAgent[];
};

/** Labels for columns */
const METRIC_LABEL: Record<MetricKey, string> = {
  instruction_following: "Instruction Following",
  coherence_accuracy: "Coherence & Accuracy",
  hallucination_detection: "Hallucination Detection",
  relevance_quality: "Relevance & Quality",
};

/** Order to show columns */
const METRIC_ORDER: MetricKey[] = [
  "instruction_following",
  "hallucination_detection",
  "relevance_quality",
  "coherence_accuracy",
];

/** =================== Helpers =================== */
const pct = (v?: number) => (typeof v === "number" ? `${Math.round(v * 100)}%` : "--");

function safeJoinContext(ctx: string[] | string | null | undefined): string {
  if (!ctx) return "";
  return Array.isArray(ctx) ? ctx.join(" ") : ctx;
}

/** Compute per-agent averages from per-test metric_scores */
function normalizeAgent(agent: RawAgent, index: number) {
  const id = `agent_${String(index).padStart(2, "0")}`;
  const tests = agent.test_results ?? [];

  // Averages per metric
  const sums: Record<MetricKey, number> = {
    instruction_following: 0,
    coherence_accuracy: 0,
    hallucination_detection: 0,
    relevance_quality: 0,
  };
  const counts: Record<MetricKey, number> = {
    instruction_following: 0,
    coherence_accuracy: 0,
    hallucination_detection: 0,
    relevance_quality: 0,
  };

  tests.forEach((t) => {
    const m = t.metric_scores || {};
    (Object.keys(METRIC_LABEL) as MetricKey[]).forEach((k) => {
      const s = m[k]?.score;
      if (typeof s === "number") {
        sums[k] += s;
        counts[k] += 1;
      }
    });
  });

  const avg: Record<MetricKey, number> = {
    instruction_following: counts.instruction_following ? sums.instruction_following / counts.instruction_following : 0,
    coherence_accuracy: counts.coherence_accuracy ? sums.coherence_accuracy / counts.coherence_accuracy : 0,
    hallucination_detection: counts.hallucination_detection ? sums.hallucination_detection / counts.hallucination_detection : 0,
    relevance_quality: counts.relevance_quality ? sums.relevance_quality / counts.relevance_quality : 0,
  };

  // Build reasoning lists per dimension (mark failures first)
  const reasoning: Record<string, string[]> = {};
  (Object.keys(METRIC_LABEL) as MetricKey[]).forEach((k) => {
    const lines: string[] = [];
    tests.forEach((t, i) => {
      const ms = t.metric_scores?.[k];
      if (!ms) return;
      const tag = ms.success ? "PASS" : "FAIL";
      const task = `Task ${i + 1}`;
      const why = ms.reasoning?.trim() || "";
      lines.push(`[${tag}] ${task}: ${why}`);
    });
    reasoning[METRIC_LABEL[k]] = lines;
  });

  // prefer provided overall_score; else average of available metric avgs
  const providedOverall = typeof agent.overall_score === "number" ? agent.overall_score : undefined;
  const computedOverall =
    (avg.instruction_following + avg.hallucination_detection + avg.relevance_quality + avg.coherence_accuracy) / 4;

  const overall = typeof providedOverall === "number" ? providedOverall : computedOverall;

  return {
    agent_id: id,
    agent_name: agent.agent_name,
    domain: agent.domain ?? "general",
    test_cases_processed: tests.length,
    overall_score: overall,
    passed: overall >= 0.5,
    scores: {
      [METRIC_LABEL.instruction_following]: avg.instruction_following,
      [METRIC_LABEL.hallucination_detection]: avg.hallucination_detection,
      [METRIC_LABEL.relevance_quality]: avg.relevance_quality,
      [METRIC_LABEL.coherence_accuracy]: avg.coherence_accuracy,
    } as Record<string, number>,
    reasoning,
  };
}

/** =================== Component =================== */
export default function Dashboard() {
  const navigate = useNavigate();
  const { evaluationResult, settings } = useEvaluationStore();

  // If nothing in store, show a friendly empty state
  if (!evaluationResult) {
    return (
      <Layout title="Dashboard">
        <div className="space-y-8">
          <Card className="shadow-card">
            <CardContent className="flex flex-col items-center justify-center py-16 text-center">
              <BarChart3 className="h-16 w-16 text-muted-foreground mb-4" />
              <h2 className="text-2xl font-bold mb-2">No Evaluation Data</h2>
              <p className="text-muted-foreground mb-6 max-w-md">
                Upload your JSON response and run an evaluation to see the leaderboard here.
              </p>
              <Button onClick={() => navigate("/")} className="shadow-elegant">
                <Upload className="mr-2 h-4 w-4" />
                Start Your First Evaluation
              </Button>
            </CardContent>
          </Card>
        </div>
      </Layout>
    );
  }

  // Expecting the JSON you shared
  const raw = evaluationResult as unknown as RawEvaluation;
  const apiClient = createApiClient(settings.baseUrl);

  // Normalize agents
  const normalizedAgents = useMemo(() => {
    return (raw.agent_results ?? []).map(normalizeAgent);
  }, [raw.agent_results]);

  // Compute summary fields that your JSON lacks (avg score, top performer)
  const avgScore =
    normalizedAgents.length > 0
      ? normalizedAgents.reduce((s, a) => s + (a.overall_score ?? 0), 0) / normalizedAgents.length
      : 0;

  const top = [...normalizedAgents].sort((a, b) => (b.overall_score ?? 0) - (a.overall_score ?? 0))[0];

  const evaluation_summary = {
    total_agents: raw.evaluation_summary.total_agents ?? normalizedAgents.length,
    average_score: avgScore,
    successful_evaluations: raw.evaluation_summary.successful_evaluations ?? normalizedAgents.filter(a => a.passed).length,
    failed_evaluations: raw.evaluation_summary.failed_evaluations ?? normalizedAgents.filter(a => !a.passed).length,
    top_performer: top?.agent_name,
  };

  // UI local state
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [scoreThreshold, setScoreThreshold] = useState<number[]>([0]);
  const [selectedDomain, setSelectedDomain] = useState<string>("all");

  // Domains from agent-level domain
  const domains = useMemo<string[]>(() => {
    const set = new Set<string>();
    normalizedAgents.forEach(a => set.add(a.domain ?? "general"));
    return ["all", ...Array.from(set)];
  }, [normalizedAgents]);

  // Filter/search/sort
  const filteredAgents = useMemo(() => {
    return normalizedAgents.filter(a => {
      const matchesSearch = a.agent_name.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesScore = (a.overall_score ?? 0) >= scoreThreshold[0] / 100;
      const matchesDomain = selectedDomain === "all" || a.domain === selectedDomain;
      return matchesSearch && matchesScore && matchesDomain;
    });
  }, [normalizedAgents, searchTerm, scoreThreshold, selectedDomain]);

  const sortedAgents = useMemo(
    () => [...filteredAgents].sort((a, b) => (b.overall_score ?? 0) - (a.overall_score ?? 0)),
    [filteredAgents]
  );

  const chartData = sortedAgents.slice(0, 10).map(a => ({
    name: a.agent_name,
    score: Math.round((a.overall_score ?? 0) * 100),
  }));

  return (
    <Layout title="Dashboard">
      <div className="space-y-8">
        {/* Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <Card className="shadow-card">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Agents</CardTitle>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{evaluation_summary.total_agents}</div>
            </CardContent>
          </Card>

          <Card className="shadow-card">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Average Score</CardTitle>
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{pct(evaluation_summary.average_score)}</div>
            </CardContent>
          </Card>

          <Card className="shadow-card">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Successful</CardTitle>
              <CheckCircle className="h-4 w-4 text-success" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-success">
                {evaluation_summary.successful_evaluations}
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-card">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Failed</CardTitle>
              <XCircle className="h-4 w-4 text-destructive" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-destructive">
                {evaluation_summary.failed_evaluations}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Top Performer */}
        {!!evaluation_summary.top_performer && sortedAgents.length > 0 && (
          <Card className="shadow-card">
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Trophy className="h-5 w-5 text-yellow-500" />
                <span>Top Performer</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-semibold">{evaluation_summary.top_performer}</h3>
                  <p className="text-sm text-muted-foreground">
                    Highest overall score with {pct(sortedAgents[0]?.overall_score)}
                  </p>
                </div>
                <Button
                  variant="outline"
                  onClick={() => navigate(`/agent/${sortedAgents[0]?.agent_id}`)}
                >
                  <Eye className="mr-2 h-4 w-4" />
                  View Details
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Chart */}
        <Card className="shadow-card">
          <CardHeader>
            <CardTitle>Performance Overview</CardTitle>
            <CardDescription>Overall scores comparison</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" angle={-45} textAnchor="end" height={100} />
                  <YAxis />
                  <Tooltip
                    formatter={(value) => [`${value}%`, "Score"]}
                    labelStyle={{ color: "hsl(var(--foreground))" }}
                    contentStyle={{
                      backgroundColor: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "0.5rem",
                    }}
                  />
                  <Bar dataKey="score" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Filters */}
        <Card className="shadow-card">
          <CardHeader>
            <CardTitle>Filters & Search</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col md:flex-row gap-4">
              <div className="flex-1">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search agents..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10"
                  />
                </div>
              </div>
              <div className="w-full md:w-48">
                <Select value={selectedDomain} onValueChange={setSelectedDomain}>
                  <SelectTrigger>
                    <SelectValue placeholder="Domain" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Domains</SelectItem>
                    {domains.slice(1).map((domain) => (
                      <SelectItem key={domain} value={domain}>
                        {domain}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Minimum Score: {scoreThreshold[0]}%</label>
              <Slider
                value={scoreThreshold}
                onValueChange={(vals: number[]) => setScoreThreshold(vals)}
                max={100}
                min={0}
                step={5}
                className="w-full"
              />
            </div>
          </CardContent>
        </Card>

        {/* Leaderboard Table */}
        <Card className="shadow-card">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Leaderboard</CardTitle>
              <CardDescription>
                Showing {sortedAgents.length} of {normalizedAgents.length} agents
              </CardDescription>
            </div>
            <Button
              variant="outline"
              onClick={() => window.open(apiClient.getLeaderboardUrl(), "_blank")}
            >
              <ExternalLink className="mr-2 h-4 w-4" />
              View HTML Report
            </Button>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Rank</TableHead>
                  <TableHead>Agent</TableHead>
                  <TableHead>Overall Score</TableHead>
                  <TableHead>Status</TableHead>
                  {METRIC_ORDER.map((key) => (
                    <TableHead key={key}>{METRIC_LABEL[key]}</TableHead>
                  ))}
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {sortedAgents.map((agent, index) => (
                  <TableRow key={agent.agent_id} className="cursor-pointer hover:bg-muted/50">
                    <TableCell className="font-medium">#{index + 1}</TableCell>
                    <TableCell>
                      <div className="font-medium">{agent.agent_name}</div>
                      <div className="text-sm text-muted-foreground">
                        {agent.test_cases_processed} test cases • {agent.domain}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="font-semibold">{pct(agent.overall_score)}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={agent.passed ? "default" : "destructive"}>
                        {agent.passed ? "PASS" : "FAIL"}
                      </Badge>
                    </TableCell>

                    {METRIC_ORDER.map((key) => (
                      <TableCell key={key}>
                        {pct(agent.scores[METRIC_LABEL[key]])}
                      </TableCell>
                    ))}

                    <TableCell>
                      <div className="flex space-x-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => navigate(`/agent/${agent.agent_id}`)}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => window.open(apiClient.getAgentUrl(agent.agent_id), "_blank")}
                        >
                          <ExternalLink className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
}
