"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { FolderPicker } from "@/components/setup/FolderPicker";
import { api } from "@/lib/api/client";
import { cn } from "@/lib/utils/cn";

type Step = "auth" | "scope" | "indexing";

/**
 * Three-step setup wizard:
 *  1. auth    — kicks Google OAuth
 *  2. scope   — pick "Whole Drive" or a specific folder subtree
 *  3. indexing — show real-time count climbing as the first full sync runs
 */
export function SetupClient() {
  const router = useRouter();
  const search = useSearchParams();
  const qc = useQueryClient();

  const initialStep = ((): Step => {
    const s = search.get("step");
    if (s === "scope" || s === "indexing") return s;
    return "auth";
  })();
  const [step, setStep] = useState<Step>(initialStep);

  const [scopeMode, setScopeMode] = useState<"all" | "folder">("all");
  const [selectedFolder, setSelectedFolder] = useState<{ id: string; name: string } | null>(null);

  const auth = useQuery({
    queryKey: ["auth-status"],
    queryFn: ({ signal }) => api.authStatus(signal),
    refetchInterval: step === "auth" ? 1500 : false,
  });

  // Auto-advance once authenticated
  useEffect(() => {
    if (auth.data?.authenticated && step === "auth") setStep("scope");
  }, [auth.data?.authenticated, step]);

  const setupMutation = useMutation({
    mutationFn: api.setupScope,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["auth-status"] });
      setStep("indexing");
    },
  });

  const sync = useQuery({
    queryKey: ["sync-status"],
    queryFn: ({ signal }) => api.syncStatus(signal),
    enabled: step === "indexing",
    refetchInterval: 1000,
  });

  // When the first sync completes (lastFullSyncAt populated), navigate home.
  useEffect(() => {
    if (step === "indexing" && sync.data?.lastFullSyncAt) {
      const t = setTimeout(() => router.push("/"), 600);
      return () => clearTimeout(t);
    }
  }, [step, sync.data?.lastFullSyncAt, router]);

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col items-stretch justify-center gap-8 px-6 py-12">
      <header className="text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Set up GDrive Gallery</h1>
        <p className="mt-2 text-sm text-text-muted">
          Connect your Google Drive and pick what to index. Takes about a minute.
        </p>
      </header>

      <Steps current={step} />

      {step === "auth" && (
        <Card>
          <h2 className="text-base font-medium">Connect Google</h2>
          <p className="mt-2 text-sm text-text-muted">
            Read-only access to your Drive. We never write or delete anything; everything we cache stays
            on this machine.
          </p>
          <div className="mt-5 flex items-center gap-3">
            <a href="/api/auth/google/start">
              <Button>Sign in with Google</Button>
            </a>
            {auth.isFetching && <Spinner className="text-text-faint" />}
          </div>
        </Card>
      )}

      {step === "scope" && (
        <Card>
          <h2 className="text-base font-medium">What should we index?</h2>
          <p className="mt-2 text-sm text-text-muted">
            You can change this later by re-running setup.
          </p>

          <div className="mt-5 grid grid-cols-2 gap-2">
            <ScopeOption
              selected={scopeMode === "all"}
              onClick={() => setScopeMode("all")}
              title="Whole Drive"
              description="Every image and video across My Drive."
            />
            <ScopeOption
              selected={scopeMode === "folder"}
              onClick={() => setScopeMode("folder")}
              title="Specific folder"
              description="Just one folder and its subfolders."
            />
          </div>

          {scopeMode === "folder" && (
            <div className="mt-4">
              <FolderPicker onChange={setSelectedFolder} />
            </div>
          )}

          <div className="mt-6 flex items-center justify-end gap-3">
            {setupMutation.isPending && <Spinner className="text-text-faint" />}
            <Button
              onClick={() => {
                if (scopeMode === "all") {
                  setupMutation.mutate({ mode: "all" });
                } else if (selectedFolder) {
                  setupMutation.mutate({ mode: "folder", folderId: selectedFolder.id });
                }
              }}
              disabled={setupMutation.isPending || (scopeMode === "folder" && !selectedFolder)}
            >
              {scopeMode === "all" ? "Index whole Drive" : "Index this folder"}
            </Button>
          </div>

          {setupMutation.error && (
            <p className="mt-3 text-sm text-danger">
              {(setupMutation.error as Error).message}
            </p>
          )}
        </Card>
      )}

      {step === "indexing" && (
        <Card>
          <h2 className="text-base font-medium">Indexing your Drive…</h2>
          <p className="mt-2 text-sm text-text-muted">
            We're scanning every image and video. New uploads will appear in real time once setup completes.
          </p>
          <div className="mt-6 flex items-baseline gap-3">
            <span className="font-mono text-4xl tabular-nums">{sync.data?.totalFiles ?? 0}</span>
            <span className="text-sm text-text-muted">files indexed</span>
          </div>
          {sync.data?.lastError && (
            <p className="mt-3 text-sm text-danger">{sync.data.lastError}</p>
          )}
          <div className="mt-6 flex items-center gap-3 text-xs text-text-faint">
            {sync.data?.inFlight && <Spinner className="h-3 w-3" />}
            <span>
              {sync.data?.lastFullSyncAt ? "Done. Opening gallery…" : "This usually takes 10-60 seconds."}
            </span>
          </div>
        </Card>
      )}
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-[var(--radius-lg)] border border-border bg-surface p-6 shadow-[var(--shadow-elevated)]">
      {children}
    </div>
  );
}

function Steps({ current }: { current: Step }) {
  const items: { key: Step; label: string }[] = [
    { key: "auth", label: "Connect" },
    { key: "scope", label: "Scope" },
    { key: "indexing", label: "Index" },
  ];
  const currentIdx = items.findIndex((i) => i.key === current);
  return (
    <ol className="mx-auto flex items-center gap-2 text-xs text-text-muted">
      {items.map((it, i) => (
        <li key={it.key} className="flex items-center gap-2">
          <span
            className={cn(
              "flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-medium",
              i < currentIdx && "border-accent bg-accent text-white",
              i === currentIdx && "border-accent text-accent",
              i > currentIdx && "border-border text-text-faint",
            )}
          >
            {i + 1}
          </span>
          <span className={cn(i === currentIdx && "text-text")}>{it.label}</span>
          {i < items.length - 1 && <span className="px-1 text-text-faint">→</span>}
        </li>
      ))}
    </ol>
  );
}

function ScopeOption({
  selected,
  onClick,
  title,
  description,
}: {
  selected: boolean;
  onClick: () => void;
  title: string;
  description: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex flex-col items-start gap-1 rounded-[var(--radius-md)] border p-4 text-left transition-colors",
        selected ? "border-accent bg-surface-2" : "border-border hover:bg-surface-2",
      )}
    >
      <span className="text-sm font-medium text-text">{title}</span>
      <span className="text-xs text-text-muted">{description}</span>
    </button>
  );
}
