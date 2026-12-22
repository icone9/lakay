import { describe, expect, it } from "vitest";
import { COMMUNITIES, DEPARTMENTS } from "./communities";
import {
  communeShape,
  communeShapes,
  departmentShape,
  departmentShapes,
  busiestDepartment,
  frameFor,
  neighboursOf,
  inView,
  MAP_FRAME,
  MAP_HEIGHT,
  MAP_WIDTH,
  mapView,
  placeAt,
  placeLabels,
  project,
  wholeMap,
} from "./haiti-map";

describe("Haiti map", () => {
  it("draws every commune and department inside the drawing", () => {
    expect(communeShapes.map((s) => s.id)).toEqual(COMMUNITIES.map((c) => c.slug));
    expect(departmentShapes.map((d) => d.name)).toEqual([...DEPARTMENTS]);
    for (const s of communeShapes) {
      expect(s.parts.length).toBeGreaterThan(0);
      expect(s.d.startsWith("M")).toBe(true);
      const [l, t, r, b] = s.box;
      expect(l).toBeGreaterThanOrEqual(0);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThanOrEqual(MAP_WIDTH);
      expect(b).toBeLessThanOrEqual(MAP_HEIGHT);
    }
    for (const d of departmentShapes) {
      expect(d.communes.length).toBeGreaterThan(0);
      expect(d.border).toMatch(/^M/);
    }
    expect(communeShapes.reduce((n, s) => n + s.parts.length, 0)).toBe(143);
  });

  it("puts each commune's own centre inside it, and finds it there", () => {
    const view = wholeMap();
    for (const c of COMMUNITIES) {
      const at = inView(view, project(c.lat, c.lng));
      // The whole country is small: a centre may land on a neighbour, but never in the sea.
      expect(placeAt(communeShapes, view, at.x, at.y)).not.toBeNull();
    }
    const lwes = mapView(departmentShape("Lwès"), communeShape("delmas"));
    const delmas = inView(lwes, communeShape("delmas")!);
    expect(placeAt(communeShapes, lwes, delmas.x, delmas.y)?.id).toBe("delmas");
    // Far out at sea.
    expect(placeAt(communeShapes, view, 2, MAP_HEIGHT - 2)).toBeNull();
  });

  it("fills the frame with a department, and zooms close on a small commune", () => {
    const sid = departmentShape("Sid")!;
    const view = mapView(sid, null);
    const [l, t, r, b] = sid.box;
    const tl = inView(view, { x: l, y: t });
    const br = inView(view, { x: r, y: b });
    expect(tl.x).toBeGreaterThanOrEqual(0);
    expect(br.x).toBeLessThanOrEqual(MAP_FRAME.width);
    expect(tl.y).toBeGreaterThanOrEqual(0);
    expect(br.y).toBeLessThanOrEqual(MAP_FRAME.height);
    expect(view.scale).toBeGreaterThan(1);

    const lwes = departmentShape("Lwès")!;
    expect(mapView(lwes, communeShape("delmas")).scale).toBeGreaterThan(mapView(lwes, null).scale);
    expect(mapView(null, null)).toEqual(wholeMap());
  });

  it("widens the frame to the box it is drawn in", () => {
    expect(frameFor(700, MAP_HEIGHT)).toEqual({ width: (MAP_HEIGHT * 700) / MAP_HEIGHT, height: MAP_HEIGHT });
    expect(frameFor(350, 700).width).toBe(MAP_WIDTH);
    expect(frameFor(0, 0)).toEqual(MAP_FRAME);
  });

  it("writes names inside their own commune, never over another name", () => {
    const lwes = departmentShape("Lwès")!;
    const view = mapView(lwes, null);
    const labels = placeLabels(lwes.communes, view, [6, 5, 4]);
    expect(labels.length).toBeGreaterThan(lwes.communes.length / 2);
    for (const l of labels) {
      expect(placeAt(communeShapes, view, l.x, l.y, 0)?.id).toBe(l.shape.id);
    }
    const boxes = labels.map((l) => {
      const w = Math.max(...l.lines.map((s) => s.length)) * l.size * 0.6;
      const top = l.y - (l.size * 1.15) / 2;
      return { left: l.x - w / 2, right: l.x + w / 2, top, bottom: top + l.lines.length * l.size * 1.15 };
    });
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!, b = boxes[j]!;
        expect(a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top).toBe(false);
      }
  });
});

describe("neighbours", () => {
  it("lists the communes around one, not those far away", () => {
    const around = neighboursOf("delmas").map((s) => s.id);
    expect(around).toEqual(expect.arrayContaining(["port-au-prince", "petion-ville", "tabarre", "cite-soleil"]));
    expect(around).not.toContain("delmas");
    expect(around).not.toContain("cap-haitien");
    expect(neighboursOf("nowhere")).toEqual([]);
  });
});

describe("busiest department", () => {
  it("is where most of the communes are", () => {
    expect(busiestDepartment(["delmas", "carrefour", "cap-haitien"])).toBe("Lwès");
    expect(busiestDepartment(["cap-haitien"])).toBe("Nò");
    expect(busiestDepartment(["nowhere"])).toBeNull();
    expect(busiestDepartment([])).toBeNull();
  });
});
