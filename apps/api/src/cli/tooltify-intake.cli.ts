import { readFile, writeFile } from 'node:fs/promises';
import { PrismaClient } from '@prisma/client';
import { loadIntake, planIntake, applyIntake } from './tooltify-intake/importer';
async function main() {
  const args = process.argv.slice(2),
    value = (key: string) => args[args.indexOf(key) + 1];
  if (!args.includes('--manifest') || !args.includes('--out'))
    throw new Error(
      'Usage: --manifest FILE --out FILE [--apply --plan-hash HASH --database-fingerprint HASH]',
    );
  const input = await loadIntake(JSON.parse(await readFile(value('--manifest'), 'utf8'))),
    db = new PrismaClient();
  try {
    let result;
    if (args.includes('--apply')) {
      if (
        process.env.CONFIRM_TOOLTIFY_INTAKE !== 'YES_I_AM_SURE' ||
        !args.includes('--plan-hash') ||
        !args.includes('--database-fingerprint')
      )
        throw new Error('APPLY_GUARDS_REQUIRED');
      result = await applyIntake(db, input, {
        planHash: value('--plan-hash'),
        databaseFingerprint: value('--database-fingerprint'),
      });
    } else result = await planIntake(db, input);
    await writeFile(value('--out'), JSON.stringify(result, null, 2), { mode: 0o600 });
    console.log(JSON.stringify({ create: result.create, counts: result.counts }));
  } finally {
    await db.$disconnect();
  }
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : 'INTAKE_FAILED');
  process.exitCode = 1;
});
