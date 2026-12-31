// Run with: node --env-file=.env.local scripts/migrate-settings.mjs
import { Client } from "pg";

const client = new Client({
  connectionString: process.env.POSTGRES_URL || process.env.DATABASE_URL,
});

const defaultAtmosphere = {
  snowfall: {
    enabled: true,
    intensity: 1,
    maxAccumulation: 40,
  },
  rain: {
    enabled: false,
    intensity: 1,
    wind: -8,
    ripples: true,
  },
};

await client.connect();
try {
  await client.query("BEGIN");
  await client.query(`
    CREATE TABLE IF NOT EXISTS public.ga_site_settings (
      key text PRIMARY KEY,
      value jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await client.query(
    `
      INSERT INTO public.ga_site_settings (key, value)
      VALUES ('atmosphere', $1::jsonb)
      ON CONFLICT (key) DO NOTHING
    `,
    [JSON.stringify(defaultAtmosphere)],
  );
  await client.query("COMMIT");
  const { rows } = await client.query(
    "SELECT key, value, updated_at FROM public.ga_site_settings WHERE key = 'atmosphere'",
  );
  console.log("ga_site_settings ready:", rows[0]);
} catch (err) {
  await client.query("ROLLBACK");
  throw err;
} finally {
  await client.end();
}
