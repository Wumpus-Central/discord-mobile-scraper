export const EXPERIMENT_ID_RE = /20\d{2}-\d{2}[-_][A-Za-z0-9][A-Za-z0-9_-]*/g;

const EXACT_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isLikelyExperimentId(id: string): boolean {
  if (id.length < 8 || id.length > 96) return false;
  if (!/^20\d{2}-\d{2}[-_][A-Za-z0-9][A-Za-z0-9_-]*$/.test(id)) return false;
  if (EXACT_DATE_RE.test(id)) return false;
  if (/T\d{2}|Z-\d{2}/.test(id)) return false;
  if (/-campaign$|campaign-key|help-|utm_/i.test(id)) return false;

  return true;
}
