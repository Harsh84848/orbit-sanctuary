import type { Request, Response, Router } from "express";
import express from "express";
import { authenticate } from "../terminology/auth";
import { store } from "../terminology/store";
import { importNamasteCsv, loadExampleCsvIfMissing } from "../terminology/namaste";
import { getIcdEntityByCode, searchICD11 } from "../terminology/icd11";
import { ConceptMap, Condition, ValueSet, Bundle } from "../../shared/fhir-r4";
import { logAudit, provenanceForBundle } from "../terminology/audit";

const NAMASTE_SYSTEM = "https://nrces.in/namaste/CodeSystem/NAMASTE";
const ICD11_SYSTEM = "http://id.who.int/icd/release/11/mms";

export function createTerminologyRouter(): Router {
  // Initialize in background; endpoints work with empty store until ready
  store.load().then(() => loadExampleCsvIfMissing()).catch(() => undefined);

  const router = express.Router();

  // Dev-only: issue HS256 token when DEV_JWT_SECRET is configured
  router.get("/api/dev/token", async (req: Request, res: Response) => {
    const secret = process.env.DEV_JWT_SECRET;
    if (!secret) return res.status(501).json({ error: "dev_secret_missing" });
    const sub = (req.query.sub as string) ?? "demo-user";
    const scope = (req.query.scope as string) ?? "user";
    const { SignJWT } = await import("jose");
    const key = new TextEncoder().encode(secret);
    const jwt = await new SignJWT({ sub, scope }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h").sign(key);
    res.json({ token: jwt });
  });

  // Admin import (protected)
  router.post("/api/admin/import-namaste-csv", authenticate, async (req: Request, res: Response) => {
    const csvPath: string | undefined = (req.body?.csvPath as string) ?? undefined;
    if (!csvPath) return res.status(400).json({ error: "missing_csvPath" });
    try {
      const result = await importNamasteCsv({ csvPath });
      res.json({ imported: result.total });
    } catch (e: any) {
      res.status(400).json({ error: "import_failed", message: e?.message ?? "parse_error" });
    }
  });

  // FHIR: ValueSet $expand (auto-complete search)
  router.get("/fhir/ValueSet/$expand", authenticate, async (req: Request, res: Response) => {
    const filter = (req.query.filter as string) ?? "";
    const limit = parseInt((req.query.count as string) ?? "20", 10);
    const terms = store.search(filter, limit);
    const vs: ValueSet = {
      resourceType: "ValueSet",
      status: "active",
      expansion: {
        total: terms.length,
        contains: terms.map((t) => ({ system: t.system, code: t.code, display: t.display })),
      },
    };
    await logAudit({ action: "ValueSet$expand", filter, subject: (req as any).user?.sub });
    res.json(vs);
  });

  // FHIR: ConceptMap $translate
  router.get("/fhir/ConceptMap/$translate", authenticate, async (req: Request, res: Response) => {
    const code = (req.query.code as string) ?? "";
    const system = (req.query.system as string) ?? NAMASTE_SYSTEM;
    if (!code) return res.status(400).json({ error: "missing_code" });

    const direction = system === NAMASTE_SYSTEM ? "NAMASTE_TO_ICD11" : "ICD11_TO_NAMASTE";
    const result = store.translate(code, direction);

    // If forward translation and no targets, try suggest via ICD-11 search by display text
    if (direction === "NAMASTE_TO_ICD11" && (!result.targets || result.targets.length === 0)) {
      const concept = store.codeSystem?.concept?.find((c) => c.code === code);
      if (concept?.display) {
        try {
          const suggestions = await searchICD11(concept.display);
          result.targets = suggestions.slice(0, 5).map((s) => ({ system: ICD11_SYSTEM, code: s.code ?? "", display: s.title, equivalence: "relatedto" }));
        } catch {
          // ignore
        }
      }
    }

    await logAudit({ action: "ConceptMap$translate", code, system, subject: (req as any).user?.sub });
    res.json({ resourceType: "Parameters", parameter: [{ name: "result", valueBoolean: result.targets.length > 0 }, { name: "match", part: result.targets.map((t) => ({ name: "concept", valueCoding: { system: t.system, code: t.code, display: t.display }, })) }] });
  });

  // FHIR: POST /Bundle ingestion with audit Provenance
  router.post("/fhir/Bundle", authenticate, async (req: Request, res: Response) => {
    const bundle = req.body as Bundle;
    if (!bundle || bundle.resourceType !== "Bundle") return res.status(400).json({ error: "invalid_bundle" });

    // Basic dual-coding validation: ensure any Condition has NAMASTE and/or ICD-11 codings
    const problems: string[] = [];
    for (const e of bundle.entry ?? []) {
      const resource = e.resource as any;
      if (resource?.resourceType === "Condition") {
        const cond = resource as Condition;
        const codings = cond.code?.coding ?? [];
        const hasNamaste = codings.some((c) => c.system === NAMASTE_SYSTEM);
        const hasIcd = codings.some((c) => (c.system ?? "").includes("icd"));
        if (!hasNamaste && !hasIcd) {
          problems.push(`Condition missing coding at entry: ${e.fullUrl ?? "unknown"}`);
        }
      }
    }
    if (problems.length) return res.status(422).json({ error: "validation_error", details: problems });

    const provenance = provenanceForBundle(bundle, (req as any).user?.sub ? `Practitioner/${(req as any).user.sub}` : undefined);
    await logAudit({ action: "Bundle_ingest", entries: bundle.entry?.length ?? 0, subject: (req as any).user?.sub, consentRef: req.headers["x-consent-ref"] });

    res.json({ received: bundle.entry?.length ?? 0, provenance });
  });

  // Updates feed for ICD-11 releases
  router.get("/api/icd11/updates", authenticate, async (_req: Request, res: Response) => {
    try {
      const list = await (await import("../terminology/icd11")).getReleaseInfo();
      res.json({ releases: list });
    } catch {
      res.json({ releases: [] });
    }
  });

  return router;
}
