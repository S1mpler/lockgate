#!/usr/bin/env node
import { main, nodeIo } from "@forceps/lockgate-cli";

process.exitCode = await main(process.argv.slice(2), nodeIo());
