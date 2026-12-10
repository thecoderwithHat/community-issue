// Applies queue status transitions and keeps complaint history in Firestore synchronized.
import { NextResponse } from "next/server";
import { updateQueueStatus, escalateIssue } from "@/lib/priorityQueue";
import { adminDb } from "@/lib/firebaseAdmin";

type SupportedStatus = "Submitted" | "Assigned" | "Resolved" | "Closed";

type MinimalHistoryEntry = {
  status: string;
  timestamp: string | null;
  note: string;
};

type MinimalIssueDoc = {
  analysis?: {
    history?: MinimalHistoryEntry[];
  };
};

async function persistIssueStatus(complaintId: string, status: SupportedStatus) {
  const issueRef = adminDb.collection("issues").doc(complaintId);
  const snapshot = await issueRef.get();

  // If the issue doc doesn't exist, still allow queue updates.
  if (!snapshot.exists) {
    return;
  }

  const data = snapshot.data() as MinimalIssueDoc | undefined;
  const history = Array.isArray(data?.analysis?.history) ? data?.analysis?.history : [];

  const noteByStatus: Record<SupportedStatus, string> = {
    Submitted: "Complaint submitted.",
    Assigned: "Assigned to a response team.",
    Resolved: "Marked as resolved; awaiting closure confirmation.",
    Closed: "Closed after verification.",
  };

  const nextHistory: MinimalHistoryEntry[] = [
    ...(history ?? []),
    {
      status,
      timestamp: new Date().toISOString(),
      note: noteByStatus[status],
    },
  ];

  await issueRef.set(
    {
      status,
      analysis: {
        status,
        history: nextHistory,
      },
    },
    { merge: true }
  );
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { complaintId, action, status } = body as {
      complaintId: string;
      action?: "resolve" | "start" | "escalate" | "assign" | "close";
      status?: SupportedStatus;
    };

    if (!complaintId) {
      return NextResponse.json(
        { error: "Complaint ID is required" },
        { status: 400 }
      );
    }

    // Preferred: explicit status update from UI dropdown
    if (status) {
      if (status === "Assigned") {
        await updateQueueStatus(complaintId, "InProgress");
      } else if (status === "Resolved" || status === "Closed") {
        // Remove from queue view (queue GET filters to Queued/Escalated)
        await updateQueueStatus(complaintId, "Resolved");
      }

      await persistIssueStatus(complaintId, status);

      return NextResponse.json({ success: true });
    }

    // Backward compatible: action-based updates
    switch (action) {
      case "resolve":
        await updateQueueStatus(complaintId, "Resolved");
        await persistIssueStatus(complaintId, "Resolved");
        break;
      case "start":
      case "assign":
        await updateQueueStatus(complaintId, "InProgress");
        await persistIssueStatus(complaintId, "Assigned");
        break;
      case "close":
        await updateQueueStatus(complaintId, "Resolved");
        await persistIssueStatus(complaintId, "Closed");
        break;
      case "escalate":
        await escalateIssue(complaintId);
        break;
      default:
        return NextResponse.json(
          { error: "Invalid action or status" },
          { status: 400 }
        );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error updating queue:", error);
    return NextResponse.json(
      { error: "Failed to update queue" },
      { status: 500 }
    );
  }
}
