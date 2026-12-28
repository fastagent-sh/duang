import { defineConfig } from "drizzle-kit";

const url = process.env.DATABASE_URL;

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/**/schema.ts",
  out: "./migrations",
  // Generating SQL needs no database; only `db:migrate` does.
  ...(url ? { dbCredentials: { url } } : {}),
});
