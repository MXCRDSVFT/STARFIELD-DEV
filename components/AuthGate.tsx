"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";

export function AuthGate({ children }: { children: ReactNode }) {
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/auth", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (active) setAuthorized(response.ok && data.ok === true);
      })
      .catch(() => {
        if (active) setAuthorized(false);
      });
    return () => { active = false; };
  }, []);

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok || data.ok !== true) {
        setError(data.error || "Access denied");
      } else {
        setToken("");
        setAuthorized(true);
      }
    } catch {
      setError("Authentication request failed");
    } finally {
      setBusy(false);
    }
  }

  if (authorized === true) return <>{children}</>;
  if (authorized === null) {
    return <main className="min-h-screen bg-gray-950 text-gray-100 grid place-items-center"><p className="text-gray-400">Checking local access…</p></main>;
  }

  return (
    <main className="min-h-screen bg-gray-950 text-gray-100 grid place-items-center p-6">
      <form onSubmit={unlock} className="w-full max-w-md bg-gray-900 border border-gray-700 rounded-xl p-6 space-y-4">
        <div>
          <p className="text-xs tracking-widest text-violet-300 font-bold">STARFIELD-DEV</p>
          <h1 className="text-2xl font-bold mt-2">Local evaluation access</h1>
          <p className="text-sm text-gray-400 mt-2">Enter the server-configured access token. It is checked once and is not stored in browser storage.</p>
        </div>
        <input
          type="password"
          autoComplete="off"
          value={token}
          onChange={(event) => setToken(event.target.value)}
          className="w-full bg-gray-950 border border-gray-700 rounded px-3 py-2"
          placeholder="Access token"
          aria-label="STARFIELD-DEV access token"
        />
        {error && <p className="text-sm text-red-300" role="alert">{error}</p>}
        <button disabled={busy || !token} className="w-full bg-violet-700 hover:bg-violet-600 disabled:opacity-50 rounded px-4 py-2 font-semibold">
          {busy ? "Checking…" : "Unlock"}
        </button>
      </form>
    </main>
  );
}
