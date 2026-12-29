export const INDUSTRY_PRESETS = {
  CLINIC: { visitor: "Patient", station: "Room", location: "Wing", defaultBranch: "Main OPD Wing" },
  BANK: { visitor: "Customer", station: "Teller", location: "Branch", defaultBranch: "Main Branch" },
  COLLEGE: { visitor: "Student", station: "Desk", location: "Campus", defaultBranch: "Main Campus" },
  VISA: { visitor: "Applicant", station: "Booth", location: "Center", defaultBranch: "Application Center" },
  GENERAL: { visitor: "Visitor", station: "Counter", location: "Branch", defaultBranch: "Main Branch" },
};

const DEFAULT_LABELS = {
  industry: "GENERAL",
  visitor: "Visitor",
  station: "Counter",
  location: "Branch",
};

export function saveOrgLabels(orgCode, labels) {
  if (!orgCode) return;
  localStorage.setItem(`qw_labels_${orgCode.toUpperCase()}`, JSON.stringify({ ...DEFAULT_LABELS, ...labels }));
}

export function getOrgLabels(orgCode, uiLabelsJson, industryType) {
  if (orgCode) {
    const raw = localStorage.getItem(`qw_labels_${orgCode.toUpperCase()}`);
    if (raw) {
      try {
        return { ...DEFAULT_LABELS, ...JSON.parse(raw) };
      } catch {
        // Fall back to the labels saved with the organization.
      }
    }
  }
  try {
    return {
      ...DEFAULT_LABELS,
      ...(uiLabelsJson ? JSON.parse(uiLabelsJson) : {}),
      ...(industryType ? { industry: industryType } : {}),
    };
  } catch {
    return DEFAULT_LABELS;
  }
}
