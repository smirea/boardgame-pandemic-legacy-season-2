<script lang="ts">
  import { pack } from "@repo/game";
  import { T, useTask, useThrelte } from "@threlte/core";
  import { HTML } from "@threlte/extras";
  import { onDestroy } from "svelte";
  import { AdditiveBlending, Color, DoubleSide, ShaderMaterial } from "three";
  import type { Mesh } from "three";
  import { cubeGeometries, cubeMaterials } from "./models.svelte";
  import { LAND_HEIGHT } from "./projection";
  import type { BoardExplosionKind, BoardExplosionSpec } from "./types";

  type Props = { spec: BoardExplosionSpec };
  let { spec }: Props = $props();

  const { camera, invalidate } = useThrelte();

  const at = $derived(pack.positions[spec.city]!);
  const p = $derived(Math.min(1, Math.max(0, spec.progress)));
  const active = $derived(p > 0.002 && p < 0.998);

  const PALETTE: Record<
    BoardExplosionKind,
    { core: string; hot: string; rim: string; smoke: string; scale: number }
  > = {
    crater: { core: "#ff6a2b", hot: "#fff3c4", rim: "#cf3d1e", smoke: "#241914", scale: 1.35 },
    plague: { core: "#93b236", hot: "#e5f6a8", rim: "#5b7914", smoke: "#1a2410", scale: 1.15 },
    shatter: { core: "#e6a632", hot: "#fff4d1", rim: "#c8361f", smoke: "#2c1e12", scale: 0.9 },
    hollow: { core: "#b24234", hot: "#f5c2a8", rim: "#68263b", smoke: "#141016", scale: 1.05 },
  };
  const colors = $derived(PALETTE[spec.kind]);

  // Deterministic 22-shard ballistic burst scaled cleanly to Season 2 board units.
  const shards = $derived.by(() => {
    const seed = spec.seed ?? spec.city.length * 19 + 7;
    const list: { angle: number; reach: number; up: number; size: number; spin: number }[] = [];
    for (let i = 0; i < 22; i++) {
      const h1 = Math.abs(Math.sin((seed + i * 12.9898) * 78.233)) % 1;
      const h2 = Math.abs(Math.sin((seed + i * 45.164) * 37.719)) % 1;
      const h3 = Math.abs(Math.sin((seed + i * 91.7) * 19.19)) % 1;
      list.push({
        angle: (i / 22) * Math.PI * 2 + (h1 - 0.5) * 0.34,
        reach: (4.2 + h2 * 8.5) * colors.scale,
        up: (4.5 + h3 * 9.5) * colors.scale,
        size: 0.45 + h1 * 0.65,
        spin: (h3 - 0.5) * 12,
      });
    }
    return list;
  });

  const smokeMat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: {
      uProgress: { value: 0 },
      uCoreColor: { value: new Color() },
      uSmokeColor: { value: new Color() },
      uSeed: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uProgress;
      uniform vec3 uCoreColor;
      uniform vec3 uSmokeColor;
      uniform float uSeed;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float t = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          t += noise(p) * a;
          p = p * 2.05 + 13.7;
          a *= 0.5;
        }
        return t;
      }

      void main() {
        vec2 centered = (vUv - vec2(0.5, 0.35)) * vec2(1.15, 1.05);
        float d = length(centered);
        float turb = fbm(vec2(vUv.x * 4.5 + uSeed, vUv.y * 4.2 - uProgress * 2.6));
        float radius = mix(0.14, 0.48, smoothstep(0.0, 0.62, uProgress));
        float cloud = smoothstep(radius, radius * 0.24, d + (turb - 0.5) * 0.24);
        float heat = smoothstep(0.58, 0.02, uProgress) * smoothstep(0.35, 0.0, d);
        float fade = smoothstep(0.0, 0.07, uProgress) * smoothstep(1.0, 0.42, uProgress);
        vec3 col = mix(uSmokeColor, uCoreColor, heat * 0.94);
        gl_FragColor = vec4(col, cloud * fade * 0.9);
      }
    `,
  });

  onDestroy(() => smokeMat.dispose());

  let smokeMesh = $state<Mesh>();

  $effect(() => {
    smokeMat.uniforms.uProgress!.value = p;
    smokeMat.uniforms.uCoreColor!.value.set(colors.core);
    smokeMat.uniforms.uSmokeColor!.value.set(colors.smoke);
    smokeMat.uniforms.uSeed!.value = spec.seed ?? 3.1;
    if (smokeMesh && active && camera.current) {
      smokeMesh.quaternion.copy(camera.current.quaternion);
    }
    invalidate();
  });

  useTask(
    () => {
      if (smokeMesh && active && camera.current) {
        smokeMesh.quaternion.copy(camera.current.quaternion);
      }
    },
    { autoInvalidate: false },
  );

  const flashScale = $derived((1.0 + Math.pow(Math.min(1, p * 2.4), 0.55) * 5.2) * colors.scale);
  const flashOpacity = $derived(Math.max(0, 1 - Math.pow(Math.min(1, p * 2.1), 1.45)));
  const lightIntensity = $derived(
    Math.max(0, Math.sin(Math.min(1, p * 2.6) * Math.PI) * 32 * colors.scale * (1 - p * 0.65)),
  );

  const ring1Radius = $derived((1.4 + Math.pow(Math.min(1, p * 1.45), 0.55) * 14.5) * colors.scale);
  const ring1Opacity = $derived(Math.max(0, (1 - Math.min(1, p * 1.35)) * 0.95));

  const ring2Phase = $derived(Math.max(0, (p - 0.09) / 0.91));
  const ring2Radius = $derived((1.1 + Math.pow(ring2Phase, 0.6) * 20.5) * colors.scale);
  const ring2Opacity = $derived(ring2Phase > 0 ? Math.max(0, (1 - ring2Phase) * 0.72) : 0);

  const smokeY = $derived(1.2 + p * 12.5 * colors.scale);
  const smokeScale = $derived((10.5 + Math.pow(p, 0.6) * 15.5) * colors.scale);
</script>

{#if active}
  <T.Group position={[at.x, LAND_HEIGHT + 0.3, at.z]} renderOrder={6}>
    {#if lightIntensity > 0.2}
      <T.PointLight
        position={[0, 5.2, 0]}
        color={colors.core}
        intensity={lightIntensity}
        distance={58}
        decay={1.4}
      />
    {/if}

    {#if flashOpacity > 0.01}
      <T.Mesh position={[0, 1.8, 0]} scale={flashScale}>
        <T.SphereGeometry args={[1, 20, 16]} />
        <T.MeshBasicMaterial
          color={colors.hot}
          transparent
          opacity={flashOpacity * 0.95}
          blending={AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </T.Mesh>
      <T.Mesh position={[0, 1.8, 0]} scale={flashScale * 1.65}>
        <T.SphereGeometry args={[1, 20, 16]} />
        <T.MeshBasicMaterial
          color={colors.core}
          transparent
          opacity={flashOpacity * 0.58}
          blending={AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </T.Mesh>
    {/if}

    {#if ring1Opacity > 0.01}
      <T.Mesh position={[0, 0.35, 0]} rotation.x={-Math.PI / 2}>
        <T.RingGeometry args={[Math.max(0.2, ring1Radius - 1.3), ring1Radius, 48]} />
        <T.MeshBasicMaterial
          color={colors.core}
          transparent
          opacity={ring1Opacity}
          blending={AdditiveBlending}
          side={DoubleSide}
          depthWrite={false}
          toneMapped={false}
        />
      </T.Mesh>
    {/if}

    {#if ring2Opacity > 0.01}
      <T.Mesh position={[0, 0.28, 0]} rotation.x={-Math.PI / 2}>
        <T.RingGeometry args={[Math.max(0.2, ring2Radius - 0.95), ring2Radius, 48]} />
        <T.MeshBasicMaterial
          color={colors.rim}
          transparent
          opacity={ring2Opacity}
          blending={AdditiveBlending}
          side={DoubleSide}
          depthWrite={false}
          toneMapped={false}
        />
      </T.Mesh>
    {/if}

    {#each shards as s, idx (idx)}
      {@const sx = Math.cos(s.angle) * s.reach * Math.pow(p, 0.72)}
      {@const sz = Math.sin(s.angle) * s.reach * Math.pow(p, 0.72)}
      {@const sy = Math.max(0.2, s.up * p * (1 - p * 0.85) * 3.1)}
      {@const sc = s.size * Math.max(0, 1 - p * p)}
      {#if sc > 0.03}
        {#if spec.kind === "shatter"}
          <T.Mesh
            geometry={cubeGeometries.supply}
            material={cubeMaterials.supply}
            position={[sx, sy, sz]}
            rotation={[s.spin * p, s.spin * p * 1.3, 0]}
            scale={sc * 0.9}
            dispose={false}
          />
        {:else if spec.kind === "plague"}
          <T.Mesh
            geometry={cubeGeometries.plague}
            material={cubeMaterials.plague}
            position={[sx, sy, sz]}
            rotation={[s.spin * p, s.spin * p * 1.1, s.spin * p * 0.7]}
            scale={sc * 0.95}
            dispose={false}
          />
        {:else}
          <T.Mesh
            position={[sx, sy, sz]}
            rotation={[s.spin * p, s.spin * p * 1.2, 0]}
            scale={sc}
          >
            <T.BoxGeometry args={[0.55, 0.55, 0.55]} />
            <T.MeshBasicMaterial
              color={idx % 3 === 0 ? colors.hot : colors.core}
              transparent
              opacity={Math.max(0, 1 - p * 1.1)}
              blending={AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </T.Mesh>
        {/if}
      {/if}
    {/each}

    {#if spec.kind !== "shatter"}
      <T.Mesh
        bind:ref={smokeMesh}
        position={[0, smokeY, 0]}
        scale={[smokeScale, smokeScale, 1]}
        renderOrder={7}
      >
        <T.PlaneGeometry args={[1, 1]} />
        <T is={smokeMat} />
      </T.Mesh>
    {/if}

    {#if spec.label && p < 0.85}
      <HTML position={[0, 3.2 + p * 5.2, 0]} center pointerEvents="none" zIndexRange={[25, 20]}>
        <span
          class="blast-label"
          data-kind={spec.kind}
          style:opacity={Math.min(1, p * 8) * Math.max(0, (0.85 - p) / 0.35)}
        >
          {spec.label}
        </span>
      </HTML>
    {/if}
  </T.Group>
{/if}

<style>
  .blast-label {
    display: inline-block;
    padding: 0.14rem 0.5rem;
    font-family: var(--font-ui);
    font-size: 1.55rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    white-space: nowrap;
    color: #fff6e6;
    background: rgb(26 14 10 / 0.86);
    border: 1.5px solid #cf5b3e;
    box-shadow: 0 4px 18px rgb(0 0 0 / 0.65);
  }

  .blast-label[data-kind="plague"] {
    border-color: #93b236;
    color: #eaf7b8;
  }

  .blast-label[data-kind="shatter"] {
    background: transparent;
    border: none;
    box-shadow: none;
    color: #d8331c;
    font-size: 2.1rem;
    text-shadow:
      0 0 4px #fff1dc,
      1px 1px 0 #fff1dc,
      -1px -1px 0 #fff1dc,
      0 0.14em 0.32em rgb(0 0 0 / 0.65);
  }
</style>
