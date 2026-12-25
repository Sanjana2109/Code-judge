import { createDb, loadConfig } from '@codejudge/shared';
import { problems } from './problems.ts';
import { seed } from './seed.ts';

const db = createDb(loadConfig().DATABASE_URL, console.error);
try {
  await seed(db, problems);
  console.log(`Seeded ${problems.length} problems`);
} finally {
  await db.end();
}
