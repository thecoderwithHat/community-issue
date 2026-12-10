// Loads Firestore routing rules and converts issue metadata into prioritized routes.
import { adminDb } from "./firebaseAdmin";
import type { IssueRouting } from "@/app/types";

export interface RouteConfig {
  id: string;
  keywords: string[];
  department: string;
  contact: string;
  responseSLA: string;
  notes: string;
  severityMultiplier?: number; // Priority weight for High/Medium/Low
}

export interface SeverityConfig {
  level: "Low" | "Medium" | "High";
  priority: number; // Lower number = higher priority
  autoEscalate: boolean;
  slaMultiplier: number;
}

export const SEVERITY_DEFAULTS: Record<string, SeverityConfig> = {
  Low: { level: "Low", priority: 3, autoEscalate: false, slaMultiplier: 1 },
  Medium: { level: "Medium", priority: 2, autoEscalate: false, slaMultiplier: 1.5 },
  High: { level: "High", priority: 1, autoEscalate: true, slaMultiplier: 2 },
};

const DEFAULT_ROUTE: RouteConfig = {
  id: "default",
  keywords: [],
  department: "MUJ Campus Control Room",
  contact: "controlroom@muj.edu.in",
  responseSLA: "Within 12 hours",
  notes: "Triage within Manipal University Jaipur before escalation to external authorities.",
  severityMultiplier: 1,
};

/**
 * Fetch all route configurations from Firestore
 */
export async function fetchRouteConfigs(): Promise<RouteConfig[]> {
  try {
    const snapshot = await adminDb.collection("routeConfigs").get();
    const configs: RouteConfig[] = [];
    
    snapshot.forEach((doc) => {
      configs.push({
        id: doc.id,
        ...doc.data(),
      } as RouteConfig);
    });
    
    return configs.length > 0 ? configs : getDefaultRouteConfigs();
  } catch (error) {
    console.error("Error fetching route configs:", error);
    return getDefaultRouteConfigs();
  }
}

/**
 * Fetch severity configuration from Firestore
 */
export async function fetchSeverityConfig(
  severity: string
): Promise<SeverityConfig> {
  try {
    const normalized = (severity || "").toLowerCase();
    const docId = normalized.charAt(0).toUpperCase() + normalized.slice(1);
    
    const doc = await adminDb.collection("severityConfigs").doc(docId).get();
    if (doc.exists) {
      return doc.data() as SeverityConfig;
    }
  } catch (error) {
    console.error("Error fetching severity config:", error);
  }
  
  return SEVERITY_DEFAULTS[severity] || SEVERITY_DEFAULTS.Medium;
}

/**
 * Get default route configurations (fallback)
 */
function getDefaultRouteConfigs(): RouteConfig[] {
  return [
    {
      id: "road-pothole",
      keywords: ["road", "pothole", "traffic", "asphalt", "pavement", "gate"],
      department: "MUJ Infrastructure & Roads",
      contact: "roads@muj.edu.in",
      responseSLA: "Within 12 hours",
      notes: "Coordinate campus civil team and security for diversions inside MUJ.",
      severityMultiplier: 1.5,
    },
    {
      id: "garbage-waste",
      keywords: ["garbage", "waste", "sanitation", "litter", "dump", "hostel"],
      department: "MUJ Housekeeping & Sanitation",
      contact: "sanitation@muj.edu.in",
      responseSLA: "Within 10 hours",
      notes: "Deploy housekeeping staff and notify hostel warden if applicable.",
      severityMultiplier: 1.2,
    },
    {
      id: "streetlight-electric",
      keywords: ["streetlight", "electric", "lamp", "light", "bulb", "power"],
      department: "MUJ Electrical Maintenance",
      contact: "electrical@muj.edu.in",
      responseSLA: "Within 8 hours",
      notes: "Route to campus electrical maintenance; include block name or pole ID if known.",
      severityMultiplier: 1.3,
    },
    {
      id: "water-sewage",
      keywords: ["water", "leak", "sewage", "drain", "pipeline", "washroom", "restroom"],
      department: "MUJ Plumbing & Utilities",
      contact: "utilities@muj.edu.in",
      responseSLA: "Within 12 hours",
      notes: "Alert plumbing crew and facility manager; check for hostel and academic block impacts.",
      severityMultiplier: 2,
    },
  ];
}

/**
 * Calculate SLA deadline based on severity and base SLA
 */
export function calculateSLADeadline(
  baseSLA: string,
  severityConfig: SeverityConfig
): string {
  // Parse SLA string like "Within 24 hours"
  const match = baseSLA.match(/(\d+)\s+(hours?|days?)/i);
  if (!match) return baseSLA;
  
  const amount = parseInt(match[1]);
  const unit = match[2].toLowerCase();
  const multiplier = severityConfig.slaMultiplier;
  
  const adjustedAmount = Math.ceil(amount / multiplier);
  
  return `Within ${adjustedAmount} ${unit === "hour" || unit === "hours" ? "hours" : "days"}`;
}

/**
 * Route issue with database-backed configuration and severity prioritization
 */
export async function routeIssueDynamic(
  issueType: string,
  severity: string,
  coordinates?: { lat: number; lng: number } | null
): Promise<IssueRouting & { priority: number; escalated: boolean }> {
  const configs = await fetchRouteConfigs();
  const severityConfig = await fetchSeverityConfig(severity);
  
  const normalized = (issueType || "").toLowerCase();
  const template =
    configs.find((route) =>
      route.keywords.some((keyword) => normalized.includes(keyword))
    ) || DEFAULT_ROUTE;

  const jurisdiction = deriveJurisdiction(coordinates);
  const responseSLA = calculateSLADeadline(template.responseSLA, severityConfig);

  return {
    department: template.department,
    contact: template.contact,
    responseSLA,
    jurisdiction,
    notes: `${template.notes} Jurisdiction: ${jurisdiction}. Priority Level: ${severity}.`,
    priority: severityConfig.priority,
    escalated: severityConfig.autoEscalate,
  };
}

/**
 * Derive jurisdiction from coordinates
 */
function deriveJurisdiction(coords?: { lat: number; lng: number } | null): string {
  // Anchor routing to Manipal University Jaipur instead of generic city zones
  if (!coords) return "Manipal University Jaipur Campus";

  const { lat, lng } = coords;
  const campusBounds = {
    north: 26.8485,
    south: 26.8385,
    east: 75.5695,
    west: 75.5600,
  };

  const insideCampus =
    lat <= campusBounds.north &&
    lat >= campusBounds.south &&
    lng <= campusBounds.east &&
    lng >= campusBounds.west;

  if (!insideCampus) {
    return "Outside Manipal University Jaipur - Route via Control Room";
  }

  // Coarse campus micro-zones to keep routing campus-focused
  if (lat > 26.8455) return "MUJ North Academic & Library Zone";
  if (lat < 26.8415) return "MUJ South Hostels & Sports Zone";
  if (lng < 75.5635) return "MUJ West Gate & Parking Zone";
  if (lng > 75.5675) return "MUJ East Innovation & Labs Zone";
  return "MUJ Central Quad & Administrative Block";
}

/**
 * Initialize default route and severity configurations in Firestore
 * Call this during app setup or manually once
 */
export async function initializeRoutingConfigs() {
  try {
    // Initialize severity configs
    for (const [key, config] of Object.entries(SEVERITY_DEFAULTS)) {
      await adminDb
        .collection("severityConfigs")
        .doc(key)
        .set(config, { merge: true });
    }

    // Initialize route configs
    const defaultRoutes = getDefaultRouteConfigs();
    for (const route of defaultRoutes) {
      await adminDb
        .collection("routeConfigs")
        .doc(route.id)
        .set(route, { merge: true });
    }

    console.log("Routing configurations initialized successfully");
  } catch (error) {
    console.error("Error initializing routing configs:", error);
  }
}
