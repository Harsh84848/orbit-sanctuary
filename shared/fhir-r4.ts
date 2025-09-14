// Minimal FHIR R4 type definitions used in this app
// Note: This is a focused subset for terminology and basic clinical resources

export type FhirUri = string;
export type FhirCode = string;
export type FhirId = string;
export type FhirDateTime = string;

export interface Coding {
  system?: FhirUri;
  version?: string;
  code?: FhirCode;
  display?: string;
}

export interface CodeableConcept {
  coding?: Coding[];
  text?: string;
}

export interface Meta {
  profile?: FhirUri[];
  lastUpdated?: FhirDateTime;
}

export interface ResourceBase<T extends string> {
  resourceType: T;
  id?: FhirId;
  meta?: Meta;
}

export interface BundleEntry<T = any> {
  fullUrl?: string;
  resource?: T;
}

export interface Bundle extends ResourceBase<"Bundle"> {
  type: "transaction" | "collection" | string;
  entry?: BundleEntry[];
}

export interface ProvenanceAgent {
  who?: { reference?: string; display?: string };
  onBehalfOf?: { reference?: string; display?: string };
  type?: CodeableConcept;
}

export interface ProvenanceEntity {
  role?: "source" | "derivation" | string;
  what?: { reference?: string; display?: string };
}

export interface Provenance extends ResourceBase<"Provenance"> {
  recorded: FhirDateTime;
  activity?: CodeableConcept;
  agent?: ProvenanceAgent[];
  entity?: ProvenanceEntity[];
  target?: { reference?: string }[];
}

export interface CodeSystemConcept {
  code: FhirCode;
  display?: string;
  definition?: string;
  property?: { code: string; valueString?: string; valueCode?: string }[];
}

export interface CodeSystem extends ResourceBase<"CodeSystem"> {
  url: FhirUri;
  version?: string;
  name?: string;
  status: "draft" | "active" | "retired" | "unknown";
  content: "complete" | "fragment" | "supplement" | string;
  concept?: CodeSystemConcept[];
}

export interface ConceptMapGroupElementTarget {
  code?: FhirCode;
  display?: string;
  equivalence?:
    | "relatedto"
    | "equivalent"
    | "source-is-broader-than-target"
    | "source-is-narrower-than-target"
    | "unmatched"
    | string;
}

export interface ConceptMapGroupElement {
  code?: FhirCode;
  display?: string;
  target?: ConceptMapGroupElementTarget[];
}

export interface ConceptMapGroup {
  source?: FhirUri;
  target?: FhirUri;
  element?: ConceptMapGroupElement[];
}

export interface ConceptMap extends ResourceBase<"ConceptMap"> {
  url?: FhirUri;
  status: "draft" | "active" | "retired" | "unknown";
  group?: ConceptMapGroup[];
}

export interface ValueSetExpansionContains {
  system?: FhirUri;
  code?: FhirCode;
  display?: string;
}

export interface ValueSetExpansion {
  total?: number;
  contains?: ValueSetExpansionContains[];
}

export interface ValueSet extends ResourceBase<"ValueSet"> {
  url?: FhirUri;
  status?: "draft" | "active" | "retired" | "unknown";
  expansion?: ValueSetExpansion;
}

export interface Condition extends ResourceBase<"Condition"> {
  subject: { reference: string };
  code?: CodeableConcept;
  onsetDateTime?: FhirDateTime;
  recordedDate?: FhirDateTime;
}

// Helpers
export function nowIso(): string {
  return new Date().toISOString();
}

export function dualCodeConcept(namaste: Coding, icd11?: Coding): CodeableConcept {
  const coding: Coding[] = [];
  if (namaste) coding.push(namaste);
  if (icd11) coding.push(icd11);
  return { coding, text: icd11?.display ?? namaste?.display };
}
