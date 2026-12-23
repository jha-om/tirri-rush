import * as THREE from 'three';
import type { PbrSurfaceMaps } from './pbrMaps';

/** Automotive clearcoat paint (Tirris, DTC Buses, Autos, SUVs, Scooters, Metro Trains). */
export function createAutoPaintMat(
  color: number,
  pbr: PbrSurfaceMaps,
  options?: { roughness?: number; metalness?: number; clearcoat?: number; map?: THREE.Texture | null }
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    map: options?.map ?? null,
    normalMap: pbr.paintNormal,
    normalScale: new THREE.Vector2(0.18, 0.18),
    roughness: options?.roughness ?? 0.3,
    metalness: options?.metalness ?? 0.22,
    clearcoat: options?.clearcoat ?? 0.92,
    clearcoatRoughness: 0.13,
    envMapIntensity: 1.35,
  });
}

/** Reflective automotive / architectural glass catching golden-hour HDRI sun glints. */
export function createGlassMat(
  color: number,
  opacity = 0.62,
  envIntensity = 2.1
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.06,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    reflectivity: 0.95,
    envMapIntensity: envIntensity,
    transparent: opacity < 0.99,
    opacity,
  });
}

/** Brushed steel / chrome / aluminum (Tirri frame, bullbar, Metro pillars, handrails, hubs). */
export function createMetalMat(
  color: number,
  pbr: PbrSurfaceMaps,
  roughness = 0.26,
  metalness = 0.86
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    normalMap: pbr.paintNormal,
    normalScale: new THREE.Vector2(0.15, 0.15),
    roughness,
    metalness,
    envMapIntensity: 1.45,
  });
}

/** Matte rubber, fabric tarp, leather seat, skin, wood or foliage PBR material. */
export function createMattePbrMat(
  color: number,
  pbr: PbrSurfaceMaps,
  kind: 'fabric' | 'rubber' | 'wood' | 'organic' | 'concrete' | 'plaster',
  extra?: THREE.MeshStandardMaterialParameters
): THREE.MeshStandardMaterial {
  const normalMap =
    kind === 'fabric'
      ? pbr.fabricNormal
      : kind === 'concrete'
        ? pbr.concreteNormal
        : kind === 'plaster'
          ? pbr.plasterNormal
          : kind === 'wood'
            ? pbr.plasterNormal
            : null;
  const roughnessMap =
    kind === 'concrete'
      ? pbr.concreteRoughness
      : kind === 'plaster'
        ? pbr.plasterRoughness
        : null;
  const defaultRough =
    kind === 'rubber'
      ? 0.92
      : kind === 'fabric'
        ? 0.88
        : kind === 'wood'
          ? 0.82
          : kind === 'organic'
            ? 0.78
            : 0.92;

  return new THREE.MeshStandardMaterial({
    color,
    normalMap,
    normalScale: normalMap ? new THREE.Vector2(0.55, 0.55) : undefined,
    roughnessMap,
    roughness: roughnessMap ? 1.0 : defaultRough,
    metalness: 0.02,
    envMapIntensity: 0.75,
    ...extra,
  });
}

/** Calibrated HDR Emissive light source (exceeds bloom threshold > 1.0 for realistic subtle halation). */
export function createHdrEmissiveMat(
  color: number,
  intensity = 2.4,
  options?: { side?: THREE.Side; transparent?: boolean; opacity?: number; map?: THREE.Texture | null }
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    map: options?.map ?? null,
    emissive: new THREE.Color(color),
    emissiveIntensity: intensity,
    roughness: 0.2,
    metalness: 0.0,
    side: options?.side ?? THREE.FrontSide,
    transparent: options?.transparent ?? false,
    opacity: options?.opacity ?? 1.0,
  });
}
