#!/usr/bin/env node
import { callDexmond } from '../../shared/dexmond.mjs';

const demo = process.argv.includes('--demo');
const input = {
  outcomes: [
    { name: 'Yes', price: 0.62, model_probability: 0.69 },
    { name: 'No', price: 0.41, model_probability: 0.31 },
  ],
  historical_forecasts: [
    { prob: 0.8, outcome: 1 },
    { prob: 0.2, outcome: 0 },
  ],
};

const res = await callDexmond('polyclaw', 'analyze', input, { demo });
console.log(JSON.stringify(res.data, null, 2));
