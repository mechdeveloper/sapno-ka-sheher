// Performance mode (GDD "Performance mode (phones)"): pixel ratio capped at 1.5, crowd 16,
// bloom off when the average frame time is over 25 ms for 3 s, rain halved.
import { W } from './ctx';
import { setPixelCap, bloom } from './renderer';
import { setCrowdSize } from './people';
import { setRainDensity } from './rain';

let perfOn = false;
let bloomForcedOff = false;
let accT = 0, accN = 0, last = 0;

export const isPhone = () => innerWidth < 700 || (navigator.hardwareConcurrency || 8) <= 4;
export const isPerformanceMode = () => perfOn;

export function setPerformanceMode(on: boolean) {
  perfOn = !!on;
  setPixelCap(perfOn ? 1.5 : 1.75);
  setCrowdSize(perfOn ? 16 : 34);
  setRainDensity(perfOn ? .5 : 1);
  bloomForcedOff = false; if (bloom) bloom.enabled = true;
  accT = 0; accN = 0;
}
export function togglePerformanceMode() { setPerformanceMode(!perfOn); return perfOn; }

// call once per frame with the raw frame time in ms
export function samplePerf(ms: number) {
  if (!perfOn || bloomForcedOff || ms > 250) { last = 0; return; }   // ignore tab-switch gaps
  accT += ms; accN++; last += ms;
  if (last >= 3000) {
    if (accT / accN > 25) { bloomForcedOff = true; if (bloom) bloom.enabled = false; }
    accT = 0; accN = 0; last = 0;
  }
}
export const bloomIsOff = () => bloomForcedOff;
