#!/usr/bin/env node
/**
 * Checks outreach/contacts.csv against the sourcing rules in SKILL.md.
 *
 *   node .claude/skills/institutional-outreach/check.mjs
 *
 * Errors fail the run; warnings are printed for a person to look at. It
 * cannot tell whether an address is real. It catches the ways a list goes
 * wrong: guessed or broker-sourced addresses, inboxes that must never get
 * a sales email, and rows that lost their source.
 */
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const file = resolve(root, "outreach/contacts.csv");

import { checkContacts } from "./contacts.mjs";
const {errors,warnings,rows} = checkContacts(readFileSync(file,"utf8"));
for (const w of warnings) console.warn(`warn  ${w}`);
for (const e of errors) console.error(`error ${e}`);
const emails = rows.filter(r => r.email).length;
console.log(`${rows.length} institutions, ${emails} with a published email: ${errors.length} error(s), ${warnings.length} warning(s)`);
process.exit(errors.length ? 1 : 0);
