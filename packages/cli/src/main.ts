#!/usr/bin/env node
import { nodeIo } from "./node";
import { run } from "./run";

process.exitCode = await run(process.argv.slice(2), nodeIo());
