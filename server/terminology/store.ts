import { promises as fs } from "fs";
import path from "path";
import { CodeSystem, ConceptMap, ValueSet } from "../../shared/fhir-r4";

const DATA_DIR = path.resolve("server/data");
const NAMASTE_CS_PATH = path.join(DATA_DIR, "namaste.codesystem.json");
const MAP_PATH = path.join(DATA_DIR, "namaste-icd11.conceptmap.json");

export interface TerminologyStore {
  load(): Promise<void>;
  save(): Promise<void>;
  codeSystem: CodeSystem | null;
  conceptMap: ConceptMap | null;
  search(filter: string, limit?: number): { system: string; code: string; display?: string }[];
  translate(code: string, direction: "NAMASTE_TO_ICD11" | "ICD11_TO_NAMASTE"): {
    source?: { system: string; code: string; display?: string };
    targets: { system: string; code: string; display?: string; equivalence?: string }[];
  };
}

export class JsonTerminologyStore implements TerminologyStore {
  codeSystem: CodeSystem | null = null;
  conceptMap: ConceptMap | null = null;

  async ensureDir() {
    await fs.mkdir(DATA_DIR, { recursive: true });
  }

  async load() {
    await this.ensureDir();
    try {
      const cs = await fs.readFile(NAMASTE_CS_PATH, "utf-8");
      this.codeSystem = JSON.parse(cs);
    } catch {
      this.codeSystem = null;
    }

    try {
      const cm = await fs.readFile(MAP_PATH, "utf-8");
      this.conceptMap = JSON.parse(cm);
    } catch {
      this.conceptMap = null;
    }
  }

  async save() {
    await this.ensureDir();
    if (this.codeSystem) {
      await fs.writeFile(NAMASTE_CS_PATH, JSON.stringify(this.codeSystem, null, 2));
    }
    if (this.conceptMap) {
      await fs.writeFile(MAP_PATH, JSON.stringify(this.conceptMap, null, 2));
    }
  }

  search(filter: string, limit = 20) {
    const results: { system: string; code: string; display?: string }[] = [];
    const q = filter.trim().toLowerCase();
    if (!q || !this.codeSystem?.concept) return results;
    for (const c of this.codeSystem.concept) {
      const hay = `${c.code} ${c.display ?? ""} ${c.definition ?? ""}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({ system: this.codeSystem.url, code: c.code, display: c.display });
        if (results.length >= limit) break;
      }
    }
    return results;
  }

  translate(code: string, direction: "NAMASTE_TO_ICD11" | "ICD11_TO_NAMASTE") {
    const targets: { system: string; code: string; display?: string; equivalence?: string }[] = [];
    const cm = this.conceptMap;
    if (!cm?.group) return { targets };

    for (const g of cm.group) {
      const isForward = direction === "NAMASTE_TO_ICD11";
      const elements = g.element ?? [];
      for (const el of elements) {
        if (isForward) {
          if (el.code === code) {
            for (const t of el.target ?? []) {
              targets.push({ system: g.target ?? "", code: t.code ?? "", display: t.display, equivalence: t.equivalence });
            }
            return { source: { system: g.source ?? "", code: el.code ?? "", display: el.display }, targets };
          }
        } else {
          for (const t of el.target ?? []) {
            if (t.code === code) {
              targets.push({ system: g.source ?? "", code: el.code ?? "", display: el.display, equivalence: t.equivalence });
            }
          }
        }
      }
    }

    return { targets };
  }
}

export const store = new JsonTerminologyStore();
