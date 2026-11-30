/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { groundCity, nearestGround, pack } from "@repo/game";
import type { CityId, RegionId } from "@repo/game";
import { DEFAULT_TILT, fitBoard, screenOf } from "@stefan.inc/boardgame-engine/three";
import { DISC_REACH, layoutLabels } from "./labels";
import { FRAME } from "./projection";
import type { BoardBounds, BoardPoint } from "./projection";
import {
  placeReconBoxes,
  RECON_AREAS,
  reconBoxRem,
  reconPlanScale,
} from "./reconLayout";
import type { ReconArea, ReconRect } from "./reconLayout";
import { STOCKPILE, STOCKPILE_REACH } from "./stockpile";
import type { Covered } from "./types";

const FOV = 30;
const REM = 19.2;
const CLEARANCE = 4;
const MARKER_REACH = 3.5;

const cityId = (id: string) => id as CityId;
const regionId = (id: string) => id as RegionId;
const regions = (...ids: string[]) => ids.map(regionId);
const cityPos = (id: string) => pack.positions[cityId(id)]!;

function pointDistance(point: BoardPoint, rect: ReconRect) {
  const dx = Math.max(0, Math.abs(point.x - rect.x) - rect.width / 2);
  const dz = Math.max(0, Math.abs(point.z - rect.z) - rect.depth / 2);
  return Math.hypot(dx, dz);
}

function rectsOverlap(a: ReconRect, b: ReconRect) {
  return Math.abs(a.x - b.x) * 2 < a.width + b.width && Math.abs(a.z - b.z) * 2 < a.depth + b.depth;
}

function inArea(rect: ReconRect, area: ReconArea) {
  return (
    rect.x >= area.minX && rect.x <= area.maxX && rect.z >= area.minZ && rect.z <= area.maxZ
  );
}

function makePanels(vpWidth: number, vpHeight: number, fourPlayer = false): {
  width: number;
  height: number;
  covered: Covered[];
} {
  const width = vpWidth;
  const height = vpHeight - 3 * REM;
  const covered: Covered[] = [
    { x: 13, y: 13, width: 223, height: 325 },
    { x: 13, y: height - 268, width: 223, height: 255 },
    { x: width - 236, y: height - 190, width: 223, height: 178 },
    { x: 250, y: height - 223, width: width - 500, height: 223 },
  ];
  if (fourPlayer) {
    covered.push(
      { x: width - 236, y: 13, width: 223, height: 260 },
      { x: (width - 502) / 2, y: 11, width: 502, height: 76 },
    );
  } else {
    covered.push({ x: width - 515, y: 11, width: 502, height: 76 });
  }
  return { width, height, covered };
}

function layoutScenario(
  revealedRegions: RegionId[],
  routes: string[],
  viewport: { width: number; height: number; fourPlayer?: boolean },
  revealsOverride?: Partial<Record<string, CityId[]>>,
) {
  const revealed = new Set(revealedRegions);
  const visibleCities = pack.cities.filter((city) => revealed.has(city.region));
  const revealedCityIds = new Set(visibleCities.map((city) => city.id));
  const points = visibleCities.map((city) => pack.positions[city.id]!);
  const explored: BoardBounds = {
    minX: Math.min(Math.min(...points.map((point) => point.x)) - MARKER_REACH, STOCKPILE.x - STOCKPILE_REACH.x),
    maxX: Math.max(Math.max(...points.map((point) => point.x)) + MARKER_REACH, STOCKPILE.x + STOCKPILE_REACH.x),
    minZ: Math.min(Math.min(...points.map((point) => point.z)) - MARKER_REACH, STOCKPILE.z - STOCKPILE_REACH.north),
    maxZ: Math.max(Math.max(...points.map((point) => point.z)) + MARKER_REACH, STOCKPILE.z + STOCKPILE_REACH.south),
  };

  const { width, height, covered } = makePanels(
    viewport.width,
    viewport.height,
    viewport.fourPlayer,
  );
  const aspect = width / height;
  const fit = fitBoard(explored, aspect, FOV, DEFAULT_TILT, {
    bounds: explored,
    left: 0.02,
    right: 0.02,
    top: 0.08,
    bottom: 0.11,
  });
  const onScreen = screenOf(fit, aspect, FOV);
  const unitsPerPixel = (2 * fit.distance * Math.tan((FOV * Math.PI) / 360)) / height;
  const planScale = reconPlanScale(unitsPerPixel, REM);

  const inView = (rect: ReconRect) => {
    const centre = onScreen(rect);
    const boxW = rect.width / unitsPerPixel;
    const boxH = rect.depth / unitsPerPixel;
    const left = centre.x * width - boxW / 2 - CLEARANCE;
    const top = centre.y * height - boxH / 2 - CLEARANCE;
    const right = left + boxW + CLEARANCE * 2;
    const bottom = top + boxH + CLEARANCE * 2;
    return (
      left >= 0 &&
      top >= 0 &&
      right <= width &&
      bottom <= height &&
      covered.every(
        (panel) =>
          right <= panel.x ||
          left >= panel.x + panel.width ||
          bottom <= panel.y ||
          top >= panel.y + panel.height,
      )
    );
  };

  const pieces: BoardPoint[] = visibleCities.map((city) => pack.positions[city.id]!);
  for (const x of [-STOCKPILE_REACH.x, 0, STOCKPILE_REACH.x])
    for (const z of [-STOCKPILE_REACH.north, 0, STOCKPILE_REACH.south])
      pieces.push({ x: STOCKPILE.x + x, z: STOCKPILE.z + z });

  const labels = layoutLabels(
    visibleCities.map((city) => ({
      id: city.id,
      width: city.name.length * 1.35 + (city.port ? 2.4 : 0),
      at: pack.positions[city.id]!,
    })),
  );
  const print = visibleCities.flatMap((city) => {
    const at = pack.positions[city.id]!;
    const placement = labels.get(city.id);
    if (!placement) return [];
    const half = (city.name.length * 1.35 + (city.port ? 2.4 : 0)) / 2;
    return [-half, 0, half].map((dx) => ({ x: at.x + placement.x + dx, z: at.z + placement.z }));
  });

  const boxes = routes.map((routeId) => {
    const def = pack.reconRoutes.find((route) => route.id === routeId)!;
    const name =
      routeId === "middle-east"
        ? "Middle East and South Asia"
        : routeId.startsWith("hidden:plan-")
          ? `The Plan · ${def.color}`
          : routeId;
    const boxRem = reconBoxRem({ unique: def.unique, name });
    const reveals = revealsOverride?.[routeId] ?? [];
    const toward = reveals.length
      ? {
          x: reveals.reduce((sum, id) => sum + pack.positions[id]!.x, 0) / reveals.length,
          z: reveals.reduce((sum, id) => sum + pack.positions[id]!.z, 0) / reveals.length,
        }
      : null;
    return {
      route: routeId,
      from: pack.positions[def.city]!,
      toward,
      size: {
        width: boxRem.width * REM * planScale * unitsPerPixel,
        depth: boxRem.height * REM * planScale * unitsPerPixel,
      },
    };
  });

  const fallbackRem = reconBoxRem({ unique: false, name: "" });
  const rects = placeReconBoxes(
    boxes,
    { pieces, print },
    {
      width: fallbackRem.width * REM * planScale * unitsPerPixel,
      depth: fallbackRem.height * REM * planScale * unitsPerPixel,
    },
    inView,
  );

  const isFog = (point: BoardPoint) => {
    const city = groundCity(nearestGround(point));
    return city === null || !revealedCityIds.has(city);
  };

  return { rects, visibleCities, pieces, inView, isFog };
}

function assertCleanLayout(
  result: ReturnType<typeof layoutScenario>,
  routes: string[],
  options: { requireInView?: boolean; requireFogCenter?: string[] } = {},
) {
  const { requireInView = true, requireFogCenter = [] } = options;
  const placed: [string, ReconRect][] = [];
  for (const route of routes) {
    const rect = result.rects.get(route);
    expect(rect).toBeDefined();
    const areas = RECON_AREAS[route]!;
    expect(areas.some((area) => inArea(rect!, area))).toBe(true);
    expect(rect!.x - rect!.width / 2).toBeGreaterThanOrEqual(FRAME.minX);
    expect(rect!.x + rect!.width / 2).toBeLessThanOrEqual(FRAME.maxX);
    expect(rect!.z - rect!.depth / 2).toBeGreaterThanOrEqual(FRAME.minZ);
    expect(rect!.z + rect!.depth / 2).toBeLessThanOrEqual(FRAME.maxZ);
    if (requireInView) expect(result.inView(rect!)).toBe(true);
    for (const piece of result.pieces) {
      expect(pointDistance(piece, rect!)).toBeGreaterThanOrEqual(DISC_REACH);
    }
    if (requireFogCenter.includes(route)) {
      expect(result.isFog(rect!)).toBe(true);
    }
    for (const [, other] of placed) {
      expect(rectsOverlap(rect!, other)).toBe(false);
    }
    placed.push([route, rect!]);
  }
}

describe("recon box placement uses per-route fog and water areas", () => {
  test("every recon route in the content pack has curated general areas inside the chart frame", () => {
    for (const route of pack.reconRoutes) {
      const areas = RECON_AREAS[route.id];
      expect(areas).toBeDefined();
      expect(areas!.length).toBeGreaterThan(0);
      for (const area of areas!) {
        expect(area.anchor.x).toBeGreaterThanOrEqual(area.minX);
        expect(area.anchor.x).toBeLessThanOrEqual(area.maxX);
        expect(area.anchor.z).toBeGreaterThanOrEqual(area.minZ);
        expect(area.anchor.z).toBeLessThanOrEqual(area.maxZ);
        expect(area.minX).toBeGreaterThanOrEqual(FRAME.minX);
        expect(area.maxX).toBeLessThanOrEqual(FRAME.maxX);
        expect(area.minZ).toBeGreaterThanOrEqual(FRAME.minZ);
        expect(area.maxZ).toBeLessThanOrEqual(FRAME.maxZ);
      }
    }
  });

  test("all five starting recon routes fit simultaneously in Month 1 clear of cities and each other", () => {
    const routes = ["north-america", "south-america", "europe", "africa", "middle-east"];
    for (const viewport of [
      { width: 1440, height: 900, fourPlayer: false },
      { width: 1759, height: 1089, fourPlayer: false },
      { width: 1440, height: 900, fourPlayer: true },
    ]) {
      const result = layoutScenario(regions("atlantic"), routes, viewport);
      assertCleanLayout(result, routes, {
        requireFogCenter: ["north-america", "south-america", "africa", "middle-east"],
      });
    }
  });

  test("East Asia recon out of Kolkata stays visible in fog even when Kolkata is the easternmost city", () => {
    const midGameRegions = regions(
      "atlantic",
      "north-america",
      "south-america",
      "europe",
      "africa",
      "middle-east",
      "eastern-pacific",
      "indian-ocean",
    );
    for (const revealed of [regions("atlantic", "middle-east"), midGameRegions]) {
      for (const viewport of [
        { width: 1440, height: 900, fourPlayer: false },
        { width: 1759, height: 1089, fourPlayer: false },
      ]) {
        const result = layoutScenario(revealed, ["hidden:east-asia"], viewport);
        assertCleanLayout(result, ["hidden:east-asia"], {
          requireFogCenter: ["hidden:east-asia"],
        });
      }
    }
  });

  test("Coral Sea recon out of Jakarta lands in the southern fog clear of East Asian cities", () => {
    const octoberRegions = regions(
      "atlantic",
      "north-america",
      "south-america",
      "europe",
      "africa",
      "middle-east",
      "eastern-pacific",
      "indian-ocean",
      "east-asia",
    );
    for (const viewport of [
      { width: 1759, height: 1089, fourPlayer: false },
      { width: 1440, height: 900, fourPlayer: false },
      { width: 1440, height: 900, fourPlayer: true },
    ]) {
      const result = layoutScenario(octoberRegions, ["coral-sea"], viewport, {
        "coral-sea": [cityId("haven-coral-sea")],
      });
      assertCleanLayout(result, ["coral-sea"], { requireFogCenter: ["coral-sea"] });
      // Must stay south of Jakarta's latitude (over Australian/Coral Sea/Indian Ocean fog), never north over Manila.
      expect(result.rects.get("coral-sea")!.z).toBeGreaterThan(cityPos("jakarta").z);
    }
  });

  test("New Zealand recon out of Coralhold stays out of East Asia even when door 19 reveals both Wellington and Lake Baikal", () => {
    const coralSeaRegions = regions(
      "atlantic",
      "north-america",
      "south-america",
      "europe",
      "africa",
      "middle-east",
      "eastern-pacific",
      "indian-ocean",
      "east-asia",
      "coral-sea",
    );
    for (const viewport of [
      { width: 1759, height: 1089, fourPlayer: false },
      { width: 1440, height: 900, fourPlayer: false },
    ]) {
      const result = layoutScenario(coralSeaRegions, ["new-zealand"], viewport, {
        "new-zealand": [cityId("wellington"), cityId("lake-baikal")],
      });
      assertCleanLayout(result, ["new-zealand"]);
      const rect = result.rects.get("new-zealand")!;
      // Must never land on Manila or Ho Chi Minh City.
      expect(pointDistance(cityPos("manila"), rect)).toBeGreaterThanOrEqual(DISC_REACH * 2);
      expect(pointDistance(cityPos("ho-chi-minh-city"), rect)).toBeGreaterThanOrEqual(
        DISC_REACH * 2,
      );
    }
  });

  test("all four Shanghai Plan recons fan out simultaneously into fog and ocean clear of cities and each other", () => {
    const lateRegions = regions(
      "atlantic",
      "north-america",
      "south-america",
      "europe",
      "africa",
      "middle-east",
      "eastern-pacific",
      "indian-ocean",
      "east-asia",
      "coral-sea",
      "new-zealand",
    );
    const planRoutes = [
      "hidden:plan-red",
      "hidden:plan-black",
      "hidden:plan-yellow",
      "hidden:plan-blue",
    ];
    for (const viewport of [
      { width: 1759, height: 1089, fourPlayer: false },
      { width: 1440, height: 900, fourPlayer: false },
      { width: 1759, height: 1089, fourPlayer: true },
      { width: 1440, height: 900, fourPlayer: true },
    ]) {
      const result = layoutScenario(lateRegions, planRoutes, viewport);
      assertCleanLayout(result, planRoutes);
    }
  });

  test("a box stays clear of clickable city discs in its fog area even when every in-view slot is covered by panels", () => {
    const octoberRegions = regions(
      "atlantic",
      "north-america",
      "south-america",
      "europe",
      "africa",
      "middle-east",
      "eastern-pacific",
      "indian-ocean",
      "east-asia",
    );
    const visibleCities = pack.cities.filter((city) => octoberRegions.includes(city.region));
    const pieces = visibleCities.map((city) => pack.positions[city.id]!);
    const rects = placeReconBoxes(
      [
        {
          route: "coral-sea",
          from: cityPos("jakarta"),
          toward: cityPos("haven-coral-sea"),
          size: { width: 22.5, depth: 11.2 },
        },
      ],
      { pieces, print: [] },
      { width: 22.5, depth: 11.2 },
      () => false,
    );
    const rect = rects.get("coral-sea")!;
    expect(RECON_AREAS["coral-sea"]!.some((area) => inArea(rect, area))).toBe(true);
    for (const piece of pieces) {
      expect(pointDistance(piece, rect)).toBeGreaterThanOrEqual(DISC_REACH);
    }
  });
});
