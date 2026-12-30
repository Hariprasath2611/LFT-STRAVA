/**
 * Environment-independent unit conversion & formatting utilities.
 * Canonical storage uses SI units (meters, seconds, kilograms) per REC-06 / REC-07.
 */

export const METERS_PER_KM = 1000;
export const METERS_PER_MILE = 1609.344;
export const FEET_PER_METER = 3.28084;
export const LBS_PER_KG = 2.20462262185;

export type DistanceUnit = 'km' | 'mi';
export type ElevationUnit = 'm' | 'ft';
export type MassUnit = 'kg' | 'lb';

export function metersToKilometers(meters: number): number {
  return meters / METERS_PER_KM;
}

export function metersToMiles(meters: number): number {
  return meters / METERS_PER_MILE;
}

export function metersToFeet(meters: number): number {
  return meters * FEET_PER_METER;
}

export function kgToLbs(kg: number): number {
  return kg * LBS_PER_KG;
}

export function lbsToKg(lbs: number): number {
  return lbs / LBS_PER_KG;
}

export function formatDurationSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (n: number): string => String(n).padStart(2, '0');

  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}
