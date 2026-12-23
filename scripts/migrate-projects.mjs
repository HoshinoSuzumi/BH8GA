// Run with node --env-file=.env.local scripts/migrate-projects.mjs
import { readFileSync } from "node:fs";
import { Client } from "pg";

const client = new Client({
  connectionString: process.env.POSTGRES_URL || process.env.DATABASE_URL,
});
const originals = [
  ["chronoframe", "https://chronoframe.bh8.ga/", "chronoframe_icon.png"],
  ["ctfever", "https://c5r.app/", "ctfever_icon.png"],
  ["hamset", "https://ham-dev.c5r.app/", "hamset_icon.svg"],
];
await client.connect();
try {
  await client.query("BEGIN");
  const { rows } = await client.query("SELECT to_regclass('public.ga_projects') AS existing");
  // Never restore works an administrator deliberately deleted.
  if (!rows[0].existing) {
    await client.query(`CREATE TABLE public.ga_projects (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      translations jsonb NOT NULL,
      href text NOT NULL,
      icon text NOT NULL,
      hidden boolean NOT NULL DEFAULT false,
      sort_order integer NOT NULL DEFAULT 0
    )`);
    for (const [index, [key, href, file]] of originals.entries()) {
      const translations = {};
      for (const locale of ["zh", "en", "ja"]) {
        const messages = JSON.parse(
          readFileSync(new URL(`../intl/${locale}.json`, import.meta.url), "utf8"),
        );
        const { name, desc } = messages.home.proj[key];
        translations[locale] = { name, desc };
      }
      await client.query(
        "INSERT INTO public.ga_projects(translations,href,icon,sort_order) VALUES ($1,$2,$3,$4)",
        [translations, href, `/works/${file}`, index + 1],
      );
    }
  } else {
    const { rows: colRows } = await client.query(
      `SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'ga_projects' AND column_name = 'sort_order'`,
    );
    if (!colRows.length) {
      await client.query(
        "ALTER TABLE public.ga_projects ADD COLUMN sort_order integer NOT NULL DEFAULT 0",
      );
      await client.query(`WITH ranked AS (
        SELECT id, row_number() OVER (ORDER BY id ASC)::integer AS pos
        FROM public.ga_projects
      )
      UPDATE public.ga_projects AS p
      SET sort_order = r.pos
      FROM ranked AS r
      WHERE p.id = r.id`);
    }
  }
  await client.query("COMMIT");
  console.log(
    "ga_projects ready",
    (await client.query("SELECT count(*) FROM public.ga_projects")).rows[0],
  );
} catch (err) {
  await client.query("ROLLBACK");
  throw err;
} finally {
  await client.end();
}
