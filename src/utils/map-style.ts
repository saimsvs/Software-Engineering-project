/** The Carbon Map's background: OpenFreeMap "Positron" (free, no API key), tinted to match the app. */
import type { StyleSpecification } from "maplibre-gl";

const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";

/** Soft colours so the emission areas are the strongest thing on the map. */
const FILLS: Record<string, string> = {
  background: "#F4F6F3",
  water: "#CFE3EC",
  park: "#DFEEDD",
  landcover_wood: "#DFEEDD",
  landuse_residential: "#ECEFEA",
  building: "#E7EAE5",
};

/** Road numbers, small paths and railways only add noise at area level. */
const HIDDEN = /shield|railway|highway-name|highway_path|tunnel|boundary_3/;

/** English (Latin) place names, falling back to the local name. */
const ENGLISH_NAME = ["coalesce", ["get", "name:en"], ["get", "name_en"], ["get", "name:latin"], ["get", "name"]];

/** Download the style and adapt it. Throws when offline (the map then uses plain tiles). */
export async function loadMapStyle(): Promise<StyleSpecification> {
  const res = await fetch(STYLE_URL);
  if (!res.ok) throw new Error("STYLE");
  const style = await res.json();
  style.layers = style.layers
    .filter((l: { id: string }) => !HIDDEN.test(l.id))
    .map((l: { id: string; type: string; paint?: object; layout?: Record<string, unknown> }) => {
      const fill = FILLS[l.id];
      if (fill) return { ...l, paint: { ...l.paint, [`${l.type}-color`]: fill } };
      if (l.type === "symbol" && l.layout?.["text-field"]) {
        return { ...l, layout: { ...l.layout, "text-field": ENGLISH_NAME } };
      }
      return l;
    });
  return style;
}
