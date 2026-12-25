import { airpark, strip, yard } from './network.js';

// Named geographical regions shared by the Island Map, sidebar, and live HUD.
export const sections = [
  { id: 'red-rock', name: 'Red Rock Dunes', mapX: 120, mapD: -2260, color: '#c98c52', rx: 1480, rd: 620 },
  { id: 'volcano', name: 'Volcano Ridge', mapX: -50, mapD: 1520, color: '#528164', rx: 740, rd: 580 },
  { id: 'emerald', name: 'Emerald Coast', mapX: 480, mapD: 2410, color: '#338878', rx: 1420, rd: 410 },
  { id: 'midtown', name: 'Midtown', mapX: -1830, mapD: -180, color: '#648481', rx: 470, rd: 1860 },
  { id: 'highlands', name: 'Wind Highlands', mapX: 1920, mapD: -520, color: '#8d9b55', rx: 640, rd: 1120 },
  { id: 'airfield', name: 'Saltlake Airfield', mapX: 1420, mapD: 1090, color: '#6d8a86', rx: 420, rd: 560 },
  { id: 'cove', name: 'Palm Cove', mapX: -1060, mapD: -60, color: '#4c9984', rx: 460, rd: 620 },
  { id: 'cape', name: 'Pelican Cape', mapX: 2560, mapD: 760, color: '#789e68', rx: 420, rd: 540 },
];

export function sectionAt(x, d) {
  if (Math.abs(x - airpark[0]) < 240 && d > airpark[1] - 80 && d < airpark[1] + 720) return 'Skyline Airpark';
  if (Math.abs(x - yard[0]) < 165 && Math.abs(d - yard[1]) < 155) return 'Drift Pad';
  if (Math.abs(x - strip[0]) < 240 && d > 520 && d < 1720) return 'Saltlake Airfield';
  if (x < -1420 && d > -1950 && d < 1950) return x < -2180 ? 'West Coast' : 'Midtown';
  if (d < -1650) return 'Red Rock Dunes';
  if (d > 1950) return 'Emerald Coast';
  if (x > -520 && x < 640 && d > 1080) return 'Volcano Ridge';
  if (x > 2180 && d > 200) return 'Pelican Cape';
  if (x > 1180) return 'Wind Highlands';
  if (x < -740 && d > -760 && d < 760) return 'Palm Cove';
  return 'Saltlake Lagoon';
}
