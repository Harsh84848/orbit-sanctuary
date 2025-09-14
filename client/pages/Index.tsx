import { useEffect, useMemo, useState } from "react";
import type { ValueSet, Condition, Coding, CodeableConcept } from "@shared/fhir-r4";

function useAuthToken() {
  const [token, setToken] = useState<string>(() => localStorage.getItem("authToken") || "");
  useEffect(() => {
    if (token) localStorage.setItem("authToken", token);
  }, [token]);
  return { token, setToken } as const;
}

async function fhirGet<T>(url: string, token: string): Promise<T> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`${res.status}`);
  return (await res.json()) as T;
}

async function fhirPost<T>(url: string, token: string, body: any): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${res.status}`);
  return (await res.json()) as T;
}

export default function Index() {
  const { token, setToken } = useAuthToken();

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ system: string; code: string; display?: string }[]>([]);
  const [selected, setSelected] = useState<{ system: string; code: string; display?: string } | null>(null);
  const [mappings, setMappings] = useState<{ system: string; code: string; display?: string }[]>([]);
  const [updates, setUpdates] = useState<{ date: string; note?: string }[]>([]);

  const [patientId, setPatientId] = useState("Patient/example");

  useEffect(() => {
    if (!token) return;
    const t = setTimeout(async () => {
      if (!query.trim()) {
        setResults([]);
        return;
      }
      try {
        const vs = await fhirGet<ValueSet>(`/fhir/ValueSet/$expand?filter=${encodeURIComponent(query)}&count=10`, token);
        setResults(vs.expansion?.contains ?? []);
      } catch (e) {
        setResults([]);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [query, token]);

  useEffect(() => {
    if (!token) return;
    fhirGet<{ releases: { date: string; note?: string }[] }>("/api/icd11/updates", token)
      .then((d) => setUpdates(d.releases))
      .catch(() => setUpdates([]));
  }, [token]);

  async function onSelect(item: { system: string; code: string; display?: string }) {
    setSelected(item);
    setMappings([]);
    try {
      const params = new URLSearchParams({ code: item.code, system: item.system });
      const resp = await fhirGet<any>(`/fhir/ConceptMap/$translate?${params.toString()}`, token);
      const parts = (resp?.parameter ?? []).find((p: any) => p.name === "match")?.part ?? [];
      const targets = parts.map((p: any) => p.valueCoding).filter(Boolean);
      setMappings(targets);
    } catch {
      setMappings([]);
    }
  }

  const condition: Condition | null = useMemo(() => {
    if (!selected) return null;
    const namaste: Coding = { system: selected.system, code: selected.code, display: selected.display };
    const icd: Coding | undefined = mappings.length ? { system: mappings[0].system, code: mappings[0].code, display: mappings[0].display } : undefined;
    const code: CodeableConcept = { coding: icd ? [namaste, icd] : [namaste], text: icd?.display ?? selected.display };
    return { resourceType: "Condition", subject: { reference: patientId }, recordedDate: new Date().toISOString(), code };
  }, [selected, mappings, patientId]);

  async function submitBundle() {
    if (!condition) return;
    const bundle = { resourceType: "Bundle", type: "collection", entry: [{ resource: condition }] };
    try {
      const resp = await fhirPost<any>("/fhir/Bundle", token, bundle);
      alert(`Bundle received=${resp.received}`);
    } catch (e: any) {
      alert(`Error ${e?.message ?? "submit"}`);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-white to-[#f6fbff]">
      <header className="border-b bg-white/80 backdrop-blur supports-[backdrop-filter]:bg-white/60 sticky top-0 z-10">
        <div className="container mx-auto py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-primary/10 grid place-items-center">
              <span className="text-primary font-extrabold">ॐ</span>
            </div>
            <div>
              <h1 className="font-semibold leading-tight">NAMASTE ↔ ICD-11 Terminology Service</h1>
              <p className="text-sm text-muted-foreground">FHIR R4 • OAuth2 • Audit-ready</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              className="h-10 w-64 rounded-md border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              placeholder="Paste JWT (ABHA/Dev)"
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
            <button
              className="h-10 px-3 rounded-md border hover:bg-muted text-sm"
              onClick={async () => {
                try {
                  const r = await fetch("/api/dev/token");
                  const d = await r.json();
                  if (d.token) setToken(d.token);
                } catch {}
              }}>Get Dev Token</button>
          </div>
        </div>
      </header>

      <main className="container mx-auto py-10 grid grid-cols-1 lg:grid-cols-3 gap-8">
        <section className="lg:col-span-2">
          <div className="rounded-xl border bg-white shadow-sm">
            <div className="p-6 border-b">
              <h2 className="text-lg font-semibold">Search NAMASTE terms</h2>
              <p className="text-sm text-muted-foreground">Type to expand ValueSet and select a concept to translate.</p>
              <div className="mt-4 flex gap-3">
                <input
                  className="flex-1 h-11 rounded-md border px-3 text-base focus:outline-none focus:ring-2 focus:ring-primary"
                  placeholder="e.g. Abhyanga, Nasya, Shirodhara"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
            </div>
            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <h3 className="font-medium mb-2">Results</h3>
                <div className="max-h-72 overflow-auto rounded border divide-y">
                  {results.map((r) => (
                    <button key={r.code} className={`w-full text-left px-3 py-2 hover:bg-muted ${selected?.code === r.code ? "bg-primary/5" : ""}`} onClick={() => onSelect(r)}>
                      <div className="font-medium">{r.display ?? r.code}</div>
                      <div className="text-xs text-muted-foreground">{r.system} • {r.code}</div>
                    </button>
                  ))}
                  {!results.length && <div className="p-3 text-sm text-muted-foreground">No results</div>}
                </div>
              </div>
              <div>
                <h3 className="font-medium mb-2">ICD-11 Mapping</h3>
                <div className="rounded border p-3 min-h-12">
                  {selected ? (
                    <>
                      <div className="text-sm mb-2"><span className="font-medium">Selected:</span> {selected.display} <span className="text-muted-foreground">({selected.code})</span></div>
                      <ul className="space-y-2">
                        {mappings.map((m) => (
                          <li key={m.code} className="p-2 rounded border">
                            <div className="font-medium">{m.display ?? m.code}</div>
                            <div className="text-xs text-muted-foreground">{m.system} • {m.code}</div>
                          </li>
                        ))}
                        {!mappings.length && <li className="text-sm text-muted-foreground">No mapping found. Suggestions will appear if available.</li>}
                      </ul>
                    </>
                  ) : (
                    <div className="text-sm text-muted-foreground">Select a NAMASTE concept</div>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border bg-white shadow-sm mt-8">
            <div className="p-6 border-b">
              <h2 className="text-lg font-semibold">Generate FHIR Condition (dual-coded)</h2>
              <p className="text-sm text-muted-foreground">Produces a FHIR Condition with NAMASTE + ICD-11 codings.</p>
            </div>
            <div className="p-6 space-y-3">
              <div className="flex items-center gap-3">
                <label className="w-40 text-sm text-muted-foreground">Subject</label>
                <input className="flex-1 h-10 rounded-md border px-3 focus:outline-none focus:ring-2 focus:ring-primary" value={patientId} onChange={(e) => setPatientId(e.target.value)} />
                <button
                  className="h-10 px-4 rounded-md bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50"
                  disabled={!condition}
                  onClick={submitBundle}
                >
                  POST /Bundle
                </button>
              </div>
              <pre className="bg-slate-900 text-slate-100 text-sm rounded-lg p-4 overflow-auto max-h-80">{condition ? JSON.stringify(condition, null, 2) : "// Select a concept to generate Condition"}</pre>
            </div>
          </div>
        </section>

        <aside className="space-y-8">
          <div className="rounded-xl border bg-white shadow-sm">
            <div className="p-6 border-b">
              <h2 className="text-lg font-semibold">ICD-11 Releases</h2>
              <p className="text-sm text-muted-foreground">Synced from WHO API</p>
            </div>
            <ul className="p-6 space-y-3 max-h-[420px] overflow-auto">
              {updates.map((u, i) => (
                <li key={i} className="p-3 rounded border">
                  <div className="font-medium">{u.date}</div>
                  <div className="text-xs text-muted-foreground">{u.note}</div>
                </li>
              ))}
              {!updates.length && <li className="text-sm text-muted-foreground">No updates available</li>}
            </ul>
          </div>

          <div className="rounded-xl border bg-white shadow-sm">
            <div className="p-6">
              <h2 className="text-lg font-semibold">Security & Compliance</h2>
              <ul className="mt-3 text-sm list-disc pl-5 space-y-2 text-muted-foreground">
                <li>OAuth 2.0 with ABHA tokens (JWT, JWKS)</li>
                <li>Audit logs & consent tracking (Provenance)</li>
                <li>FHIR R4 • EHR Standards of India 2016</li>
              </ul>
            </div>
          </div>
        </aside>
      </main>

      <footer className="py-8 text-center text-sm text-muted-foreground">
        Built for dual coding between NAMASTE and ICD-11 • React + Express • FHIR R4
      </footer>
    </div>
  );
}
