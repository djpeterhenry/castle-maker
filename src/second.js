// The second wooden castle: a courtyard over a ground floor, a terrace, a tall tower, ledges with stairs, working doors and cannons.
// At full size it is the size of the real one. Doors are real mm, so their openings are given as mm / 1.1.
import { FULL } from './layout.js';
export const second = () => ({
  v: 1, name: "Carl's Second Castle", style: { finish: 'smooth', slope: false, scale: FULL, seed: 7, bottom: true },
  parts: [
    { id: 'court', kind: 'tower', name: 'Courtyard', x: 0, y: 0, base: 0, nx: 9, ny: 6, overhang: 0, deck: 23.8, hatch: null },
    { id: 'hall', kind: 'tower', name: 'Hall and terrace', x: 0, y: 30, base: 0, nx: 9, ny: 4, overhang: 0, deck: 42.2, hatch: null },
    { id: 'tower', kind: 'tower', name: 'Tower', x: 30, y: 30, base: 'hall', nx: 4, ny: 4, overhang: 0, deck: 72, hatch: 'E' },
    { id: 'back', kind: 'tower', name: 'Back ledge', x: 0, y: 48, base: 0, nx: 11, ny: 3, overhang: 0, deck: 19.5, bare: true, hatch: null },
    { id: 'east', kind: 'tower', name: 'East ledge', x: 48, y: 18, base: 0, nx: 3, ny: 8, overhang: 0, deck: 19.5, bare: true, hatch: null },
  ],
  features: [
    { id: 'd1', kind: 'opening', name: 'Front door', host: 'court', side: 'S', u: 4.2, z: 0, w: 12.2, h: 11.3, arch: false, door: 'swing', hinge: -1 },
    { id: 'd2', kind: 'opening', name: 'Tower door', host: 'tower', side: 'W', u: 0, z: 'deck', w: 11.9, h: 11.9, arch: false, door: 'swing', hinge: -1 },
    { id: 'd3', kind: 'opening', name: 'Flip-up panel', host: 'back', side: 'N', u: -16.6, z: 0, w: 23.8, h: 13.7, arch: false, door: 'flip' },
    { id: 's1', kind: 'stairs', name: 'Outer stairs', host: 'east', side: 'S', u: 1.6, w: 12, way: 0, steep: .95 },
    { id: 's2', kind: 'stairs', name: 'Terrace stairs', host: 'hall', side: 'N', u: -19.4, w: 12, way: -1, steep: 1 },
    { id: 's3', kind: 'stairs', name: 'Stairs down, front', host: 'court', side: 'S', u: -12.9, w: 8, way: 1, steep: 1.3, down: true },
    { id: 's4', kind: 'stairs', name: 'Stairs down, back', host: 'court', side: 'N', u: 10.3, w: 8, way: -1, steep: 1.3, down: true },
    { id: 'c1', kind: 'cannon', name: 'Tower cannon', host: 'tower', side: 'N', u: 0, z: 4.3, r: 1.5 },
    { id: 'c2', kind: 'cannon', name: 'West cannon', host: 'hall', side: 'W', u: -4.6, z: 27.5, r: 1.7 },
    { id: 'w1', kind: 'opening', name: 'West window', host: 'hall', side: 'W', u: 5, z: 27.5, w: 5.5, h: 5.8, arch: false },
    { id: 'w2', kind: 'opening', name: 'East window', host: 'hall', side: 'E', u: 1.6, z: 32.7, w: 7.3, h: 5.5, arch: false },
    { id: 'w3', kind: 'opening', name: 'Tower window', host: 'tower', side: 'S', u: .5, z: 8.7, w: 6.5, h: 5.4, arch: false },
    { id: 'o1', kind: 'opening', name: 'Courtyard doorway', host: 'hall', side: 'S', u: -7.3, z: 'deck', w: 7.8, h: 13.3, arch: false },
    { id: 'o2', kind: 'opening', name: 'Ledge doorway', host: 'hall', side: 'N', u: 8.9, z: 'deck', w: 9, h: 12.7, arch: false },
    { id: 'o3', kind: 'opening', name: 'West doorway', host: 'court', side: 'W', u: -9.3, z: 0, w: 8, h: 12, arch: false },
    { id: 'o4', kind: 'opening', name: 'North doorway', host: 'back', side: 'N', u: 12.7, z: 0, w: 8.5, h: 12, arch: false },
    { id: 'o5', kind: 'opening', name: 'East doorway', host: 'east', side: 'E', u: -15.1, z: 0, w: 8.4, h: 10.7, arch: false },
    { id: 'i1', kind: 'opening', name: 'Inner door', host: 'hall', side: 'S', u: 19, z: 0, w: 5.5, h: 12, arch: false },
    { id: 'i2', kind: 'opening', name: 'Inner door', host: 'hall', side: 'N', u: -10, z: 0, w: 8, h: 11, arch: false },
    { id: 'i3', kind: 'opening', name: 'Inner door', host: 'hall', side: 'N', u: 17.5, z: 0, w: 8, h: 11, arch: false },
    { id: 'i5', kind: 'opening', name: 'Inner door', host: 'back', side: 'S', u: 25.6, z: 0, w: 6, h: 11, arch: false },
    { id: 'i4', kind: 'opening', name: 'Inner door', host: 'court', side: 'E', u: 9, z: 0, w: 7, h: 11, arch: false },
  ],
});
