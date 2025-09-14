import { createReadStream } from "fs";
import { promises as fs } from "fs";
import path from "path";
import readline from "readline";
import { CodeSystem, CodeSystemConcept, nowIso } from "../../shared/fhir-r4";
import { store } from "./store";

export interface CsvImportOptions {
  csvPath: string;
  codeColumn?: string; // header name for code, default: code
  displayColumn?: string; // header name for display, default: display
  definitionColumn?: string; // header name for definition, default: definition
}

// Very simple CSV reader (supports quoted fields and commas inside quotes)
function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++; // skip escaped quote
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result.map((s) => s.trim());
}

export async function importNamasteCsv(opts: CsvImportOptions) {
  const abs = path.resolve(opts.csvPath);
  const rs = createReadStream(abs, { encoding: "utf-8" });
  const rl = readline.createInterface({ input: rs, crlfDelay: Infinity });

  let headers: string[] | null = null;
  let codeIdx = -1,
    displayIdx = -1,
    definitionIdx = -1;

  const concepts: CodeSystemConcept[] = [];

  for await (const rawLine of rl) {
    const line = rawLine.replace(/\uFEFF/, ""); // strip BOM
    if (!headers) {
      headers = splitCsvLine(line);
      codeIdx = headers.findIndex((h) => h.toLowerCase() === (opts.codeColumn ?? "code"));
      displayIdx = headers.findIndex((h) => h.toLowerCase() === (opts.displayColumn ?? "display"));
      definitionIdx = headers.findIndex((h) => h.toLowerCase() === (opts.definitionColumn ?? "definition"));
      if (codeIdx < 0) throw new Error("CSV missing code column");
      continue;
    }
    const parts = splitCsvLine(line);
    const code = parts[codeIdx];
    if (!code) continue;
    const display = displayIdx >= 0 ? parts[displayIdx] : undefined;
    const definition = definitionIdx >= 0 ? parts[definitionIdx] : undefined;
    concepts.push({ code, display, definition });
  }

  const codeSystem: CodeSystem = {
    resourceType: "CodeSystem",
    url: "https://nrces.in/namaste/CodeSystem/NAMASTE",
    version: nowIso(),
    name: "NAMASTE",
    status: "active",
    content: "complete",
    concept: concepts,
  };

  store.codeSystem = codeSystem;
  await store.save();
  return { total: concepts.length };
}

export async function loadExampleCsvIfMissing() {
  await store.load();
  if (store.codeSystem?.concept?.length) return;
  const samplePath = path.resolve("server/data/namaste_sample.csv");
  try {
    await fs.access(samplePath);
  } catch {
    const csv = "code,display,definition\nNAM-0001,Abhyanga,Oil massage therapy\nNAM-0002,Shirodhara,Oil pouring therapy on forehead\nNAM-0003,Nasya,Nasal administration of medicine";
    await fs.mkdir(path.dirname(samplePath), { recursive: true });
    await fs.writeFile(samplePath, csv, "utf-8");
  }
  await importNamasteCsv({ csvPath: samplePath });
}
