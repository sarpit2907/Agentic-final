import { useState, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { useNavigate } from 'react-router-dom';
import { Layout } from '@/components/Layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Upload as UploadIcon, FileText, AlertCircle, Zap, Sparkles, XCircle, Edit3 } from 'lucide-react';
import { useEvaluationStore } from '@/store/useEvaluationStore';
import { parseJsonFile, normalizeResponse } from '@/lib/dataUtils';
import { createApiClient } from '@/lib/api';
import { Category } from '@/types';
import { useToast } from '@/hooks/use-toast';
import { demoEvaluation } from '@/demo/demoEvaluation';
import heroImage from '@/assets/dashboard-hero.jpg';

// NEW: API client (backend) + transformer (responses -> dashboard schema)
import { AgenticEvaluationClient } from '@/lib/AgenticApi';
import { responsesToEvaluationResult } from '@/lib/transformer';

// --- keep your adapter so types expecting "Assumption Control" still work
function adaptToLegacySchema(data: any) {
  return {
    ...data,
    agent_results: (data.agent_results ?? []).map((a: any) => {
      const s = a.scores ?? {};
      return {
        ...a,
        scores: {
          'Instruction Following': s['Instruction Following'] ?? 0,
          'Hallucination Detection': s['Hallucination Detection'] ?? 0,
          'Coherence & Accuracy': s['Coherence & Accuracy'] ?? 0,
          // map R&Q -> Assumption Control (fallback to 0)
          'Assumption Control': s['Assumption Control'] ?? s['Relevance & Quality'] ?? 0,
          // (Optionally keep R&Q too if your UI reads it somewhere)
          ...(s['Relevance & Quality'] !== undefined
            ? { 'Relevance & Quality': s['Relevance & Quality'] }
            : {}),
        },
      };
    }),
  };
}

export default function Upload() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const {
    settings,
    selectedCategory,
    selectedAgents,
    agents,
    setSelectedCategory,
    setSelectedAgents,
    setLoading,
    setEvaluationResult,
    setError,
  } = useEvaluationStore();

  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [parsedData, setParsedData] = useState<any[] | null>(null);
  const [manualPrompt, setManualPrompt] = useState('');
  const [inputMode, setInputMode] = useState<'file' | 'manual'>('file');

  // NEW: running state & progress (from backend polling)
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<number>(0);

  const onDrop = useCallback(
    async (acceptedFiles: File[]) => {
      const file = acceptedFiles[0];
      if (!file) return;

      setUploadedFile(file);

      try {
        const content = await file.text();
        const parsed = parseJsonFile(content);
        setParsedData(parsed);
        toast({
          title: 'File uploaded successfully',
          description: `Parsed ${parsed.length} responses from ${file.name}`,
        });
      } catch (error) {
        toast({
          title: 'Error parsing file',
          description: 'Please check your file format and try again.',
          variant: 'destructive',
        });
        setUploadedFile(null);
        setParsedData(null);
      }
    },
    [toast]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/json': ['.json', '.jsonl'],
      'text/plain': ['.jsonl'],
    },
    multiple: false,
  });

  // helper: build agent specs to send to backend
  function buildSelectedAgentSpecs() {
    // Your store likely has agents like {id, name, category, type?}
    // The backend expects: {name, type, domain?}
    return selectedAgents.map((id) => {
      const a = agents.find((x) => x.id === id);
      return {
        name: a?.name || id,
        type: (a as any)?.type || 'mock_average',
        domain: selectedCategory || 'general',
      };
    });
  }

  // helper: shape uploaded or manual data into backend test_cases
  async function buildTestCases(): Promise<
    { test_case_id: number; prompt: string; reference?: string; context?: string }[]
  > {
    if (inputMode === 'file') {
      // Your parseJsonFile + normalizeResponse returns your internal response shape.
      // Convert to backend shape here.
      const normalized = (parsedData ?? []).map(normalizeResponse);
      // normalized items might have: { agent, prompt/input, expected_output/reference, context, ... }
      return normalized.map((x: any, i: number) => ({
        test_case_id: x.test_case_id ?? i + 1,
        prompt: x.prompt ?? x.input ?? x.query ?? '',
        reference: x.reference ?? x.expected_output ?? x.output ?? '',
        context: Array.isArray(x.context) ? x.context.join(' ') : x.context ?? '',
      }));
    }

    // manual mode: one test_case for the prompt
    return [
      {
        test_case_id: 1,
        prompt: manualPrompt.trim(),
        reference: '', // optional
        context: '',
      },
    ];
  }

  const handleSubmit = async () => {
    // basic UI validation
    if (!selectedCategory || selectedAgents.length === 0) {
      toast({
        title: 'Missing information',
        description: 'Please select a category and choose agents.',
        variant: 'destructive',
      });
      return;
    }
    if (inputMode === 'file' && (!parsedData || parsedData.length === 0)) {
      toast({
        title: 'Missing file',
        description: 'Please upload a file with test cases.',
        variant: 'destructive',
      });
      return;
    }
    if (inputMode === 'manual' && !manualPrompt.trim()) {
      toast({
        title: 'Missing prompt',
        description: 'Please enter a prompt.',
        variant: 'destructive',
      });
      return;
    }

    setLoading(true);
    setIsRunning(true);
    setError(null);
    setProgress(0);

    try {
      // Build payload for backend
      const agentSpecs = buildSelectedAgentSpecs();
      const test_cases = await buildTestCases();

      // Use your baseUrl from settings, default to localhost:8000
      const baseUrl = settings.baseUrl || 'http://localhost:8000';
      const api = new AgenticEvaluationClient(baseUrl);

      // 1) start evaluation
      const start = await api.startEvaluation({ agents: agentSpecs, test_cases });

      // 2) poll for results until completed
      let done = false;
      let lastProgress = 0;
      while (!done) {
        const res = await api.pollResponses(start.evaluation_id);

        if (res.status === 'completed') {
          done = true;

          // 3) convert backend responses to your dashboard schema
          const evalResult = responsesToEvaluationResult((res as any).responses || []);

          // 4) (optional) adapt key names for your existing types (Assumption Control)
          const adapted = adaptToLegacySchema(evalResult);

          // 5) store & route
          setEvaluationResult(adapted);
          navigate('/dashboard');

          toast({
            title: 'Evaluation completed',
            description: `Processed ${adapted.evaluation_summary.total_agents} agents`,
          });
        } else if (res.status === 'failed') {
          throw new Error((res as any).error || 'Evaluation failed');
        } else {
          // pending/running
          const p = typeof (res as any).progress === 'number' ? (res as any).progress : lastProgress;
          lastProgress = p;
          setProgress(p);
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
    } catch (error: any) {
      const msg = error?.message || 'Unknown error occurred';
      setError(msg);
      toast({
        title: 'Evaluation failed',
        description: msg,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
      setIsRunning(false);
    }
  };

  const availableAgents = agents.filter((agent) => agent.category === selectedCategory);

  return (
    <Layout title="Upload Data">
      <div className="mx-auto max-w-4xl space-y-8">
        {/* Hero Section */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-hero shadow-glow">
          <div className="absolute inset-0 bg-black/20" />
          <img src={heroImage} alt="AI Evaluation Dashboard" className="absolute inset-0 w-full h-full object-cover" />
          <div className="relative z-10 px-8 py-12 text-center text-white">
            <div className="flex items-center justify-center space-x-2 mb-4">
              <Sparkles className="h-8 w-8" />
              <h1 className="text-3xl font-bold">Agentic Evaluator Dashboard</h1>
            </div>
            <p className="text-lg opacity-90 max-w-2xl mx-auto">
              Comprehensive AI agent evaluation with multi-dimensional analysis, performance insights, and detailed
              reporting.
            </p>
          </div>
        </div>

        {/* Upload Section */}
        <Card className="shadow-card">
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <UploadIcon className="h-5 w-5" />
              <span>Input Data</span>
            </CardTitle>
            <CardDescription>Upload a file or manually enter a prompt for agent evaluation</CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs value={inputMode} onValueChange={(value) => setInputMode(value as 'file' | 'manual')}>
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="file" className="flex items-center space-x-2">
                  <FileText className="h-4 w-4" />
                  <span>Upload File</span>
                </TabsTrigger>
                <TabsTrigger value="manual" className="flex items-center space-x-2">
                  <Edit3 className="h-4 w-4" />
                  <span>Manual Input</span>
                </TabsTrigger>
              </TabsList>

              <TabsContent value="file" className="mt-4">
                <div
                  {...getRootProps()}
                  className={`border-2 border-dashed rounded-lg p-12 text-center cursor-pointer transition-smooth ${
                    isDragActive ? 'border-primary bg-primary/5 shadow-glow' : 'border-border hover:border-primary/50 hover:bg-muted/50'
                  }`}
                >
                  <input {...getInputProps()} />
                  <FileText className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
                  {isDragActive ? (
                    <p className="text-lg font-medium text-primary">Drop your file here...</p>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-lg font-medium">Drag & drop your file here</p>
                      <p className="text-sm text-muted-foreground">Supports .json and .jsonl files</p>
                      <Button variant="outline" className="mt-4">
                        Choose File
                      </Button>
                    </div>
                  )}
                </div>

                {uploadedFile && (
                  <div className="mt-4 p-4 bg-muted/50 rounded-lg">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <FileText className="h-4 w-4 text-success" />
                        <span className="font-medium">{uploadedFile.name}</span>
                        <Badge variant="secondary">{parsedData?.length || 0} responses</Badge>
                      </div>
                    </div>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="manual" className="mt-4">
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-sm font-medium">Enter your prompt</label>
                    <Textarea
                      value={manualPrompt}
                      onChange={(e) => setManualPrompt(e.target.value)}
                      placeholder="Enter the prompt you want to evaluate your agents with..."
                      className="min-h-32 resize-y"
                    />
                  </div>
                  {manualPrompt.trim() && (
                    <div className="p-3 bg-muted/50 rounded-lg">
                      <div className="flex items-center space-x-2">
                        <Edit3 className="h-4 w-4 text-success" />
                        <span className="text-sm font-medium">
                          Ready to evaluate {selectedAgents.length} agents with your custom prompt
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>

        {/* Category & Agent Selection */}
        <Card className="shadow-card">
          <CardHeader>
            <CardTitle>Configure Evaluation</CardTitle>
            <CardDescription>Select the category and agents you want to evaluate</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <label className="text-sm font-medium">Category</label>
              <Select value={selectedCategory || ''} onValueChange={(value) => setSelectedCategory(value as Category)}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a category" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="QnA">Question & Answer</SelectItem>
                  <SelectItem value="Reasoning">Reasoning</SelectItem>
                  <SelectItem value="Summarizing">Summarizing</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {selectedCategory && (
              <div className="space-y-2">
                <label className="text-sm font-medium">Agents</label>
                <div className="border rounded-lg p-4 space-y-3">
                  {availableAgents.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No agents available for this category</p>
                  ) : (
                    <>
                      <div className="flex items-center space-x-2 mb-3">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedAgents(availableAgents.map((a) => a.id))}
                        >
                          Select All
                        </Button>
                        <Button type="button" variant="outline" size="sm" onClick={() => setSelectedAgents([])}>
                          Clear All
                        </Button>
                        <span className="text-sm text-muted-foreground">{selectedAgents.length} selected</span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {availableAgents.map((agent) => (
                          <div key={agent.id} className="flex items-center space-x-2">
                            <input
                              type="checkbox"
                              id={agent.id}
                              checked={selectedAgents.includes(agent.id)}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedAgents([...selectedAgents, agent.id]);
                                } else {
                                  setSelectedAgents(selectedAgents.filter((id) => id !== agent.id));
                                }
                              }}
                              className="h-4 w-4 rounded border-border text-primary focus:ring-primary focus:ring-2"
                            />
                            <label htmlFor={agent.id} className="text-sm font-medium cursor-pointer flex-1">
                              {agent.name}
                            </label>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                {selectedAgents.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {selectedAgents.map((agentId) => {
                      const agent = agents.find((a) => a.id === agentId);
                      return agent ? (
                        <Badge key={agentId} variant="secondary" className="flex items-center space-x-1">
                          <span>{agent.name}</span>
                          <button
                            type="button"
                            onClick={() => setSelectedAgents(selectedAgents.filter((id) => id !== agentId))}
                            className="ml-1 hover:bg-destructive/20 rounded-full p-0.5"
                          >
                            <XCircle className="h-3 w-3" />
                          </button>
                        </Badge>
                      ) : null;
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2">
              <label className="text-sm font-medium">Evaluation Mode</label>
              <div className="flex items-center space-x-2 p-3 bg-muted/50 rounded-lg">
                <Zap className="h-4 w-4 text-primary" />
                <span className="font-medium">{settings.mode === 'offline' ? 'Offline Mode' : 'LLM Mode'}</span>
                <Badge variant="outline">{settings.mode === 'offline' ? 'Fast & Local' : 'AI-Powered'}</Badge>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Submit Section */}
        <Card className="shadow-card">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center space-x-2 text-sm text-muted-foreground">
                <AlertCircle className="h-4 w-4" />
                <span>
                  {isRunning
                    ? `Running evaluation… ${progress ? `${progress}%` : ''}`
                    : `Ready to evaluate ${selectedAgents.length} agents with ${
                        inputMode === 'file' ? `${parsedData?.length || 0} test cases` : 'custom prompt'
                      }`}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  onClick={handleSubmit}
                  disabled={
                    isRunning ||
                    (inputMode === 'file' && (!parsedData || !selectedCategory || selectedAgents.length === 0)) ||
                    (inputMode === 'manual' && (!manualPrompt.trim() || !selectedCategory || selectedAgents.length === 0))
                  }
                  className="shadow-elegant"
                >
                  <Zap className="mr-2 h-4 w-4" />
                  {isRunning ? 'Evaluating…' : 'Start Evaluation'}
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setEvaluationResult(adaptToLegacySchema(demoEvaluation));
                    navigate('/dashboard');
                  }}
                >
                  Try Demo (No Backend)
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
}
