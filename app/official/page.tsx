"use client";

// Official operations dashboard for triage, clustering, status updates, and summaries.
import { useEffect, useMemo, useState, useCallback } from "react";
import {
  AlertTriangle,
  Loader2,
  MapPin,
  Clock3,
  UsersRound,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import type { AuthoritySummary, IssueCluster, IssueReport, IssueSeverity } from "@/app/types";
import ProtectedRoute from "@/components/ProtectedRoute";
import Navbar from "@/components/Navbar";

type QueuedIssue = {
  complaintId: string;
  title: string;
  summary: string;
  issueType: string;
  severity: IssueSeverity;
  urgency: string;
  status: string;
  routing: {
    jurisdiction: string;
  };
  enqueuedAt: string;
};

const severityRank: Record<IssueSeverity, number> = {
  High: 3,
  Medium: 2,
  Low: 1,
};

const severityStyles: Record<IssueSeverity, string> = {
  High: "bg-red-500/10 text-red-400 border-red-500/20 shadow-[0_0_10px_rgba(239,68,68,0.1)]",
  Medium: "bg-amber-500/10 text-amber-400 border-amber-500/20 shadow-[0_0_10px_rgba(245,158,11,0.1)]",
  Low: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20 shadow-[0_0_10px_rgba(16,185,129,0.1)]",
};

function OfficialContent() {
  const [issues, setIssues] = useState<IssueReport[]>([]);
  const [loadingIssues, setLoadingIssues] = useState(true);
  const [selectedIssue, setSelectedIssue] = useState<IssueReport | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const fetchIssues = useCallback(async () => {
    try {
      setLoadingIssues(true);
      const res = await fetch("/api/queue");
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to fetch issues");
      }
      
      // Transform QueuedIssue to IssueReport format
      const transformed: IssueReport[] = data.issues.map((issue: QueuedIssue) => ({
        id: issue.complaintId,
        title: issue.title,
        description: issue.summary,
        issueType: issue.issueType,
        severity: issue.severity,
        urgency: issue.urgency,
        status: issue.status,
        location: issue.routing.jurisdiction,
        coordinates: { lat: 12.9716, lng: 77.5946 }, // Default Bangalore coords
        reportedAt: issue.enqueuedAt,
        ward: "Ward",
        duplicates: 0,
      }));
      
      setIssues(transformed);
    } catch (err) {
      console.error("Error fetching issues:", err);
      setIssues([]);
    } finally {
      setLoadingIssues(false);
    }
  }, []);

  useEffect(() => {
    fetchIssues();
  }, [fetchIssues]);

  const updateIssueStatus = useCallback(
    async (complaintId: string, nextStatus: "Assigned" | "Resolved" | "Closed") => {
      try {
        setUpdatingStatus(true);
        setStatusError(null);

        const res = await fetch("/api/queue/update", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ complaintId, status: nextStatus }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || "Failed to update status");
        }

        setIssues((prev) =>
          prev.map((issue) =>
            issue.id === complaintId ? { ...issue, status: nextStatus } : issue
          )
        );
        setSelectedIssue((prev) => (prev ? { ...prev, status: nextStatus } : prev));
        
        // Refetch issues to ensure consistency
        await fetchIssues();
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : "Failed to update status");
      } finally {
        setUpdatingStatus(false);
      }
    },
    [fetchIssues]
  );

  const clusterIssues = useCallback((issues: IssueReport[]): IssueCluster[] => {
    const map = new Map<string, IssueCluster>();

    issues.forEach((issue) => {
      const key = `${issue.issueType}-${issue.location}`;
      const existing = map.get(key);

      if (existing) {
        existing.count += 1 + issue.duplicates;
        existing.issues.push(issue);
        if (severityRank[issue.severity] > severityRank[existing.severity]) {
          existing.severity = issue.severity;
        }
      } else {
        map.set(key, {
          key,
          issueType: issue.issueType,
          location: issue.location,
          count: 1 + issue.duplicates,
          severity: issue.severity,
          issues: [issue],
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, []);

  const [summary, setSummary] = useState<AuthoritySummary | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const priorityQueue = useMemo(
    () =>
      [...issues]
        .sort((a, b) => severityRank[b.severity] - severityRank[a.severity]),
    [issues]
  );

  const clusters = useMemo(
    () => clusterIssues(issues),
    [issues, clusterIssues]
  );

  const totals = useMemo(
    () => {
      const high = issues.filter((issue) => issue.severity === "High").length;
      const pending = issues.filter((issue) => issue.status !== "Resolved").length;
      return {
        total: issues.length,
        high,
        pending,
      };
    },
    [issues]
  );

  const fetchSummary = useCallback(async () => {
    try {
      setLoadingSummary(true);
      setError(null);
      const res = await fetch("/api/official/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ issues }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Unable to summarize issues");
      }
      setSummary(data as AuthoritySummary);
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Unexpected error while summarizing");
      }
    } finally {
      setLoadingSummary(false);
    }
  }, [issues]);

  useEffect(() => {
    if (issues.length > 0) {
      fetchSummary();
    }
  }, [issues, fetchSummary]);

  return (
    <ProtectedRoute requiredRole="official">
      <Navbar />
      <main className="min-h-screen bg-slate-950 px-4 py-8 md:py-12 text-slate-100 relative overflow-hidden selection:bg-emerald-500/30">
        
        {/* Background Decorative - Matched from Landing Page */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-full -z-10 opacity-20 pointer-events-none">
          <div className="absolute top-20 left-20 w-72 h-72 bg-emerald-500 rounded-full mix-blend-multiply filter blur-[128px] animate-blob"></div>
          <div className="absolute top-20 right-20 w-72 h-72 bg-cyan-500 rounded-full mix-blend-multiply filter blur-[128px] animate-blob animation-delay-2000"></div>
          <div className="absolute -bottom-8 left-1/2 w-72 h-72 bg-blue-500 rounded-full mix-blend-multiply filter blur-[128px] animate-blob animation-delay-4000"></div>
        </div>

        <div className="mx-auto flex max-w-6xl flex-col gap-10 relative z-10">
          
          <header className="rounded-3xl bg-slate-900/50 backdrop-blur-xl border border-slate-800 px-6 py-6 md:px-8 md:py-10 shadow-2xl">
            <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="inline-flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-4 py-1 text-xs uppercase tracking-[0.3em] text-emerald-400 font-semibold shadow-[0_0_10px_rgba(16,185,129,0.1)]">
                  <Sparkles className="h-4 w-4" />
                  Authority Console
                </p>
                <h1 className="mt-6 text-2xl md:text-3xl lg:text-4xl font-bold tracking-tight text-white">Daily Operations Briefing</h1>
                <p className="mt-3 text-slate-400 max-w-2xl">
                  Consolidated updates from community reporters with AI-prioritized insights for rapid municipal action.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-center">
                <StatPill label="Active Issues" value={totals.total.toString()} />
                <StatPill label="High Severity" value={totals.high.toString()} />
                <StatPill label="Pending" value={totals.pending.toString()} />
              </div>
            </div>
          </header>

          <section className="grid gap-6 lg:grid-cols-2">
            
            {/* AI Summary Card */}
            <div className="rounded-3xl border border-slate-800 bg-slate-900/50 backdrop-blur-sm p-6 md:p-8 shadow-xl w-full">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-emerald-400">Gemini Daily Summary</p>
                  <h2 className="text-xl sm:text-2xl font-bold text-white break-words">AI Situation Report</h2>
                </div>
                <button
                  onClick={fetchSummary}
                  disabled={loadingSummary}
                  className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 px-4 py-2 text-sm font-semibold text-white transition-all shadow-lg shadow-black/20 disabled:cursor-not-allowed disabled:opacity-50 shrink-0"
                >
                  <RefreshCw className={`h-4 w-4 ${loadingSummary ? "animate-spin" : ""}`} />
                  Refresh
                </button>
              </div>

              <div className="mt-6 min-h-[12rem] rounded-2xl bg-black/20 border border-white/5 p-4 sm:p-6">
                {loadingSummary && (
                  <div className="flex h-full items-center justify-center gap-3 text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <span>Generating briefing...</span>
                  </div>
                )}

                {!loadingSummary && summary && (
                  <div className="space-y-6">
                    <div>
                      <h3 className="text-lg sm:text-xl font-semibold text-white mb-2 break-words">{summary.headline}</h3>
                      <p className="text-slate-300 leading-relaxed text-sm/relaxed break-words">{summary.summaryText}</p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                      <div className="min-w-0">
                        <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2 sm:mb-3">Priority Focus</p>
                        <ul className="space-y-2 text-sm text-slate-300">
                          {summary.priorityFocus.map((item) => (
                            <li key={item} className="flex items-start gap-2">
                              <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0 shadow-[0_0_5px_rgba(52,211,153,0.5)]" />
                              <span className="leading-tight break-words flex-1 min-w-0">{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2 sm:mb-3">Recommended Actions</p>
                        <ul className="space-y-2 text-sm text-slate-300">
                          {summary.recommendedActions.map((action) => (
                            <li key={action} className="flex items-start gap-2">
                               <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-cyan-400 shrink-0 shadow-[0_0_5px_rgba(34,211,238,0.5)]" />
                               <span className="leading-tight break-words flex-1 min-w-0">{action}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                )}

                {!loadingSummary && error && (
                  <p className="text-sm text-red-400 flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4" />
                    {error}
                  </p>
                )}
              </div>
            </div>

            {/* Priority Queue Card */}
            <div className="rounded-3xl border border-slate-800 bg-slate-900/50 backdrop-blur-sm p-6 md:p-8 shadow-xl flex flex-col max-h-[600px]">
              <p className="text-sm font-semibold text-cyan-400">Priority Queue</p>
              <h2 className="text-xl sm:text-2xl font-bold text-white">Severity-based Routing</h2>

              <div className="mt-6 space-y-4 flex-1 overflow-y-auto pr-2 custom-scrollbar">
                {loadingIssues ? (
                  <div className="flex h-32 items-center justify-center gap-3 text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <span>Loading priority queue...</span>
                  </div>
                ) : priorityQueue.length === 0 ? (
                  <div className="text-center py-8 text-slate-500 bg-black/20 rounded-2xl border border-white/5">
                    <p>No issues in queue</p>
                  </div>
                ) : (
                  priorityQueue.map((issue, index) => (
                  <button
                    key={`${issue.id}-${index}`}
                    onClick={() => setSelectedIssue(issue)}
                    className="w-full rounded-2xl border border-slate-700/50 bg-slate-800/50 p-4 text-left transition-all hover:bg-slate-800 hover:border-slate-600 hover:-translate-y-0.5 hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/50 group"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <h3 className="text-lg font-semibold text-slate-100 group-hover:text-white truncate">{issue.title}</h3>
                      <span className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold ${severityStyles[issue.severity]}`}>
                        {issue.severity}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-slate-400 line-clamp-2">{issue.description}</p>
                    <div className="mt-4 flex flex-wrap items-center gap-4 text-sm text-slate-500">
                      <span className="inline-flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 text-slate-400" />
                        {issue.issueType}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-slate-400" />
                        {issue.location}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Clock3 className="h-3.5 w-3.5 text-slate-400" />
                        {new Date(issue.reportedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </div>
                  </button>
                ))
                )}
              </div>
            </div>
          </section>

          {/* Modal */}
          {selectedIssue && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-200"
              onClick={() => setSelectedIssue(null)}
            >
              <div
                className="w-full max-w-2xl rounded-3xl bg-slate-900 border border-slate-800 p-6 md:p-8 shadow-2xl relative overflow-hidden"
                onClick={(e) => e.stopPropagation()}
                role="dialog"
                aria-modal="true"
              >
                  {/* Modal decorative blob */}
                  <div className="absolute -top-20 -right-20 w-60 h-60 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none"></div>

                <div className="flex items-start justify-between gap-4 relative z-10">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Complaint ID</p>
                    <h3 className="text-xl sm:text-2xl font-bold text-white font-mono mt-1">{selectedIssue.id}</h3>
                    <p className="mt-4 text-lg font-semibold text-emerald-400">{selectedIssue.title}</p>
                    <p className="mt-2 text-sm text-slate-300 leading-relaxed">{selectedIssue.description}</p>
                  </div>
                  <div className="flex flex-col items-end gap-3">
                    <button
                      onClick={() => setSelectedIssue(null)}
                      className="rounded-full bg-slate-800 p-2 text-slate-400 hover:text-white hover:bg-slate-700 transition"
                      aria-label="Close details"
                    >
                      <X className="w-5 h-5"/>
                    </button>
                    <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${severityStyles[selectedIssue.severity]}`}>
                      {selectedIssue.severity}
                    </span>
                  </div>
                </div>

                <div className="mt-8 grid gap-4 sm:grid-cols-2 relative z-10">
                  <div className="rounded-2xl bg-slate-950/50 border border-slate-800 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">Type</p>
                    <p className="text-sm font-medium text-slate-200">{selectedIssue.issueType}</p>
                  </div>
                  <div className="rounded-2xl bg-slate-950/50 border border-slate-800 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">Urgency</p>
                    <p className="text-sm font-medium text-slate-200">{selectedIssue.urgency}</p>
                  </div>
                  <div className="rounded-2xl bg-slate-950/50 border border-slate-800 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">Status</p>
                    <div className="space-y-2">
                      <select
                        value={selectedIssue.status}
                        onChange={(e) => {
                          const next = e.target.value as "Assigned" | "Resolved" | "Closed";
                          updateIssueStatus(selectedIssue.id, next);
                        }}
                        disabled={updatingStatus}
                        className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 disabled:opacity-60"
                      >
                        {/* Keep current value safe even if it comes back as Submitted/In Progress */}
                        {!["Assigned", "Resolved", "Closed"].includes(selectedIssue.status) && (
                          <option value={selectedIssue.status}>{selectedIssue.status}</option>
                        )}
                        <option value="Assigned">Assigned</option>
                        <option value="Resolved">Resolved</option>
                        <option value="Closed">Closed</option>
                      </select>
                      {statusError && (
                        <p className="text-xs text-red-400">{statusError}</p>
                      )}
                      {updatingStatus && (
                        <p className="text-xs text-slate-400">Updating status…</p>
                      )}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-slate-950/50 border border-slate-800 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">Location</p>
                    <p className="text-sm font-medium text-slate-200">{selectedIssue.location}</p>
                  </div>
                </div>

                <div className="mt-4 grid gap-4 sm:grid-cols-2 relative z-10">
                  <div className="rounded-2xl border border-slate-800 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">Reported At</p>
                    <p className="text-sm font-medium text-slate-200">
                      {new Date(selectedIssue.reportedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-800 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">Ward</p>
                    <p className="text-sm font-medium text-slate-200">{selectedIssue.ward}</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Clusters Section */}
          <section className="rounded-3xl border border-slate-800 bg-slate-900/50 backdrop-blur-sm p-6 md:p-8 shadow-xl">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-sm font-semibold text-indigo-400">Clustered Complaints</p>
                <h2 className="text-xl sm:text-2xl font-bold text-white">Duplicate Detection & Geo Clustering</h2>
                <p className="text-sm text-slate-400 mt-1">Automated grouping of issues sharing the same location and type helps teams tackle systemic failures.</p>
              </div>
              <div className="rounded-2xl bg-slate-800 border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-300">
                <span className="text-white">{clusters.length}</span> clusters tracked
              </div>
            </div>

            <div className="mt-8 grid gap-6 md:grid-cols-2">
              {clusters.map((cluster) => (
                <div key={cluster.key} className="rounded-2xl border border-slate-700/50 bg-slate-800/20 p-6 shadow-lg hover:border-slate-600 transition-colors">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-3">
                         <div className="p-2 rounded-lg bg-slate-800 border border-slate-700">
                             <AlertTriangle className="w-5 h-5 text-indigo-400"/>
                         </div>
                        <div>
                            <p className="text-xs uppercase tracking-wide text-slate-500 font-medium">{cluster.issueType}</p>
                            <h3 className="text-lg font-bold text-slate-100">{cluster.location}</h3>
                        </div>
                    </div>
                    <div className="text-3xl font-bold text-slate-200 tabular-nums tracking-tight">{cluster.count}</div>
                  </div>
                  <div className="h-px w-full bg-slate-800 my-4"></div>
                  
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                    <span className={`inline-flex items-center rounded-full border px-3 py-1 font-semibold ${severityStyles[cluster.severity]}`}>
                      {cluster.severity} priority
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-slate-400">
                      <UsersRound className="h-4 w-4" />
                      {cluster.issues.length} unique reporters
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>
    </ProtectedRoute>
  );
}

export default function OfficialPage() {
  return <OfficialContent />;
}

function StatPill({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-slate-700 bg-slate-800/50 px-4 py-3 shadow-lg">
      <p className="text-xs uppercase tracking-wide text-slate-400 font-medium">{label}</p>
      <p className="text-2xl md:text-3xl font-bold text-white mt-1">{value}</p>
    </div>
  );
}
