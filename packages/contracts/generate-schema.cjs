const { mkdirSync, writeFileSync } = require('node:fs');
const { z } = require('zod');
const { syntheticEventSchema } = require('./dist');
mkdirSync('schemas', { recursive: true });
writeFileSync('schemas/synthetic-requested.v1.json', JSON.stringify({
  $id: 'https://maestro.invalid/contracts/synthetic-requested.v1.json',
  ...z.toJSONSchema(syntheticEventSchema),
}, null, 2) + '\n');
