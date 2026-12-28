import { CAR_IDS, CARS } from '../src/cars/specs.js';
import { carTests } from './physics-suite.js';

for (const id of CAR_IDS) if (CARS[id].class === 'B') carTests(id);
