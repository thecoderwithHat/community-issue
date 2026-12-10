// Provides campus-specific, stateless issue routing templates.
import type { IssueRouting } from "@/app/types";

type Coordinates = { lat: number; lng: number } | null | undefined;

interface RouteTemplate {
  keywords: string[];
  department: string;
  contact: string;
  responseSLA: string;
  notes: string;
}

const ROUTE_TEMPLATES: RouteTemplate[] = [
  {
    keywords: ["road", "pothole", "traffic", "asphalt", "gate"],
    department: "MUJ Infrastructure & Roads",
    contact: "roads@muj.edu.in",
    responseSLA: "Within 12 hours",
    notes: "Coordinate campus civil team and security for diversions inside MUJ.",
  },
  {
    keywords: ["garbage", "waste", "sanitation", "litter", "hostel"],
    department: "MUJ Housekeeping & Sanitation",
    contact: "sanitation@muj.edu.in",
    responseSLA: "Within 10 hours",
    notes: "Deploy housekeeping staff and notify hostel warden if applicable.",
  },
  {
    keywords: ["streetlight", "electric", "lamp", "light", "power"],
    department: "MUJ Electrical Maintenance",
    contact: "electrical@muj.edu.in",
    responseSLA: "Within 8 hours",
    notes: "Route to campus electrical maintenance; include block name or pole ID if known.",
  },
  {
    keywords: ["water", "leak", "sewage", "drain", "pipeline", "washroom"],
    department: "MUJ Plumbing & Utilities",
    contact: "utilities@muj.edu.in",
    responseSLA: "Within 12 hours",
    notes: "Alert plumbing crew and facility manager; check for hostel and academic block impacts.",
  },
];

const DEFAULT_ROUTE: RouteTemplate = {
  keywords: [],
  department: "MUJ Campus Control Room",
  contact: "controlroom@muj.edu.in",
  responseSLA: "Within 12 hours",
  notes: "Triage within Manipal University Jaipur before escalation to external authorities.",
};

function deriveJurisdiction(coords: Coordinates): string {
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

export function routeIssue(issueType: string, coords?: Coordinates): IssueRouting {
  const normalized = issueType.toLowerCase();
  const template = ROUTE_TEMPLATES.find((route) =>
    route.keywords.some((keyword) => normalized.includes(keyword))
  ) || DEFAULT_ROUTE;

  const jurisdiction = deriveJurisdiction(coords);

  return {
    department: template.department,
    contact: template.contact,
    responseSLA: template.responseSLA,
    jurisdiction,
    notes: `${template.notes} Jurisdiction: ${jurisdiction}.`,
  };
}
