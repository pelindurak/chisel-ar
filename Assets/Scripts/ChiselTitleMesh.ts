// ChiselTitleMesh.ts — chunky block-letter title meshes for Chisel (logo and "Solved!").
// Owns: the glyph bitmaps (from the design canvas "Block title" component), the letter layout and
//   one MeshBuilder mesh per letter: front, back and cut sides, each face with ink edge bands.
// Pure functions: a new MeshBuilder per letter, no scene access, no runtime state.
//
// Letter mesh: centred on the letter's own centre (so it can hop and wobble about it). +X right, +Y up,
// +Z front (toward the viewer). Grid row 0 is the top. Vertex layout as ChiselBlockMesh:
// position(3), normal(3), texture0(2), color(4); meant for the ChiselAtlasUnlit material (flat tile).

import { TILE_FLAT, tileUV, chiselLog } from "./ChiselSceneContracts";

// Chunky alphabet after References/title-1.png: 2-cube strokes on an 11-row grid. Rows 0-2 ascender.
const X = (rows: string[]): string[] => ["", "", ""].map(() => ".".repeat(rows[0].length)).concat(rows);
const G: { [ch: string]: string[] } = {
  C: [".######", "#######", "##...##", "##.....", "##.....", "##.....", "##.....", "##.....", "##...##", "#######", ".######"],
  S: [".#####", "######", "##....", "##....", "#####.", ".#####", "....##", "....##", "....##", "######", "#####."],
  P: ["#####.", "######", "##..##", "##..##", "##..##", "######", "#####.", "##....", "##....", "##....", "##...."],
  h: ["##....", "##....", "##....", "#####.", "######", "##..##", "##..##", "##..##", "##..##", "##..##", "##..##"],
  d: ["....##", "....##", "....##", ".#####", "######", "##..##", "##..##", "##..##", "##..##", "######", ".#####"],
  i: ["##", "##", "..", "##", "##", "##", "##", "##", "##", "##", "##"],
  l: ["##", "##", "##", "##", "##", "##", "##", "##", "##", "##", "##"],
  "!": ["##", "##", "##", "##", "##", "##", "##", "##", "..", "##", "##"],
  s: X([".#####", "######", "##....", "######", "######", "....##", "######", "#####."]),
  e: X([".####.", "######", "##..##", "######", "######", "##....", "######", ".#####"]),
  o: X([".####.", "######", "##..##", "##..##", "##..##", "##..##", "######", ".####."]),
  a: X(["#####.", "######", "....##", ".#####", "######", "##..##", "######", ".#####"]),
  u: X(["##..##", "##..##", "##..##", "##..##", "##..##", "##..##", "######", ".#####"]),
  n: X(["#####.", "######", "##..##", "##..##", "##..##", "##..##", "##..##", "##..##"]),
  v: X(["##..##", "##..##", "##..##", "##..##", "##..##", ".####.", ".####.", "..##.."]),
  r: X(["##.###", "######", "###...", "##....", "##....", "##....", "##....", "##...."]),
  t: [".##...", ".##...", ".##...", "######", "######", ".##...", ".##...", ".##...", ".##...", ".#####", "..####"],
  " ": ["...", "...", "...", "...", "...", "...", "...", "...", "...", "...", "..."],
};

export const TITLE_PALETTE: vec4[] = [
  "#FF6B57", // tomato
  "#F59A5B", // clay
  "#FFC93C", // sun
  "#5ED47A", // leaf
  "#4FB3FF", // sky
  "#A98BFF", // grape
  "#FF8FC7", // pink
].map(hexColor);

export const TITLE_MARBLE = hexColor("#FFF1D6");
export const TITLE_INK = hexColor("#1E2036");

export function hexColor(hex: string): vec4 {
  const n = parseInt(hex.slice(1), 16);
  return new vec4(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1);
}

/** t > 0 blends toward white, t < 0 toward ink (as the canvas component's side shading). */
function shadeColor(c: vec4, t: number): vec4 {
  const k = Math.abs(t);
  const to = t > 0 ? new vec4(1, 1, 1, 1) : TITLE_INK;
  return new vec4(c.x + (to.x - c.x) * k, c.y + (to.y - c.y) * k, c.z + (to.z - c.z) * k, c.w);
}

export type TitleColorMode = "marble" | "single" | "rainbow";

export interface TitleOpts {
  cellCm: number;
  depthCubes: number;
  colorMode: TitleColorMode;
  color: vec4; // for "single"
  inkColor: vec4;
  kern: number; // empty cells between letters
  tallL: number; // extra rows on top of each l (0 = off)
  outline?: boolean; // ink edge bands (default on); off for the logo on the glasses, where ink is see-through
  edgeColor?: "ink" | "letter"; // edge bands in inkColor (default) or in each letter's own colour (shows on Specs)
}

export interface TitleLetter {
  ch: string;
  index: number; // among drawn letters (spaces skipped)
  rows: string[]; // the glyph bitmap the mesh was built from (row 0 = top)
  mesh: RenderMesh | null;
  centre: vec3; // letter centre, in title space (title centred on 0,0)
  widthCm: number;
  heightCm: number;
}

export interface TitleLayout {
  letters: TitleLetter[];
  widthCm: number;
  heightCm: number;
}

/** Emits rectangles split into an inset fill and ink edge bands (all coplanar, no overlap). */
class QuadBatch {
  verts: number[] = [];
  indices: number[] = [];
  count = 0;
  private u: number;
  private v: number;

  constructor() {
    const uv = tileUV(TILE_FLAT);
    this.u = (uv.u0 + uv.u1) / 2;
    this.v = (uv.v0 + uv.v1) / 2;
  }

  /** Quad o + a*U + b*V for a in [a0,a1], b in [b0,b1]. U x V must point along the face normal n. */
  private quad(o: vec3, U: vec3, V: vec3, n: vec3, a0: number, a1: number, b0: number, b1: number, c: vec4): void {
    if (a1 - a0 <= 1e-6 || b1 - b0 <= 1e-6) return;
    const corners: [number, number][] = [
      [a0, b0],
      [a1, b0],
      [a1, b1],
      [a0, b1],
    ];
    for (const [a, b] of corners) {
      const p = o.add(U.uniformScale(a)).add(V.uniformScale(b));
      this.verts.push(p.x, p.y, p.z, n.x, n.y, n.z, this.u, this.v, c.x, c.y, c.z, c.w);
    }
    const i = this.count;
    this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
    this.count += 4;
  }

  /** A face rectangle with ink bands on the flagged edges: [bottom (b=0), right (a=1), top (b=1), left (a=0)]. */
  rect(o: vec3, U: vec3, V: vec3, fill: vec4, ink: vec4, inkCm: number, edges: boolean[]): void {
    const n = U.cross(V).normalize();
    const ia = Math.min(0.45, inkCm / U.length);
    const ib = Math.min(0.45, inkCm / V.length);
    const bot = edges[0] ? ib : 0;
    const top = edges[2] ? 1 - ib : 1;
    const lft = edges[3] ? ia : 0;
    const rgt = edges[1] ? 1 - ia : 1;
    this.quad(o, U, V, n, lft, rgt, bot, top, fill);
    if (edges[0]) this.quad(o, U, V, n, 0, 1, 0, bot, ink);
    if (edges[2]) this.quad(o, U, V, n, 0, 1, top, 1, ink);
    if (edges[3]) this.quad(o, U, V, n, 0, lft, bot, top, ink);
    if (edges[1]) this.quad(o, U, V, n, rgt, 1, bot, top, ink);
  }

  build(label: string): RenderMesh | null {
    if (this.count === 0) return null;
    if (this.count > 65532) {
      chiselLog("title_mesh_overflow", { letter: label, verts: this.count });
      return null;
    }
    const builder = new MeshBuilder([
      { name: "position", components: 3 },
      { name: "normal", components: 3, normalized: true },
      { name: "texture0", components: 2 },
      { name: "color", components: 4 },
    ]);
    builder.topology = MeshTopology.Triangles;
    builder.indexType = MeshIndexType.UInt16;
    builder.appendVerticesInterleaved(this.verts);
    builder.appendIndices(this.indices);
    if (!builder.isValid()) {
      chiselLog("title_mesh_invalid", { letter: label, verts: this.count });
      return null;
    }
    builder.updateMesh();
    return builder.getMesh();
  }
}

function glyphFor(ch: string): string[] {
  return G[ch] || G[ch.toUpperCase()] || G[ch.toLowerCase()] || G[" "];
}

/** One letter's mesh, centred on the letter. rows[0] is the top row. */
function buildLetterMesh(rows: string[], ch: string, side: vec4, front: vec4, o: TitleOpts): RenderMesh | null {
  const c = o.cellCm;
  const D = o.depthCubes * c;
  const h = rows.length;
  const w = rows[0].length;
  const has = (x: number, y: number): boolean => y >= 0 && y < h && x >= 0 && x < w && rows[y].charAt(x) === "#";
  // Cell (x, y) spans X [x*c, (x+1)*c], Y [-(y+1)*c, -y*c]; shifted so the letter is centred.
  const ox = (-w * c) / 2;
  const oy = (h * c) / 2;
  const P = (x: number, y: number, z: number): vec3 => new vec3(ox + x * c, oy - y * c, z);
  const ink = o.edgeColor === "letter" ? side : o.inkColor;
  const bw = o.outline === false ? 0 : Math.max(0.05, c * 0.16); // 0: band quads are skipped
  const all = [true, true, true, true];
  const back = shadeColor(side, -0.35);
  const q = new QuadBatch();

  // Front and back: horizontal runs whose top/bottom neighbours match, so bands follow the outline.
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; ) {
      if (!has(x, y)) {
        x++;
        continue;
      }
      const n = !has(x, y - 1);
      const s = !has(x, y + 1);
      let x2 = x;
      while (has(x2 + 1, y) && !has(x2 + 1, y - 1) === n && !has(x2 + 1, y + 1) === s) x2++;
      const len = (x2 - x + 1) * c;
      const e = !has(x2 + 1, y);
      const wst = !has(x - 1, y);
      q.rect(P(x, y + 1, D / 2), new vec3(len, 0, 0), new vec3(0, c, 0), front, ink, bw, [s, e, n, wst]);
      q.rect(P(x2 + 1, y + 1, -D / 2), new vec3(-len, 0, 0), new vec3(0, c, 0), back, ink, bw, [s, wst, n, e]);
      x = x2 + 1;
    }
  }
  // Right (+X) and left (-X) sides: vertical runs along exposed edges.
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; ) {
      if (!(has(x, y) && !has(x + 1, y))) {
        y++;
        continue;
      }
      let y2 = y;
      while (has(x, y2 + 1) && !has(x + 1, y2 + 1)) y2++;
      q.rect(P(x + 1, y2 + 1, D / 2), new vec3(0, 0, -D), new vec3(0, (y2 - y + 1) * c, 0), shadeColor(side, -0.28), ink, bw, all);
      y = y2 + 1;
    }
    for (let y = 0; y < h; ) {
      if (!(has(x, y) && !has(x - 1, y))) {
        y++;
        continue;
      }
      let y2 = y;
      while (has(x, y2 + 1) && !has(x - 1, y2 + 1)) y2++;
      q.rect(P(x, y2 + 1, -D / 2), new vec3(0, 0, D), new vec3(0, (y2 - y + 1) * c, 0), shadeColor(side, -0.12), ink, bw, all);
      y = y2 + 1;
    }
  }
  // Top (+Y) and bottom (-Y) sides: horizontal runs along exposed edges.
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; ) {
      if (!(has(x, y) && !has(x, y - 1))) {
        x++;
        continue;
      }
      let x2 = x;
      while (has(x2 + 1, y) && !has(x2 + 1, y - 1)) x2++;
      q.rect(P(x, y, D / 2), new vec3((x2 - x + 1) * c, 0, 0), new vec3(0, 0, -D), shadeColor(side, 0.32), ink, bw, all);
      x = x2 + 1;
    }
    for (let x = 0; x < w; ) {
      if (!(has(x, y) && !has(x, y + 1))) {
        x++;
        continue;
      }
      let x2 = x;
      while (has(x2 + 1, y) && !has(x2 + 1, y + 1)) x2++;
      q.rect(P(x, y + 1, -D / 2), new vec3((x2 - x + 1) * c, 0, 0), new vec3(0, 0, D), shadeColor(side, -0.45), ink, bw, all);
      x = x2 + 1;
    }
  }
  return q.build(ch);
}

/**
 * A flat glow around one letter's front outline, centred like the letter mesh, in the plane just behind its front face.
 * A vertex grid (a quarter cube apart) around the glyph: each vertex is `color` scaled by how close it is to the
 * outline (full at the edge, 0 at glowCm out, eased), so the vertex colours give a smooth falloff. Meant for an
 * additive material, where the colour's brightness is the glow's strength. Cells inside the letter are skipped.
 */
export function buildGlowMesh(rows: string[], cellCm: number, depthCubes: number, glowCm: number, color: vec4): RenderMesh | null {
  const c = cellCm;
  const h = rows.length;
  const w = rows[0].length;
  const has = (x: number, y: number): boolean => y >= 0 && y < h && x >= 0 && x < w && rows[y].charAt(x) === "#";
  const s = c / 4;
  const pad = Math.ceil(glowCm / s);
  const nx = w * 4 + 2 * pad;
  const ny = h * 4 + 2 * pad;
  const ox = (-w * c) / 2; // letter's left edge
  const oy = (h * c) / 2; // letter's top edge
  const z = (depthCubes * c) / 2 - 0.02;
  const uv = tileUV(TILE_FLAT);
  const u = (uv.u0 + uv.u1) / 2;
  const v = (uv.v0 + uv.v1) / 2;

  // Distance from a point to the glyph (0 inside), in cm. Only cubes within the glow's reach can matter.
  const reach = Math.ceil(glowCm / c) + 1;
  const dist = (px: number, py: number): number => {
    let best = Infinity;
    const cx = Math.floor((px - ox) / c);
    const cy = Math.floor((oy - py) / c);
    for (let y = Math.max(0, cy - reach); y <= Math.min(h - 1, cy + reach); y++) {
      for (let x = Math.max(0, cx - reach); x <= Math.min(w - 1, cx + reach); x++) {
        if (!has(x, y)) continue;
        const x0 = ox + x * c;
        const y1 = oy - y * c;
        const dx = Math.max(x0 - px, 0, px - (x0 + c));
        const dy = Math.max(y1 - c - py, 0, py - y1);
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < best) best = d;
      }
    }
    return best;
  };

  const verts: number[] = [];
  const level: number[] = [];
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const px = ox + (i - pad) * s;
      const py = oy - (j - pad) * s;
      const d = dist(px, py);
      const k = d <= 0 ? 1 : Math.max(0, 1 - d / glowCm);
      const f = k * k; // eased falloff
      level.push(d <= 0 ? -1 : f);
      verts.push(px, py, z, 0, 0, 1, u, v, color.x * f, color.y * f, color.z * f, 1);
    }
  }
  const indices: number[] = [];
  const at = (i: number, j: number): number => j * (nx + 1) + i;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = at(i, j + 1); // bottom-left
      const b = at(i + 1, j + 1);
      const cc = at(i + 1, j);
      const d = at(i, j);
      const ls = [level[a], level[b], level[cc], level[d]];
      if (ls.every((l) => l < 0)) continue; // inside the letter
      if (ls.every((l) => l <= 0)) continue; // no glow here
      indices.push(a, b, cc, a, cc, d);
    }
  }
  if (indices.length === 0) return null;
  const builder = new MeshBuilder([
    { name: "position", components: 3 },
    { name: "normal", components: 3, normalized: true },
    { name: "texture0", components: 2 },
    { name: "color", components: 4 },
  ]);
  builder.topology = MeshTopology.Triangles;
  builder.indexType = MeshIndexType.UInt16;
  builder.appendVerticesInterleaved(verts);
  builder.appendIndices(indices);
  if (!builder.isValid()) {
    chiselLog("title_glow_invalid", { verts: verts.length / 12 });
    return null;
  }
  builder.updateMesh();
  return builder.getMesh();
}

/** Lay out and build every letter of `text`. Spaces leave a gap and produce no letter. */
export function buildTitle(text: string, o: TitleOpts): TitleLayout {
  const c = o.cellCm;
  interface Placed {
    ch: string;
    g: string[];
    x: number;
    top: number;
    index: number;
  }
  const placed: Placed[] = [];
  let x0 = 0;
  let li = 0;
  for (let k = 0; k < text.length; k++) {
    const ch = text.charAt(k);
    let g = glyphFor(ch);
    let top = 0;
    if (ch === "l" && o.tallL > 0) {
      const extra: string[] = [];
      for (let r = 0; r < o.tallL; r++) extra.push("##");
      g = extra.concat(g);
      top = -o.tallL;
    }
    const w = g[0].length;
    if (ch === " ") {
      x0 += w + o.kern;
      continue;
    }
    placed.push({ ch: ch, g: g, x: x0, top: top, index: li++ });
    x0 += w + o.kern;
  }
  let minY = 0;
  let maxY = 11;
  for (const p of placed) {
    minY = Math.min(minY, p.top);
    maxY = Math.max(maxY, p.top + p.g.length);
  }
  const W = Math.max(1, x0 - o.kern) * c;
  const H = (maxY - minY) * c;

  const letters: TitleLetter[] = placed.map((p) => {
    const side = o.colorMode === "single" ? o.color : TITLE_PALETTE[p.index % TITLE_PALETTE.length];
    const front = o.colorMode === "marble" ? TITLE_MARBLE : side;
    const w = p.g[0].length * c;
    const h = p.g.length * c;
    const cx = p.x * c + w / 2 - W / 2;
    const cy = H / 2 - (p.top - minY) * c - h / 2;
    return {
      ch: p.ch,
      index: p.index,
      rows: p.g,
      mesh: buildLetterMesh(p.g, p.ch, side, front, o),
      centre: new vec3(cx, cy, 0),
      widthCm: w,
      heightCm: h,
    };
  });
  return { letters: letters, widthCm: W, heightCm: H };
}
