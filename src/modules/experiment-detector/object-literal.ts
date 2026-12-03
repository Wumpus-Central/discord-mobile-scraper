/**
 * Bounded, side-effect-free scanners for decompiled experiment definitions.
 *
 * The decompiler emits large and sometimes invalid JavaScript, so this module
 * deliberately avoids a full parser. It extracts balanced literals with a
 * small state machine and only then converts top-level keys / best-effort JSON.
 */

export const EXPERIMENT_ID_RE = /20\d{2}-\d{2}[-_][A-Za-z0-9][A-Za-z0-9_-]*/g;

const EXACT_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_LITERAL_LENGTH = 256 * 1024;
const MAX_ENCLOSING_TRIES = 25;

export interface ParsedObjectLiteral {
  keys: Set<string>;
  values: Record<string, unknown>;
}

export interface EnclosingExperiment {
  literal: string;
  parsed: ParsedObjectLiteral;
}

export function isLikelyExperimentId(id: string): boolean {
  if (id.length < 8 || id.length > 96) return false;
  if (!/^20\d{2}-\d{2}[-_][A-Za-z0-9][A-Za-z0-9_-]*$/.test(id)) return false;
  if (EXACT_DATE_RE.test(id)) return false;
  if (/T\d{2}|Z-\d{2}/.test(id)) return false;
  if (/-campaign$|campaign-key|help-|utm_/i.test(id)) return false;

  return true;
}

export function extractBalanced(
  text: string,
  start: number,
  open: string,
  close: string,
  maxLength = MAX_LITERAL_LENGTH,
): string | null {
  if (text[start] !== open) return null;

  let depth = 0;
  let state: "code" | "line" | "block" | "single" | "double" | "template" = "code";
  const limit = Math.min(text.length, start + maxLength);

  for (let i = start; i < limit; i++) {
    const char = text[i];
    const next = text[i + 1];

    if (state === "line") {
      if (char === "\n") state = "code";
      continue;
    }
    if (state === "block") {
      if (char === "*" && next === "/") {
        state = "code";
        i++;
      }
      continue;
    }
    if (state === "single" || state === "double" || state === "template") {
      if (char === "\\") {
        i++;
        continue;
      }
      if (state === "single" && char === "'") state = "code";
      else if (state === "double" && char === '"') state = "code";
      else if (state === "template" && char === "`") state = "code";
      continue;
    }

    if (char === "/" && next === "/") {
      state = "line";
      i++;
      continue;
    }
    if (char === "/" && next === "*") {
      state = "block";
      i++;
      continue;
    }
    if (char === "'") {
      state = "single";
      continue;
    }
    if (char === '"') {
      state = "double";
      continue;
    }
    if (char === "`") {
      state = "template";
      continue;
    }

    if (char === open) depth++;
    else if (char === close) {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }

  return null;
}

function readQuotedString(input: string): { value: string; length: number } | null {
  const quote = input[0];
  if (quote !== "'" && quote !== '"' && quote !== "`") return null;

  let value = "";
  for (let i = 1; i < input.length; i++) {
    const char = input[i];
    if (char === "\\") {
      const escaped = input[i + 1];
      if (escaped === undefined) return null;
      value += escaped;
      i++;
      continue;
    }
    if (char === quote) return { value, length: i + 1 };
    value += char;
  }

  return null;
}

function readPrimitive(input: string): unknown {
  const trimmed = input.trimStart();
  if (trimmed.length === 0) return undefined;

  if (trimmed[0] === "'" || trimmed[0] === '"' || trimmed[0] === "`") {
    return readQuotedString(trimmed)?.value;
  }

  const keyword = /^(true|false|null)\b/.exec(trimmed);
  if (keyword?.[1] === "true") return true;
  if (keyword?.[1] === "false") return false;
  if (keyword?.[1] === "null") return null;

  const number = /^-?\d+(?:\.\d+)?/.exec(trimmed);
  if (number) return Number(number[0]);

  return undefined;
}

export function parseObjectLiteral(literal: string): ParsedObjectLiteral {
  const keys = new Set<string>();
  const values: Record<string, unknown> = {};
  let depth = 1;
  let state: "code" | "line" | "block" | "single" | "double" | "template" = "code";

  for (let i = 1; i < literal.length - 1; i++) {
    const char = literal[i];
    const next = literal[i + 1];

    if (state === "line") {
      if (char === "\n") state = "code";
      continue;
    }
    if (state === "block") {
      if (char === "*" && next === "/") {
        state = "code";
        i++;
      }
      continue;
    }
    if (state === "single" || state === "double" || state === "template") {
      if (char === "\\") {
        i++;
        continue;
      }
      if (state === "single" && char === "'") state = "code";
      else if (state === "double" && char === '"') state = "code";
      else if (state === "template" && char === "`") state = "code";
      continue;
    }

    if (char === "/" && next === "/") {
      state = "line";
      i++;
      continue;
    }
    if (char === "/" && next === "*") {
      state = "block";
      i++;
      continue;
    }
    if (char === "'") {
      state = "single";
      continue;
    }
    if (char === '"') {
      state = "double";
      continue;
    }
    if (char === "`") {
      state = "template";
      continue;
    }

    if (char === "{" || char === "[" || char === "(") {
      depth++;
      continue;
    }
    if (char === "}" || char === "]" || char === ")") {
      depth--;
      continue;
    }

    if (depth !== 1 || !/[A-Za-z_$"']/.test(char ?? "")) continue;

    const tail = literal.slice(i);
    const keyMatch = /^\s*(?:([A-Za-z_$][\w$]*)|["']([^"']+)["'])\s*:/.exec(tail);
    if (!keyMatch) continue;

    const key = keyMatch[1] ?? keyMatch[2];
    if (!key) continue;

    keys.add(key);

    const value = readPrimitive(tail.slice(keyMatch[0].length));
    if (value !== undefined) values[key] = value;

    i += keyMatch[0].length - 1;
  }

  return { keys, values };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Best-effort JS object literal -> JSON conversion. This is intentionally not
 * eval-based and is bounded by MAX_LITERAL_LENGTH.
 */
export function parseObjectLiteralRecord(literal: string): Record<string, unknown> | null {
  if (literal.length > MAX_LITERAL_LENGTH) return null;

  let text = literal;
  text = text.replace(/\/\/[^\n]*/g, "");
  text = text.replace(/\/\*[\s\S]*?\*\//g, "");
  text = text.replace(/,(\s*[}\]])/g, "$1");
  text = text.replace(/`([^`]*)`/g, (_match, inner: string) => `"${inner.replace(/"/g, '\\"')}"`);
  text = text.replace(/'([^'\\]*(?:\\.[^'\\]*)*)'/g, (_match, inner: string) => `"${inner.replace(/"/g, '\\"')}"`);
  text = text.replace(/require\("([^"]+)"\)((?:\.[a-zA-Z_$][\w$]*)*)/g, '"$1$2"');
  text = text.replace(/([{,]\s*)([a-zA-Z_$][\w$]*|\d+)(\s*:)/g, '$1"$2"$3');
  text = text.replace(/:\s*((?!true\b|false\b|null\b)[a-zA-Z_$][\w$]*(?:\.[\w$]+)*)\s*(,|})/g, ': "$1"$2');

  try {
    const value: unknown = JSON.parse(text);
    return isRecord(value) ? value : null;
  } catch {
    return null;
  }
}

export function findEnclosingExperimentObject(text: string, position: number): EnclosingExperiment | null {
  let index = text.lastIndexOf("{", position);
  let tries = 0;

  while (index !== -1 && tries < MAX_ENCLOSING_TRIES) {
    const literal = extractBalanced(text, index, "{", "}");
    if (literal && index + literal.length > position) {
      const parsed = parseObjectLiteral(literal);
      const hasConfig =
        parsed.keys.has("defaultConfig") || parsed.keys.has("variations") || parsed.keys.has("treatments");
      if (parsed.keys.has("kind") && hasConfig) return { literal, parsed };
    }

    index = text.lastIndexOf("{", index - 1);
    tries++;
  }

  return null;
}
