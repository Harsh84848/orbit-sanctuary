import { promises as fs } from "fs";
import path from "path";
import { Bundle, Provenance, nowIso } from "../../shared/fhir-r4";

const LOG_DIR = path.resolve("server/logs");
const AUDIT_LOG = path.join(LOG_DIR, "audit.jsonl");

export async function logAudit(entry: Record<string, any>) {
  await fs.mkdir(LOG_DIR, { recursive: true });
  const line = JSON.stringify({ ts: nowIso(), ...entry }) + "\n";
  await fs.appendFile(AUDIT_LOG, line, "utf-8");
}

export function provenanceForBundle(bundle: Bundle, performerRef?: string): Provenance {
  const targets = (bundle.entry ?? [])
    .filter((e) => e.resource?.resourceType)
    .map((e) => ({ reference: e.fullUrl ?? (e.resource?.resourceType && e.resource?.id ? `${e.resource.resourceType}/${e.resource.id}` : undefined) }))
    .filter((t) => !!t.reference) as { reference: string }[];
  return {
    resourceType: "Provenance",
    recorded: nowIso(),
    agent: performerRef ? [{ who: { reference: performerRef } }] : [],
    target: targets,
  };
}
