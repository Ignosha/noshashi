import { defineConfig } from "vitest/config";
export default defineConfig({test:{environment:"node",include:["tools/presign-guard/hybrid-passport.test.mjs"]}});
