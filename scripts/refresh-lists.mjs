import { refresh } from "../packages/assurance/lists.mjs";
const dir = process.env.ASSURANCE_LIST_DIR;
if (!dir) throw Error("Set ASSURANCE_LIST_DIR to a private snapshot directory");
const result = await refresh(dir);
console.log(JSON.stringify(result));
if (Object.values(result).some((v) => v.unavailable)) process.exitCode = 1;
