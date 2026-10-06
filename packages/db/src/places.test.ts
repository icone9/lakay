import { describe, expect, it } from "vitest";
import { COMMUNITIES, DEPARTMENTS } from "./communities";
import { communeAt, communeBySlug, searchCommunes } from "./places";

describe("communes", () => {
  it("covers all 140 communes in all 10 departments", () => {
    expect(COMMUNITIES).toHaveLength(140);
    expect(new Set(COMMUNITIES.map((c) => c.department))).toEqual(new Set(DEPARTMENTS));
    expect(new Set(COMMUNITIES.map((c) => c.slug)).size).toBe(140);
  });

  it("keeps the slugs existing users point at", () => {
    for (const slug of ["delmas", "port-au-prince", "petion-ville", "carrefour", "cap-haitien", "les-cayes"]) {
      expect(communeBySlug(slug)).toBeDefined();
    }
  });
});

describe("communeAt", () => {
  it("places town centres in their own commune", () => {
    expect(communeAt({ lat: 19.759, lng: -72.2 }).slug).toBe("cap-haitien");
    // Jérémie's town is on the coast, far from its commune's centre (Bonbon's is closer).
    expect(communeAt({ lat: 18.65, lng: -74.115 }).slug).toBe("jeremie");
    expect(communeAt({ lat: 18.5446, lng: -72.3029 }).slug).toBe("delmas");
    expect(communeAt({ lat: 19.145, lng: -72.013 }).slug).toBe("hinche");
  });
  it("still answers just offshore", () => {
    expect(communeAt({ lat: 18.06, lng: -73.64 }).slug).toBe("ile-a-vache");
  });
});

describe("searchCommunes", () => {
  it("matches Kreyòl and official names without accents", () => {
    expect(searchCommunes("okap").map((c) => c.slug)).toContain("cap-haitien");
    expect(searchCommunes("cap haitien").map((c) => c.slug)).toContain("cap-haitien");
    expect(searchCommunes("petion").map((c) => c.slug)).toContain("petion-ville");
  });
  it("matches a department", () => {
    expect(searchCommunes("grandans")).toHaveLength(12);
  });
});
