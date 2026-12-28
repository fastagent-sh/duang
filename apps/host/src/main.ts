import { fileURLToPath } from "node:url";
import { errorFields, type ReportFailure } from "@duang-ai/server";
import { startHost } from "./host";
import { ConfigurationError, hostSettings } from "./settings";

/** One JSON line per failure, on stderr, with only the facts the server chose to give. */
const report: ReportFailure = (event, fields = {}) => {
  console.error(JSON.stringify({ event, ...fields }));
};

let settings: ReturnType<typeof hostSettings>;
try {
  settings = hostSettings(process.env);
} catch (error) {
  if (!(error instanceof ConfigurationError)) throw error;
  console.error(error.message);
  process.exit(1);
}

// The bundle is built with its migrations beside it.
const migrationsFolder = fileURLToPath(
  new URL("./migrations", import.meta.url),
);

const host = await startHost(settings, {
  migrationsFolder,
  report,
}).catch((error: unknown) => {
  // The key wrapper names the setting it refused and never its value.
  const message =
    error instanceof Error && error.message.startsWith("CREDENTIAL_KEYS")
      ? error.message
      : "duang could not start";
  console.error(message);
  report("host_start_failed", errorFields(error));
  process.exit(1);
});
console.log(JSON.stringify({ event: "listening", port: host.port }));

for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.once(signal, () => {
    host.close().then(
      () => process.exit(0),
      (error: unknown) => {
        report("host_close_failed", errorFields(error));
        process.exit(1);
      },
    );
  });
