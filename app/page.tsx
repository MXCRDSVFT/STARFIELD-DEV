"use client";

import { useEffect, useRef, useState } from "react";

interface KimiResponse {
  ok: boolean;
  content?: string;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
  error?: string;
}

interface TemplateInfo {
  name: string;
  content: string;
  variables: string[];
}

export default function Home() {
  const [templates, setTemplates] = useState<string[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState("");
  const [templateInfo, setTemplateInfo] = useState<TemplateInfo | null>(null);
  const [variables, setVariables] = useState<Record<string, string>>({});
  const [customPrompt, setCustomPrompt] = useState("");
  const [maxTokens, setMaxTokens] = useState(5000);
  const [streaming, setStreaming] = useState(true);
  const [response, setResponse] = useState<KimiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [streamContent, setStreamContent] = useState("");
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    fetch("/api/templates", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (data.ok) setTemplates(data.templates);
      })
      .catch(() => setTemplates([]));
  }, []);

  useEffect(() => {
    if (!selectedTemplate) {
      setTemplateInfo(null);
      setVariables({});
      return;
    }
    fetch("/api/templates?name=" + encodeURIComponent(selectedTemplate), { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (data.ok) {
          setTemplateInfo(data);
          const next: Record<string, string> = {};
          data.variables.forEach((name: string) => { next[name] = ""; });
          setVariables(next);
        }
      })
      .catch(() => setTemplateInfo(null));
  }, [selectedTemplate]);

  function buildPrompt(): string {
    if (!selectedTemplate || !templateInfo) return customPrompt;
    let prompt = templateInfo.content;
    for (const [key, value] of Object.entries(variables)) {
      prompt = prompt.replace(new RegExp("\\{\\{" + key + "\\}\\}", "g"), value);
    }
    return prompt;
  }

  async function runStream(prompt: string) {
    setStreamContent("");
    abortControllerRef.current = new AbortController();
    try {
      const response = await fetch("/api/kimi/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, maxTokens, template: selectedTemplate || undefined }),
        signal: abortControllerRef.current.signal,
      });
      if (!response.ok) {
        const error = await response.json();
        setResponse({ ok: false, error: error.error || "Stream request failed" });
        return;
      }
      const reader = response.body?.getReader();
      if (!reader) {
        setResponse({ ok: false, error: "No response body" });
        return;
      }
      const decoder = new TextDecoder();
      let content = "";
      let usage: KimiResponse["usage"];
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed === "data: [DONE]" || !trimmed.startsWith("data: ")) continue;
          try {
            const event = JSON.parse(trimmed.slice(6));
            if (typeof event.content === "string" && event.content) {
              content += event.content;
              setStreamContent(content);
            }
            if (event.usage) usage = event.usage;
          } catch {
            // Ignore malformed stream frames.
          }
        }
      }
      setResponse({ ok: true, content, usage });
    } catch (error) {
      setResponse({
        ok: false,
        error: error instanceof Error && error.name === "AbortError"
          ? "Request cancelled"
          : error instanceof Error ? error.message : "Stream failed",
      });
    }
  }

  async function runNonStream(prompt: string) {
    try {
      const response = await fetch("/api/kimi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, maxTokens, template: selectedTemplate || undefined }),
      });
      const data = await response.json();
      setResponse(data);
    } catch (error) {
      setResponse({ ok: false, error: error instanceof Error ? error.message : "Request failed" });
    }
  }

  async function run() {
    const prompt = buildPrompt();
    if (!prompt.trim() || loading) return;
    setLoading(true);
    setResponse(null);
    if (streaming) await runStream(prompt);
    else await runNonStream(prompt);
    setLoading(false);
  }

  function stop() {
    abortControllerRef.current?.abort();
    setLoading(false);
  }

  const displayContent = loading && streaming ? streamContent : response?.content;

  return (
    <main className="min-h-screen bg-gray-950 text-gray-100 p-6">
      <div className="max-w-5xl mx-auto">
        <div className="flex items-center justify-between mb-6 flex-wrap gap-4">
          <div>
            <p className="text-xs tracking-widest text-violet-300 font-bold">STARFIELD-DEV · SANDBOX</p>
            <h1 className="text-3xl font-bold">Kimi Evaluation</h1>
            <p className="text-sm text-gray-400 mt-1">Independent model testing. Not the production Oracle runtime.</p>
          </div>
          <div className="flex gap-4">
            <a href="/compare" className="text-green-400 hover:text-green-300 text-sm">A/B Compare →</a>
            <a href="/chat" className="text-blue-400 hover:text-blue-300 text-sm">Multi-turn Chat →</a>
          </div>
        </div>

        <div className="flex gap-4 mb-4 flex-wrap items-end">
          <div className="flex-1 min-w-48">
            <label className="block text-sm text-gray-400 mb-1">Template</label>
            <select value={selectedTemplate} onChange={(event) => setSelectedTemplate(event.target.value)} className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-gray-100">
              <option value="">Custom (no template)</option>
              {templates.map((template) => <option key={template} value={template}>{template}</option>)}
            </select>
          </div>
          <div className="w-32">
            <label className="block text-sm text-gray-400 mb-1">Max Tokens</label>
            <input type="number" value={maxTokens} onChange={(event) => setMaxTokens(Number(event.target.value))} min={100} max={16000} step={500} className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-gray-100" />
          </div>
          <label className="flex items-center gap-2 pb-1 text-sm text-gray-400">
            <input type="checkbox" checked={streaming} onChange={(event) => setStreaming(event.target.checked)} className="w-4 h-4 rounded bg-gray-800 border-gray-700" />
            Stream
          </label>
        </div>

        {templateInfo && templateInfo.variables.length > 0 && (
          <div className="bg-gray-900 border border-gray-800 rounded-lg p-4 mb-4">
            <h2 className="text-sm font-medium text-gray-400 mb-3">Template Variables</h2>
            <div className="grid gap-4">
              {templateInfo.variables.map((name) => (
                <div key={name}>
                  <label className="block text-sm text-gray-300 mb-1">{name}</label>
                  {["CODE", "DIFF", "CONSTRAINTS"].includes(name) ? (
                    <textarea value={variables[name] || ""} onChange={(event) => setVariables({ ...variables, [name]: event.target.value })} rows={6} className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-gray-100 font-mono text-sm" />
                  ) : (
                    <input value={variables[name] || ""} onChange={(event) => setVariables({ ...variables, [name]: event.target.value })} className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-gray-100" />
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {!selectedTemplate && (
          <div className="mb-4">
            <label className="block text-sm text-gray-400 mb-1">Prompt</label>
            <textarea value={customPrompt} onChange={(event) => setCustomPrompt(event.target.value)} rows={8} className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-gray-100" placeholder="Enter your prompt…" />
          </div>
        )}

        <div className="flex gap-2">
          <button onClick={run} disabled={loading} className="bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 disabled:cursor-not-allowed px-6 py-2 rounded font-medium">
            {loading ? "Running…" : "Run"}
          </button>
          {loading && streaming && <button onClick={stop} className="bg-red-600 hover:bg-red-700 px-6 py-2 rounded font-medium">Stop</button>}
        </div>

        {(response || (loading && streaming && streamContent)) && (
          <section className="mt-6">
            {response?.usage && (
              <div className="flex gap-4 text-sm text-gray-400 mb-4 flex-wrap">
                <span>Prompt: {response.usage.prompt_tokens.toLocaleString()}</span>
                <span>Completion: {response.usage.completion_tokens.toLocaleString()}</span>
                <span className="text-gray-200 font-medium">Total: {response.usage.total_tokens.toLocaleString()}</span>
              </div>
            )}
            {loading && streaming && <p className="text-sm text-blue-400 mb-3">Streaming response…</p>}
            {response && !response.ok ? (
              <div className="bg-red-900/50 border border-red-700 rounded-lg p-4 text-red-200">{response.error}</div>
            ) : (
              <div className="bg-gray-900 border border-gray-800 rounded-lg p-4 max-h-[600px] overflow-auto whitespace-pre-wrap font-mono text-sm text-gray-200">
                {displayContent || (loading ? "" : "(empty response)")}
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
