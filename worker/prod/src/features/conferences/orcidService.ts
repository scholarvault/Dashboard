// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
/**
 * ORCID Public API Service
 * Fetches and resolves academic identities from the free public ORCID v3.0 API:
 * https://pub.orcid.org/v3.0/{orcid_id}/record
 */

import type { ParsedPublication } from "../../lib/academicBibtex";

export type OrcidProfile = {
  orcidId: string;
  name: string;
  affiliation: string;
  biography: string;
  department?: string;
  role?: string;
  profileUrl: string;
};

/**
 * Normalizes user input into a canonical 16-character ORCID iD (e.g. "0000-0002-1825-0097").
 */
export function normalizeOrcidId(input: string): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  // Strip URL prefixes like https://orcid.org/ or http://orcid.org/
  const stripped = trimmed.replace(/^https?:\/\/(?:www\.)?orcid\.org\//i, "").trim();

  // Validate format: 4 groups of 4 chars (last can be X)
  const orcidRegex = /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/i;
  if (orcidRegex.test(stripped)) {
    return stripped.toUpperCase();
  }

  // Also handle without hyphens if entered as 16 consecutive characters
  const cleanDigits = stripped.replace(/[-\s]/g, "");
  if (/^\d{15}[\dX]$/i.test(cleanDigits)) {
    return `${cleanDigits.slice(0, 4)}-${cleanDigits.slice(4, 8)}-${cleanDigits.slice(8, 12)}-${cleanDigits.slice(12, 16).toUpperCase()}`;
  }

  return null;
}

/**
 * Fetches author / reviewer details directly from public ORCID v3.0 API.
 */
export async function fetchOrcidRecord(rawInput: string): Promise<{
  ok: boolean;
  profile?: OrcidProfile;
  error?: string;
}> {
  const orcidId = normalizeOrcidId(rawInput);
  if (!orcidId) {
    return {
      ok: false,
      error: "Invalid ORCID iD format. Example: 0000-0002-1825-0097 or https://orcid.org/0000-0002-1825-0097",
    };
  }

  // If called in the browser, delegate to our same-origin API endpoint to avoid browser CORS / CSP blocks
  if (typeof window !== "undefined") {
    try {
      const res = await fetch(`/api/academic/orcid?id=${encodeURIComponent(orcidId)}`);
      const data = await res.json();
      return data;
    } catch (err: unknown) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to connect to ORCID service.",
      };
    }
  }

  // Server-side Node fetch directly to pub.orcid.org
  try {
    const url = `https://pub.orcid.org/v3.0/${encodeURIComponent(orcidId)}/record`;
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "ScholarVault/2.0 (mailto:admin@scholarvault.in)",
      },
    });

    if (!response.ok) {
      if (response.status === 404) {
        return { ok: false, error: `No public ORCID record found for ${orcidId}.` };
      }
      return { ok: false, error: `ORCID API returned status ${response.status}.` };
    }

    const data = await response.json();

    // 1. Extract Name
    const person = data.person || {};
    const nameObj = person.name || {};
    let fullName = nameObj["credit-name"]?.value?.trim();
    if (!fullName) {
      const given = nameObj["given-names"]?.value?.trim() || "";
      const family = nameObj["family-name"]?.value?.trim() || "";
      fullName = [given, family].filter(Boolean).join(" ");
    }
    if (!fullName) {
      fullName = `Scholar (${orcidId})`;
    }

    // 2. Extract Primary Affiliation (employments -> educations)
    let affiliation = "";
    let department = "";
    let role = "";

    const activities = data["activities-summary"] || {};
    const employments = activities.employments?.["affiliation-group"] || [];
    if (employments.length > 0) {
      const firstSummary = employments[0]?.summaries?.[0]?.["employment-summary"];
      if (firstSummary) {
        affiliation = firstSummary.organization?.name?.trim() || "";
        department = firstSummary["department-name"]?.trim() || "";
        role = firstSummary["role-title"]?.trim() || "";
      }
    }

    // Fallback to educations if no employment affiliation is listed
    if (!affiliation) {
      const educations = activities.educations?.["affiliation-group"] || [];
      if (educations.length > 0) {
        const firstEdu = educations[0]?.summaries?.[0]?.["education-summary"];
        if (firstEdu) {
          affiliation = firstEdu.organization?.name?.trim() || "";
          department = firstEdu["department-name"]?.trim() || "";
          role = firstEdu["role-title"]?.trim() || "";
        }
      }
    }

    // 3. Extract Biography
    const rawBio = person.biography?.content?.trim() || "";
    // Clean potential HTML or line wraps
    const biography = rawBio.replace(/<[^>]*>?/gm, "").trim();

    return {
      ok: true,
      profile: {
        orcidId,
        name: fullName,
        affiliation: affiliation || "Independent Researcher",
        biography,
        department,
        role,
        profileUrl: `https://orcid.org/${orcidId}`,
      },
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to connect to ORCID API.",
    };
  }
}

/**
 * Fetches public works directly from ORCID v3.0 API and normalizes them into ParsedPublication items.
 */
export async function fetchOrcidWorks(rawInput: string): Promise<{
  ok: boolean;
  works?: ParsedPublication[];
  error?: string;
}> {
  const orcidId = normalizeOrcidId(rawInput);
  if (!orcidId) {
    return {
      ok: false,
      error: "Invalid ORCID iD format. Example: 0000-0002-1825-0097 or https://orcid.org/0000-0002-1825-0097",
    };
  }

  // If called in browser, route to our same-origin API to prevent CORS blocks
  if (typeof window !== "undefined") {
    try {
      const res = await fetch(`/api/academic/orcid/works?id=${encodeURIComponent(orcidId)}`);
      const data = await res.json();
      return data;
    } catch (err: unknown) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to connect to ORCID works service.",
      };
    }
  }

  try {
    const url = `https://pub.orcid.org/v3.0/${encodeURIComponent(orcidId)}/works`;
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "ScholarVault/2.0 (mailto:admin@scholarvault.in)",
      },
    });

    if (!response.ok) {
      if (response.status === 404) {
        return { ok: false, error: `No public ORCID record found for ${orcidId}.` };
      }
      return { ok: false, error: `ORCID API returned status ${response.status}.` };
    }

    const data = await response.json();
    const groups = (data.group || []) as any[];
    const works: ParsedPublication[] = groups.map((g, idx) => {
      const s = g["work-summary"]?.[0] || {};
      const title = s.title?.title?.value?.trim() || "Untitled Publication";
      const year = s["publication-date"]?.year?.value || undefined;
      const venue = s["journal-title"]?.value?.trim() || s["url"]?.value || "Academic Venue";
      const extIds = (s["external-ids"]?.["external-id"] || []) as any[];
      const doiObj = extIds.find((e: any) => (e["external-id-type"] || "").toLowerCase() === "doi");
      const doi = doiObj?.["external-id-value"]?.trim();
      const rawType = (s.type || "").toLowerCase();
      let type: ParsedPublication["type"] = "journal";
      if (rawType.includes("conference") || rawType.includes("proceedings")) type = "conference";
      else if (rawType.includes("preprint") || rawType.includes("working_paper")) type = "preprint";
      else if (rawType.includes("book") || rawType.includes("chapter")) type = "book_chapter";

      return {
        id: `orcid-${orcidId}-${idx}`,
        title,
        authors: [],
        venue,
        year,
        doi,
        url: doi ? `https://doi.org/${doi}` : s.url?.value,
        type,
        source: "orcid",
      };
    });

    return {
      ok: true,
      works,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to fetch ORCID works.",
    };
  }
}
