<script lang="ts">
  import { pack, routeCourse } from "@repo/game";
  import type { CityId } from "@repo/game";
  import { T } from "@threlte/core";
  import { cubeGeometries, cubeMaterials } from "./models.svelte";
  import { LAND_HEIGHT } from "./projection";
  import { CITY_RADIUS, CITY_TOP } from "./routes";
  import { STOCKPILE } from "./stockpile";
  import { along } from "./travel";
  import type { CinemaCubeFlightSpec, CinemaVehicleSpec, Travel } from "./types";
  import Vehicle from "./Vehicle.svelte";

  type Props = {
    vehicles: readonly CinemaVehicleSpec[];
    cubeFlights: readonly CinemaCubeFlightSpec[];
  };

  let { vehicles, cubeFlights }: Props = $props();

  const VEHICLE_SCALE = 3.15;
  const LIFT: Record<Travel, (d: number) => number> = {
    land: () => 0.35,
    sea: () => 0,
    air: (d) => Math.min(12, 3.2 + d * 0.18),
  };

  function resolveVehicle(v: CinemaVehicleSpec) {
    const t = Math.max(0, Math.min(1, v.progress));
    const fromPt = pack.positions[v.from]!;
    const toPt = pack.positions[v.to]!;
    const course =
      v.course !== undefined
        ? v.course
        : v.kind === "air"
          ? null
          : routeCourse(v.from, v.to, v.kind);

    let x: number;
    let z: number;
    let heading: number;
    let distance: number;
    if (course && course.length >= 2) {
      const path = along(course);
      const pt = path.at(t);
      x = pt.x;
      z = pt.z;
      heading = pt.heading;
      distance = path.total;
    } else {
      x = fromPt.x + (toPt.x - fromPt.x) * t;
      z = fromPt.z + (toPt.z - fromPt.z) * t;
      heading = Math.atan2(-(toPt.z - fromPt.z), toPt.x - fromPt.x);
      distance = Math.hypot(toPt.x - fromPt.x, toPt.z - fromPt.z);
    }

    const lift = Math.sin(Math.PI * t) * LIFT[v.kind](distance);
    const bob = v.kind === "sea" ? Math.sin(t * Math.PI * 10) * 0.14 : 0;
    const base = v.kind === "sea" ? CITY_TOP - 0.35 : CITY_TOP;
    const pitch = v.kind === "air" ? Math.cos(Math.PI * t) * 0.36 : 0;
    const roll = v.kind === "sea" ? Math.sin(t * Math.PI * 8) * 0.14 : v.kind === "air" ? Math.sin(t * Math.PI) * 0.16 : 0;
    const fadeEdge = Math.min(1, Math.min(t, 1 - t) / 0.08);
    return {
      position: [x, base + lift + bob, z] as [number, number, number],
      heading,
      pitch,
      roll,
      scale: VEHICLE_SCALE * Math.max(0.01, fadeEdge),
    };
  }

  function pointOf(end: CityId | "pile") {
    if (end === "pile") return { x: STOCKPILE.x, y: LAND_HEIGHT + 1.4, z: STOCKPILE.z };
    const at = pack.positions[end]!;
    return { x: at.x + CITY_RADIUS + 1.15, y: LAND_HEIGHT + 0.55, z: at.z - 0.4 };
  }

  function resolveCube(c: CinemaCubeFlightSpec) {
    const t = Math.max(0, Math.min(1, c.progress));
    const a = pointOf(c.from);
    const b = pointOf(c.to);
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    const arc = c.arc ?? Math.min(18, Math.max(5.5, dist * 0.28));
    const x = a.x + (b.x - a.x) * t;
    const z = a.z + (b.z - a.z) * t;
    const y = a.y + (b.y - a.y) * t + Math.sin(Math.PI * t) * arc;
    const spin = t * Math.PI * (c.lost ? 4.5 : 1.5);
    return {
      position: [x, y, z] as [number, number, number],
      rotation: [spin, spin * 1.2, spin * 0.6] as [number, number, number],
      scale: c.lost ? 1.45 : 1.35,
    };
  }
</script>

{#each vehicles as v (v.id)}
  {#if v.progress > 0.005 && v.progress < 0.995}
    {@const pose = resolveVehicle(v)}
    <T.Group position={pose.position} rotation.y={pose.heading} scale={pose.scale} renderOrder={5}>
      <T.Group rotation.z={pose.pitch} rotation.x={pose.roll}>
        <Vehicle kind={v.kind} color={v.color} />
      </T.Group>
    </T.Group>
  {/if}
{/each}

{#each cubeFlights as c (c.id)}
  {#if c.progress > 0.005 && c.progress < 0.995}
    {@const pose = resolveCube(c)}
    <T.Mesh
      geometry={cubeGeometries.supply}
      material={cubeMaterials.supply}
      position={pose.position}
      rotation={pose.rotation}
      scale={pose.scale}
      castShadow
      dispose={false}
    />
  {/if}
{/each}
