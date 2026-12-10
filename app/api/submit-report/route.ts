// Persists a confirmed citizen report and places it into the priority queue.
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { addToQueue } from "@/lib/priorityQueue";
import { routeIssueDynamic } from "@/lib/routingDb";
import type { IssueAnalysis } from "@/app/types";

/**
 * Submit a confirmed report to Firestore and add to priority queue
 */
export async function POST(req: Request) {
  try {
    const { analysis, location, userId, userEmail } = (await req.json()) as {
      analysis: IssueAnalysis;
      location?: { lat: number; lng: number };
      userId?: string;
      userEmail?: string;
    };

    if (!analysis) {
      return NextResponse.json(
        { error: "Missing analysis data" },
        { status: 400 }
      );
    }

    // Get routing information with priority
    const routingData = await routeIssueDynamic(
      analysis.issueType,
      analysis.severity,
      location
    );

    if (!analysis.complaintId) {
      return NextResponse.json(
        { error: "Missing complaintId on analysis" },
        { status: 400 }
      );
    }

    const submittedAt = new Date().toISOString();
    const initialStatus = (analysis.status as string) || "Submitted";

    // Create/update the issue document using complaintId as document id.
    // This keeps it consistent with the priority queue lookup (which fetches issues by complaintId).
    const issueData = {
      analysis: {
        ...analysis,
        routing: routingData,
        status: initialStatus,
      },
      location,
      userId: userId || null,
      userEmail: userEmail || null,
      submittedAt,
      status: initialStatus,
    };

    await adminDb
      .collection("issues")
      .doc(analysis.complaintId)
      .set(issueData, { merge: true });

    // Add to priority queue with priority and escalation info
    await addToQueue(
      { ...analysis, routing: routingData },
      routingData.priority,
      routingData.escalated,
      location
    );

    return NextResponse.json({
      success: true,
      complaintId: analysis.complaintId,
      message: "Report submitted successfully",
      routing: routingData,
    });
  } catch (error) {
    console.error("Error submitting report:", error);
    return NextResponse.json(
      {
        error: "Failed to submit report",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
