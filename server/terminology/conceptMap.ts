import { ConceptMap, ConceptMapGroup, ConceptMapGroupElement, ConceptMapGroupElementTarget } from "../../shared/fhir-r4";
import { store } from "./store";

export function ensureConceptMap() {
  if (!store.conceptMap) {
    store.conceptMap = {
      resourceType: "ConceptMap",
      status: "active",
      group: [
        {
          source: "https://nrces.in/namaste/CodeSystem/NAMASTE",
          target: "http://id.who.int/icd/release/11/mms",
          element: [],
        },
      ],
    } as ConceptMap;
  }
  return store.conceptMap;
}

export function upsertMapping(namasteCode: string, icdCode: string, display?: string, equivalence: ConceptMapGroupElementTarget["equivalence"] = "relatedto") {
  const cm = ensureConceptMap();
  const group = cm.group?.[0] as ConceptMapGroup;
  let el = group.element?.find((e) => e.code === namasteCode);
  if (!el) {
    el = { code: namasteCode, target: [] } as ConceptMapGroupElement;
    group.element = group.element ?? [];
    group.element.push(el);
  }
  const exists = (el.target ?? []).some((t) => t.code === icdCode);
  if (!exists) {
    el.target = el.target ?? [];
    el.target.push({ code: icdCode, display, equivalence });
  }
}
