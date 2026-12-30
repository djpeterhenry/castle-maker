import Module from 'manifold-3d';
import { makeBuilder } from '../src/solid.js';
export const M3 = await Module(); M3.setup?.();
export const { build, start, finish, carveJob, sweep } = makeBuilder(M3);
