"use dom";

/**
 * US22 — the interactive Carbon Map (Leaflet + OpenFreeMap vector map, no API key).
 *
 * This is an Expo DOM component: on Android/iOS it runs inside a web view, and
 * on web it renders as a normal part of the page. It only ever receives area
 * totals (grid-square centres + numbers) — never users or exact locations — and
 * draws each area as a soft circle with its average, so it reads as an area, not a spot.
 */
// Leaflet needs a real browser `window`, so it is loaded only once the map is on
// screen (Expo also pre-renders web pages on the server, where there is none).
import type * as MaplibreLeaflet from "@maplibre/maplibre-gl-leaflet";
import type * as Leaflet from "leaflet";
import type * as Maplibre from "maplibre-gl";
import "leaflet/dist/leaflet.css";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { areaKey, levelFor, type MapArea } from "@/utils/carbon-map";
import { loadMapStyle } from "@/utils/map-style";
import workerCode from "@/vendor/maplibre-worker";

type Props = {
  areas: MapArea[];
  /** Grid size in degrees (from the API), e.g. 0.1. */
  areaStep: number;
  selectedKey: string | null;
  /** Called when the user taps an area (native action: must be async). */
  onSelect: (key: string | null) => Promise<void>;
  /** Changes when the screen's "show all areas" button is pressed. */
  recenter: number;
  /** The area the viewer shares (from Privacy), or null. */
  myArea: { latitude: number; longitude: number } | null;
  /** Whether the viewer's area is one of the shown areas (3+ people). */
  myAreaShown: boolean;
  /** The viewer's own phone position for the blue dot (never sent anywhere), or null. */
  me: { latitude: number; longitude: number } | null;
  dom?: import("expo/dom").DOMProps;
};

/** Where the map starts when there are no areas yet (Karachi). */
const DEFAULT_CENTER: Leaflet.LatLngTuple = [24.86, 67.01];

/** Space kept clear for the floating cards when zooming to fit: [left/right, top] and [left/right, bottom]. */
const FIT_PADDING_TOP_LEFT: Leaflet.PointTuple = [24, 150];
const FIT_PADDING_BOTTOM_RIGHT: Leaflet.PointTuple = [24, 190];

export default function CarbonMapView({ areas, areaStep, selectedKey, onSelect, recenter, myArea, myAreaShown, me }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const leafletRef = useRef<typeof Leaflet | null>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const layerRef = useRef<Leaflet.LayerGroup | null>(null);
  const [ready, setReady] = useState(false);
  const fittedRef = useRef(false);
  const boundsRef = useRef<Leaflet.LatLngBounds | null>(null);
  const onSelectRef = useRef(onSelect);

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  // Create the map once.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    // Required here, not at the top of the file: effects never run during the
    // server pre-render, so Leaflet only loads in a real browser / web view.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const L = require("leaflet") as typeof Leaflet;
    leafletRef.current = L;
    // No zoom buttons (pinch / scroll / double-tap zoom instead) and no corner
    // credit: the screen shows the map credits in its "How this map works" panel.
    // zoomSnap 0.25 lets the map fit the areas closely instead of jumping whole zoom levels.
    const map = L.map(containerRef.current, {
      zoomControl: false,
      attributionControl: false,
      zoomSnap: 0.25,
      maxBounds: WORLD, // go anywhere, but not past the edge into a second, empty copy of the world
      maxBoundsViscosity: 1, // a firm edge instead of bouncing back
      inertiaMaxSpeed: 800, // a quick flick glides a little instead of flying across the world
      maxZoom: 15, // past this the ~11 km areas stop being useful
    }).setView(DEFAULT_CENTER, 10);
    let removed = false;
    addBackground(L, map, () => removed);
    layerRef.current = L.layerGroup().addTo(map);
    // Tapping empty map clears the selection.
    map.on("click", () => void onSelectRef.current(null));
    mapRef.current = map;
    // The container can get its size after mount (tabs, web view): re-measure.
    const t = setTimeout(() => map.invalidateSize(), 200);
    // Far out, neighbouring labels would pile up, so they shrink to coloured dots.
    const updateLabels = () => map.getContainer().classList.toggle("cm-far", map.getZoom() < LABEL_ZOOM);
    map.on("zoomend", updateLabels);
    limitZoom(map);
    map.on("resize", () => limitZoom(map));
    setReady(true);
    return () => {
      removed = true;
      clearTimeout(t);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Draw (or redraw) everything on top of the map whenever the data or selection changes:
  // one soft circle + value label per area, the viewer's own area, and the blue "you" dot.
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!L || !map || !layer) return;
    layer.clearLayers();

    const half = areaStep / 2;
    // Circle radius in metres: 1° of latitude ≈ 111 km, so a 0.1° area ≈ 11 km wide.
    // 0.4 × 11 km ≈ 4.4 km keeps neighbouring areas' circles from touching.
    const radius = areaStep * 111_000 * 0.4;
    const bounds: Leaflet.LatLngBoundsExpression[] = [];
    const myKey = myArea ? areaKey(myArea) : null;
    const select = (key: string) => (e: Leaflet.LeafletMouseEvent) => {
      L.DomEvent.stopPropagation(e); // don't also trigger the map's "clear" click
      void onSelectRef.current(key);
    };

    for (const a of areas) {
      const key = areaKey(a);
      const selected = key === selectedKey;
      const isMine = key === myKey;
      const center: Leaflet.LatLngTuple = [a.latitude, a.longitude];
      // The area's full square, used only to zoom the map so every area fits.
      bounds.push([
        [a.latitude - half, a.longitude - half],
        [a.latitude + half, a.longitude + half],
      ]);
      const { color } = levelFor(a.averageKgPerPerson);
      const pick = select(key);

      // Soft coloured circle covering the area (not a pin, so it never reads as a person's spot).
      L.circle(center, {
        radius,
        color,
        weight: selected ? 3.5 : 1.5,
        opacity: selected ? 1 : 0.7,
        fillColor: color,
        fillOpacity: selected ? 0.38 : 0.24,
      })
        .on("click", pick)
        .addTo(layer);

      // Label in the middle with the area's estimated average (+ "You" under it on the viewer's own area).
      const value = `${dot(color)}<b style="font-weight:800">${a.averageKgPerPerson}</b><span class="cm-text">&nbsp;kg</span>`;
      L.marker(center, { icon: pill(L, value, { below: isMine ? YOU_CHIP : "", selected }), keyboard: false })
        .on("click", pick)
        .addTo(layer);
    }

    // The viewer's own area while it has fewer than 3 people: a dashed outline
    // with no numbers (showing them could reveal the one other person's emissions).
    if (myArea && myKey && !myAreaShown) {
      const center: Leaflet.LatLngTuple = [myArea.latitude, myArea.longitude];
      bounds.push([
        [myArea.latitude - half, myArea.longitude - half],
        [myArea.latitude + half, myArea.longitude + half],
      ]);
      const selected = myKey === selectedKey;
      L.circle(center, {
        radius,
        color: "#2E7D32",
        weight: selected ? 3 : 2,
        dashArray: "6 6",
        fillColor: "#2E7D32",
        fillOpacity: selected ? 0.14 : 0.06,
      })
        .on("click", select(myKey))
        .addTo(layer);
      L.marker(center, { icon: pill(L, `${dot("#2E7D32")}<span class="cm-text">Your area</span>`, { selected }), keyboard: false })
        .on("click", select(myKey))
        .addTo(layer);
    }

    // "You are here": the phone's own position. It only exists on this phone.
    if (me) {
      const at: Leaflet.LatLngTuple = [me.latitude, me.longitude];
      L.circleMarker(at, { radius: 16, stroke: false, fillColor: "#1E88E5", fillOpacity: 0.18, interactive: false }).addTo(layer);
      L.circleMarker(at, { radius: 7, color: "#FFFFFF", weight: 3, fillColor: "#1E88E5", fillOpacity: 1, interactive: false }).addTo(layer);
    }

    boundsRef.current = bounds.length ? L.latLngBounds(bounds.flat() as Leaflet.LatLngTuple[]) : null;

    // Zoom to show every area the first time data arrives.
    if (!fittedRef.current && boundsRef.current) {
      fitAll(map, boundsRef.current);
      fittedRef.current = true;
    }
  }, [ready, areas, areaStep, selectedKey, myArea, myAreaShown, me]);

  // "Show all areas" button: zoom back out to fit every area.
  useEffect(() => {
    if (recenter > 0 && mapRef.current && boundsRef.current) fitAll(mapRef.current, boundsRef.current, true);
  }, [recenter]);

  // zIndex 0 keeps Leaflet's own layers (z-index 400+) inside this box, so the
  // legend and area cards drawn on top of the map stay visible on web.
  return (
    <>
      <style>{FAR_CSS}</style>
      <div ref={containerRef} style={{ position: "absolute", inset: 0, zIndex: 0, background: "#E8EEE8" }} />
    </>
  );
}

/** Zoom so every area is visible, leaving room for the floating top card and bottom panel. */
function fitAll(map: Leaflet.Map, bounds: Leaflet.LatLngBounds, animate = false) {
  map.fitBounds(bounds, {
    paddingTopLeft: FIT_PADDING_TOP_LEFT,
    paddingBottomRight: FIT_PADDING_BOTTOM_RIGHT,
    maxZoom: 12,
    animate,
  });
}

let workerUrl: string | null = null;

/** Vector background (sharp at any zoom, no tile seams); plain OpenStreetMap tiles if it can't be used. */
async function addBackground(L: typeof Leaflet, map: Leaflet.Map, isRemoved: () => boolean) {
  try {
    const style = await loadMapStyle();
    if (isRemoved()) return;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const maplibre = require("maplibre-gl") as typeof Maplibre;
    // MapLibre's own worker, untouched by the bundler (see scripts/make-map-worker.js).
    workerUrl ??= URL.createObjectURL(new Blob([workerCode], { type: "text/javascript" }));
    maplibre.setWorkerUrl(workerUrl);
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { maplibreGL } = require("@maplibre/maplibre-gl-leaflet") as typeof MaplibreLeaflet;
    maplibreGL({ style, interactive: false }).addTo(map);
  } catch {
    if (isRemoved()) return;
    const base = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 15 }).addTo(map);
    base.getContainer()!.style.filter = "grayscale(0.75) brightness(1.04) contrast(0.92)";
  }
}

/** Zoomed far out: show only each label's coloured dot (with a white ring). */
const FAR_CSS = `
.cm-far .cm-below { display: none !important; }
.cm-far .cm-label { font-size: 0 !important; padding: 2px !important; }
.cm-far .cm-label b, .cm-far .cm-text { display: none; }
.cm-far .cm-dot { margin-right: 0 !important; width: 10px !important; height: 10px !important; }
`;

/** From this zoom in, neighbouring areas are far enough apart to fit their labels. */
const LABEL_ZOOM = 10;
/** The whole map of the world, edge to edge. */
const WORLD: Leaflet.LatLngBoundsLiteral = [
  [-85.05, -180],
  [85.05, 180],
];

/** Zoom out until the world just fills the screen, and no further (past that it's empty space). */
function limitZoom(map: Leaflet.Map) {
  const { x, y } = map.getSize();
  if (!x || !y) return; // not on screen yet
  // The world is 256 px wide and tall at zoom 0 and doubles with every zoom level.
  map.setMinZoom(Math.ceil(Math.log2(Math.max(x, y) / 256) * 4) / 4);
}

/** Small "You" tag shown under the label of the viewer's own area. */
const YOU_CHIP =
  '<span style="margin-top:3px;background:#2E7D32;color:#fff;border-radius:999px;padding:1px 8px;font:700 10px -apple-system,system-ui,sans-serif">You</span>';

/** Colour dot inside a label, matching the legend. */
const dot = (color: string) =>
  `<span class="cm-dot" style="width:8px;height:8px;border-radius:50%;background:${color};margin-right:6px;flex:none"></span>`;

/** A white rounded label centred on a point ("8.3 kg", "Your area"), with an optional tag under it. */
function pill(L: typeof Leaflet, html: string, { below = "", selected = false }: { below?: string; selected?: boolean }) {
  return L.divIcon({
    className: "",
    iconSize: [0, 0],
    html: `<div class="cm-pill" style="position:absolute;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center">
      <div class="cm-label" style="display:flex;align-items:center;white-space:nowrap;background:${selected ? "#1A1A1A" : "#fff"};
        color:${selected ? "#fff" : "#1A1A1A"};border-radius:999px;padding:5px 10px;
        font:500 12px/1 -apple-system,system-ui,sans-serif;box-shadow:0 2px 8px rgba(16,32,16,.18)">${html}</div><span class="cm-below" style="display:flex">${below}</span></div>`,
  });
}
