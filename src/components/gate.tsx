"use client";

import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Setup = {
  ready: boolean;
  passwordRequired: boolean;
  authed: boolean;
};

const SetupContext = createContext<Setup | null>(null);

export function useSetup() {
  const value = useContext(SetupContext);
  if (!value) {
    throw new Error("The app setup isn't ready.");
  }
  return value;
}

export function Gate({ children }: { children: ReactNode }) {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [failed, setFailed] = useState(false);

  async function load() {
    try {
      const response = await fetch("/api/setup", { cache: "no-store" });
      if (!response.ok) throw new Error("setup");
      setSetup((await response.json()) as Setup);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  if (failed) {
    return (
      <p className="mx-auto max-w-lg px-4 py-10 text-lg" role="alert">
        The app did not answer. Check that it is running, then refresh this page.
      </p>
    );
  }

  if (setup?.passwordRequired && !setup.authed) {
    return <LockScreen onUnlock={load} />;
  }

  return (
    <SetupContext.Provider
      value={setup ?? { ready: false, passwordRequired: false, authed: true }}
    >
      {children}
    </SetupContext.Provider>
  );
}

function LockScreen({ onUnlock }: { onUnlock: () => Promise<void> }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error || "That password isn't right.");
        return;
      }
      await onUnlock();
    } catch {
      setError("The app didn't answer. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mx-auto flex max-w-lg flex-col gap-4 px-4 py-8">
      <h1 className="font-display text-4xl leading-tight">This cartoon maker is locked</h1>
      <p className="text-lg leading-relaxed">
        Type the password the person who set it up gave you.
      </p>
      <label className="grid gap-2 text-lg font-extrabold" htmlFor="password">
        Password
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </label>
      {error ? (
        <p className="rounded-2xl border-2 border-danger bg-card p-4 text-lg" role="alert">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={busy || password.length === 0}>
        {busy ? "Checking…" : "Open the app"}
      </Button>
    </form>
  );
}
