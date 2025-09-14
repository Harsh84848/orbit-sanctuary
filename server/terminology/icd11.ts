import { nowIso } from "../../shared/fhir-r4";

const DEFAULT_BASE = "https://id.who.int/icd";

interface TokenCache {
  token?: string;
  exp?: number;
}

const cache: TokenCache = {};

async function getToken(): Promise<string> {
  const id = process.env.ICD_API_CLIENT_ID;
  const secret = process.env.ICD_API_CLIENT_SECRET;
  const scope = process.env.ICD_API_SCOPE ?? "icdapi_access";
  if (!id || !secret) {
    throw new Error("ICD API credentials not configured");
  }
  const now = Math.floor(Date.now() / 1000);
  if (cache.token && cache.exp && cache.exp - 60 > now) return cache.token;

  const resp = await fetch("https://icdaccessmanagement.who.int/connect/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: id,
      client_secret: secret,
      scope,
      grant_type: "client_credentials",
    }),
  });
  if (!resp.ok) {
    throw new Error(`ICD token error ${resp.status}`);
  }
  const data = (await resp.json()) as { access_token: string; expires_in: number };
  cache.token = data.access_token;
  cache.exp = now + data.expires_in;
  return cache.token;
}

export interface IcdSearchResult {
  id: string;
  code?: string;
  title?: string;
}

export async function searchICD11(query: string): Promise<IcdSearchResult[]> {
  const base = process.env.ICD_API_BASE ?? DEFAULT_BASE;
  const token = await getToken();
  const url = `${base}/release/11/2024-01/mms/search?q=${encodeURIComponent(query)}&flatResults=true&include=code,title`;
  const resp = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!resp.ok) throw new Error(`ICD search error ${resp.status}`);
  const data = (await resp.json()) as any;
  const results: IcdSearchResult[] = (data?.destinationEntities ?? []).map((e: any) => ({
    id: e.id,
    code: e.code,
    title: e.title?.["@value"] ?? e.title?.value ?? e.title,
  }));
  return results;
}

export async function getIcdEntityByCode(code: string): Promise<IcdSearchResult | null> {
  const base = process.env.ICD_API_BASE ?? DEFAULT_BASE;
  const token = await getToken();
  const url = `${base}/release/11/2024-01/mms/codeinfo/${encodeURIComponent(code)}`;
  const resp = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!resp.ok) return null;
  const data = (await resp.json()) as any;
  return { id: data?.stemId ?? data?.id ?? code, code: data?.code ?? code, title: data?.title?.["@value"] ?? data?.title?.value ?? data?.title };
}

export async function getReleaseInfo(): Promise<{ date: string; note?: string }[]> {
  try {
    const base = process.env.ICD_API_BASE ?? DEFAULT_BASE;
    const token = await getToken();
    const url = `${base}/release/11/`;
    const resp = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!resp.ok) return [];
    const data = (await resp.json()) as any;
    const releases = (data?.releaseIdentifiers ?? []) as any[];
    return releases.map((r) => ({ date: r?.releaseId ?? nowIso(), note: r?.label ?? "" }));
  } catch {
    return [];
  }
}
