import { describe, expect, it } from "vitest";
import { mapHtml } from "../components/map/html";
import { MAPLIBRE_VERSION } from "../components/map/maplibre.generated";

describe("map page", () => {
  const html = mapHtml({ center: { lat: 18.55, lng: -72.3 }, zoom: 14, interactive: true });

  it("carries MapLibre inside, and loads no script from elsewhere", () => {
    expect(MAPLIBRE_VERSION).toMatch(/^5\./);
    expect(html).toContain("maplibregl");
    expect(html).not.toMatch(/<script[^>]+src=/);
    expect(html).not.toContain("unpkg.com");
    // Only one closing tag per script we wrote: the inlined library cannot end its own early.
    expect(html.match(/<\/script>/g)).toHaveLength(2);
  });

  it("groups pins and offers the heatmap and outline layers", () => {
    expect(html).toContain("cluster: true");
    expect(html).toContain('"heatmap"');
    expect(html).toContain('"outline"');
  });
});
