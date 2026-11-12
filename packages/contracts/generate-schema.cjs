const { mkdirSync, writeFileSync } = require('node:fs');
const { z } = require('zod');
const { syntheticEventSchema, entitlementSnapshotSchema, collaborationGrantSchema, realtyMilestoneEventSchema } = require('./dist');
mkdirSync('schemas', { recursive: true });
writeFileSync('schemas/synthetic-requested.v1.json', JSON.stringify({
  $id: 'https://maestro.invalid/contracts/synthetic-requested.v1.json',
  ...z.toJSONSchema(syntheticEventSchema),
}, null, 2) + '\n');
for (const [name, schema] of [
  ['entitlements.v1', entitlementSnapshotSchema],
  ['collaboration-grant.v1', collaborationGrantSchema],
  ['realty-transaction-milestone-recorded.v1', realtyMilestoneEventSchema],
]) {
  writeFileSync('schemas/' + name + '.json', JSON.stringify({
    $id: 'https://maestro.invalid/contracts/' + name + '.json',
    ...z.toJSONSchema(schema),
  }, null, 2) + '\n');
}
