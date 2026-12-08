import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    ".next/**",
    ".module15_scope_stage/**",
    "coverage/**",
    "crm-module15-transfer/**",
    "dify-v1.20.0/**",
    "installers/**",
    "next-env.d.ts",
  ]),
]);


