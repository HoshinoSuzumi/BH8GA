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
      hidden boolean NOT NULL DEFAULT false
    )`);
    for (const [key, href, file] of originals) {
      const translations = {};
      for (const locale of ["zh", "en", "ja"]) {
        const messages = JSON.parse(
          readFileSync(new URL(`../intl/${locale}.json`, import.meta.url), "utf8"),
        );
        const { name, desc } = messages.home.proj[key];
        translations[locale] = { name, desc };
      }
      await client.query(
        "INSERT INTO public.ga_projects(translations,href,icon) VALUES ($1,$2,$3)",
        [translations, href, `/works/${file}`],
      );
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
