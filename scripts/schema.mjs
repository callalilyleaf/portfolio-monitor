import Ajv from "ajv";
import standalone from "ajv/dist/standalone/index.js";
import { readFileSync, writeFileSync } from "node:fs";
const schema = JSON.parse(readFileSync("contracts/snapshot.json", "utf8"));
const ajv = new Ajv({ code: { source: true, esm: true } });
writeFileSync(
  "worker/check-snapshot.js",
  standalone(ajv, ajv.compile(schema)).replaceAll(
    'require("ajv/dist/runtime/ucs2length").default',
    "(s=>Array.from(s).length)",
  ),
);
