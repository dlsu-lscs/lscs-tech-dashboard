// Creates the first officer year and division head. Everything after that happens in the app.
// npm run setup -w @lscs/api -- --email a@dlsu.edu.ph --name "Full Name" --year "41st LSCS" \
//   --from 2026-10-01 --to 2027-09-30 --term "Term 2,2027-01-04,2027-04-10"
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { connect } from './client.ts';
import * as t from './schema.ts';

const { values } = parseArgs({
  options: {
    email: { type: 'string' },
    name: { type: 'string' },
    year: { type: 'string' },
    from: { type: 'string' },
    to: { type: 'string' },
    term: { type: 'string', multiple: true },
  },
});
const input = z
  .object({
    email: z.email().toLowerCase().endsWith('@dlsu.edu.ph'),
    name: z.string().min(1),
    year: z.string().min(1),
    from: z.iso.date(),
    to: z.iso.date(),
    term: z
      .array(
        z
          .string()
          .transform((v) => v.split(','))
          .pipe(z.tuple([z.string(), z.iso.date(), z.iso.date()])),
      )
      .min(1),
  })
  .parse(values);

if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL.');
const { db, pool } = connect(process.env.DATABASE_URL);
await db.transaction(async (tx) => {
  if (await tx.query.officerYears.findFirst()) {
    throw new Error('There is already an officer year. Add the next one in the app.');
  }
  const [year] = await tx
    .insert(t.officerYears)
    .values({ name: input.year, startsOn: input.from, endsOn: input.to })
    .returning();
  const [person] = await tx
    .insert(t.people)
    .values({ email: input.email, fullName: input.name })
    .returning();
  if (!year || !person) throw new Error('Nothing was created.');
  await tx.insert(t.terms).values(
    input.term.map(([name, startsOn, endsOn]) => ({
      officerYearId: year.id,
      name,
      startsOn,
      endsOn,
    })),
  );
  await tx
    .insert(t.roleGrants)
    .values({ personId: person.id, officerYearId: year.id, role: 'division_head' });
});
await pool.end();
console.log(`${input.year} is set up, and ${input.email} is the division head.`);
