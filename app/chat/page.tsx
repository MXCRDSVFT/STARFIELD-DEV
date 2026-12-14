"use client";

import { useState, useRef, useEffect } from "react";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

export default function ChatPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [maxTokens, setMaxTokens] = useState(5000);
  const [streaming, setStreaming] = useState(true);
  const [loading, setLoading] = useState(false);
  const [streamContent, setStreamContent] = useState("");
  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamContent]);

  async function sendMessage() {
    const userMessage = input.trim();
    if (!userMessage || loading) return;
    const nextMessages: ChatMessage[] = [...messages, { role: "user", content: userMessage }];
    setMessages(nextMessages);
    setInput("");
    setLoading(true);
    setStreamContent("");
    const apiMessages = nextMessages.map((message) => ({ role: message.role, content: message.content }));
    if (streaming) await sendStreaming(apiMessages, nextMessages);
    else await sendNonStreaming(apiMessages, nextMessages);
    setLoading(false);
  }

  async function sendStreaming(
    apiMessages: { role: string; content: string }[],
    currentMessages: ChatMessage[],
  ) {
    abortControllerRef.current = new AbortController();
    try {
      const response = await fetch("/api/kimi/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: apiMessages, maxTokens }),
        signal: abortControllerRef.current.signal,
      });
      if (!response.ok) {
        const error = await response.json();
        setMessages([...currentMessages, { role: "assistant", content: "Error: " + (error.error || "Request failed") }]);
        return;
      }
      const reader = response.body?.getReader();
      if (!reader) {
        setMessages([...currentMessages, { role: "assistant", content: "Error: no response body" }]);
        return;
      }
      const decoder = new TextDecoder();
      let content = "";
      let usage: ChatMessage["usage"];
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
            const data = JSON.parse(trimmed.slice(6));
            if (typeof data.content === "string" && data.content) {
              content += data.content;
              setStreamContent(content);
            }
            if (data.usage) usage = data.usage;
          } catch {
            // Ignore malformed stream frames.
          }
        }
      }
      setMessages([...currentMessages, { role: "assistant", content, usage }]);
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        setMessages([...currentMessages, { role: "assistant", content: "(cancelled)" }]);
      } else {
        setMessages([...currentMessages, { role: "assistant", content: "Error: " + (error instanceof Error ? error.message : "Unknown error") }]);
      }
    }
  }

  async function sendNonStreaming(
    apiMessages: { role: string; content: string }[],
    currentMessages: ChatMessage[],
  ) {
    try {
      const response = await fetch("/api/kimi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: apiMessages, maxTokens }),
      });
      const data = await response.json();
      setMessages([...currentMessages, {
        role: "assistant",
        content: data.ok ? data.content : "Error: " + data.error,
        usage: data.usage,
      }]);
    } catch (error) {
      setMessages([...currentMessages, {
        role: "assistant",
        content: "Error: " + (error instanceof Error ? error.message : "Unknown error"),
      }]);
    }
  }

  function stop() {
    abortControllerRef.current?.abort();
    setLoading(false);
  }

  function clearChat() {
    setMessages([]);
    setStreamContent("");
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  }

  const totalTokens = messages.reduce((sum, message) => sum + (message.usage?.total_tokens || 0), 0);

  return (
    <main className="min-h-screen bg-gray-950 text-gray-100 flex flex-col">
      <header className="border-b border-gray-800 p-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-4 flex-wrap">
            <a href="/" className="text-gray-400 hover:text-gray-200">← Templates</a>
            <a href="/compare" className="text-green-400 hover:text-green-300 text-sm">A/B Compare</a>
            <h1 className="text-xl font-bold">Kimi Chat · Sandbox</h1>
          </div>
          <div className="flex items-center gap-4 flex-wrap">
            <div className="text-sm text-gray-400">{messages.length} messages • {totalTokens.toLocaleString()} tokens</div>
            <div className="flex items-center gap-2">
              <label className="text-sm text-gray-400">Max:</label>
              <input type="number" value={maxTokens} onChange={(event) => setMaxTokens(Number(event.target.value))} min={100} max={16000} step={500} className="w-20 bg-gray-800 border border-gray-700 rounded px-2 py-1 text-sm" />
            </div>
            <label className="flex items-center gap-2 text-sm text-gray-400">
              <input type="checkbox" checked={streaming} onChange={(event) => setStreaming(event.target.checked)} className="w-4 h-4" />
              Stream
            </label>
            <button onClick={clearChat} className="text-sm text-gray-400 hover:text-red-400">Clear</button>
          </div>
        </div>
      </header>

      <div className="flex-1 overflow-auto p-4">
        <div className="max-w-4xl mx-auto space-y-4">
          {messages.length === 0 && !loading && <div className="text-center text-gray-500 py-20">Start a conversation with the Kimi sandbox.</div>}
          {messages.map((message, index) => (
            <div key={index} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[80%] rounded-lg p-4 ${message.role === "user" ? "bg-blue-600 text-white" : "bg-gray-800 text-gray-100"}`}>
                <div className="whitespace-pre-wrap">{message.content}</div>
                {message.usage && message.role === "assistant" && (
                  <div className="mt-2 text-xs text-gray-500">{message.usage.total_tokens.toLocaleString()} tokens</div>
                )}
              </div>
            </div>
          ))}
          {loading && streaming && streamContent && (
            <div className="flex justify-start">
              <div className="max-w-[80%] rounded-lg p-4 bg-gray-800 text-gray-100">
                <div className="whitespace-pre-wrap">{streamContent}<span className="inline-block w-2 h-4 bg-gray-400 animate-pulse ml-1" /></div>
              </div>
            </div>
          )}
          {loading && !streamContent && (
            <div className="flex justify-start">
              <div className="bg-gray-800 rounded-lg p-4">
                <div className="flex items-center gap-2 text-gray-400"><div className="w-2 h-2 bg-blue-400 rounded-full animate-pulse" />Generating response…</div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      <footer className="border-t border-gray-800 p-4">
        <div className="max-w-4xl mx-auto flex gap-2">
          <textarea value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={handleKeyDown} placeholder="Type a message… (Enter to send, Shift+Enter for newline)" rows={2} className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-4 py-3 text-gray-100 resize-none focus:outline-none focus:border-blue-500" />
          {loading ? (
            <button onClick={stop} className="bg-red-600 hover:bg-red-700 px-6 rounded-lg font-medium">Stop</button>
          ) : (
            <button onClick={sendMessage} disabled={!input.trim()} className="bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 disabled:cursor-not-allowed px-6 rounded-lg font-medium">Send</button>
          )}
        </div>
      </footer>
    </main>
  );
}
