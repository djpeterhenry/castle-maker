// The idealized version of the wooden castle, as a parts list
import { FULL } from './layout.js';
export const original = () => ({
  v: 1, name: "Carl's First Castle", style: { finish: 'smooth', slope: false, scale: FULL, seed: 7 },
  parts: [
    { id: 'gate', kind: 'tower', name: 'Gate block', x: 3.6, y: 3.6, base: 0, nx: 7, ny: 7, overhang: 3.6, deck: 36.8, hatch: null },
    { id: 'tower', kind: 'tower', name: 'Tower', x: -5.2, y: 27.2, base: 0, nx: 5, ny: 5, overhang: 5, deck: 62, hatch: 'N' },
    { id: 'house', kind: 'house', name: 'House', x: 36, y: 12, base: 0, w: 23.2, d: 15.2, height: 74, ridge: 'x', floor: 'deck', hatch: 'E' },
    { id: 'lean', kind: 'leanto', name: 'Lean-to', host: 'house', side: 'N', u: 0, w: 23.2, d: 7.2, h: 32.2 },
  ],
  features: [
    { id: 'f1', kind: 'opening', name: 'Gate', host: 'gate', side: 'W', u: -4.2, z: 0, w: 8.5, h: 16.75, arch: true },
    { id: 'f2', kind: 'opening', name: 'Deck door', host: 'house', side: 'W', u: 0, z: 'deck', w: 8, h: 10, arch: false },
    { id: 'f3', kind: 'opening', name: 'Side window', host: 'house', side: 'S', u: 1.6, z: 42, w: 7.6, h: 6.4, arch: false },
    { id: 'f4', kind: 'opening', name: 'End window', host: 'house', side: 'E', u: 0, z: 42, w: 4.4, h: 4.4, arch: false },
    { id: 'f5', kind: 'opening', name: 'Inner door', host: 'house', side: 'W', u: 0, z: 0, w: 6.2, h: 8.5, arch: false },
    { id: 'f6', kind: 'opening', name: 'Small opening', host: 'tower', side: 'S', u: -1.4, z: 0, w: 3.2, h: 4, arch: false },
    { id: 'f7', kind: 'opening', name: 'Small opening', host: 'lean', side: 'N', u: -8, z: 0, w: 8, h: 4.8, arch: false },
    { id: 'f8', kind: 'ladder', name: 'Ladder', host: 'tower', side: 'S', u: 6 },
  ],
});
