import { buildDetectedExperiment, experimentRecordScore } from "./build.js";
import {
  extractBalanced,
  isLikelyExperimentId,
  parseObjectLiteral,
  type ParsedObjectLiteral,
} from "./object-literal.js";
import type { DetectedExperiment } from "./types.js";

interface Assignment {
  name: string;
  position: number;
  literal: string;
  parsed: ParsedObjectLiteral;
  id: string | null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function assignmentId(parsed: ParsedObjectLiteral): string | null {
  return asString(parsed.values["name"]) ?? asString(parsed.values["id"]);
}

function collectAssignments(text: string): Assignment[] {
  const assignments: Assignment[] = [];
  const assignmentRe = /(?:let|const|var)?\s*([A-Za-z_$][\w$]*)\s*=\s*\{/g;

  for (const match of text.matchAll(assignmentRe)) {
    const name = match[1];
    if (!name) continue;

    const brace = (match.index ?? 0) + match[0].length - 1;
    const literal = extractBalanced(text, brace, "{", "}");
    if (!literal) continue;

    const parsed = parseObjectLiteral(literal);
    assignments.push({ name, position: match.index ?? 0, literal, parsed, id: assignmentId(parsed) });
  }

  return assignments;
}

function resolveIdentifier(assignments: Assignment[], name: string, position: number): Assignment | null {
  let nearest: Assignment | null = null;

  for (const assignment of assignments) {
    if (assignment.position >= position) break;
    if (assignment.name === name) nearest = assignment;
  }

  for (let index = assignments.length - 1; index >= 0; index--) {
    const assignment = assignments[index];
    if (!assignment || assignment.position >= position || assignment.name !== name) continue;
    if (assignment.id) return assignment;
  }

  return nearest;
}

function firstArgument(args: string): string {
  const inner = args.slice(1, -1);
  let depth = 0;
  let state: "code" | "line" | "block" | "single" | "double" | "template" = "code";

  for (let i = 0; i < inner.length; i++) {
    const char = inner[i];
    const next = inner[i + 1];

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

    if (char === "{" || char === "[" || char === "(") depth++;
    else if (char === "}" || char === "]" || char === ")") depth--;
    else if (char === "," && depth === 0) return inner.slice(0, i).trim();
  }

  return inner.trim();
}

function shouldIgnoreCallee(callee: string, before: string): boolean {
  if (!/createExperiment|createApexExperiment|ApexExperiment/.test(callee)) return true;
  if (/Store|Utils|Metadata|^use|^get|^is|^has/.test(callee)) return true;
  if (/function\s*$|class\s*$|import\s*$/.test(before)) return true;

  return false;
}

export function detectCallExperiments(text: string, file: string): DetectedExperiment[] {
  const detected = new Map<string, DetectedExperiment>();
  const assignments = collectAssignments(text);

  for (const match of text.matchAll(/([A-Za-z_$][\w$.]*)\s*\(/g)) {
    const callee = match[1];
    if (!callee) continue;

    const callPosition = match.index ?? 0;
    const before = text.slice(Math.max(0, callPosition - 24), callPosition);
    if (shouldIgnoreCallee(callee, before)) continue;

    const paren = callPosition + match[0].length - 1;
    const args = extractBalanced(text, paren, "(", ")");
    if (!args) continue;

    const argument = firstArgument(args);
    let literal: string | null = null;
    let parsed: ParsedObjectLiteral | null = null;

    if (argument.startsWith("{")) {
      literal = extractBalanced(argument, 0, "{", "}");
      if (literal) parsed = parseObjectLiteral(literal);
    } else if (/^[A-Za-z_$][\w$]*$/.test(argument)) {
      const assignment = resolveIdentifier(assignments, argument, callPosition);
      if (assignment) {
        literal = assignment.literal;
        parsed = assignment.parsed;
      }
    }

    if (!literal || !parsed) continue;

    const candidate = buildDetectedExperiment(literal, parsed, file, "call");
    if (!candidate || !isLikelyExperimentId(candidate.id)) continue;

    const existing = detected.get(candidate.id);
    if (!existing || experimentRecordScore(candidate.record) > experimentRecordScore(existing.record)) {
      detected.set(candidate.id, candidate);
    }
  }

  return [...detected.values()];
}
