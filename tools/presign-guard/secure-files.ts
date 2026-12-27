import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync } from "node:fs";
import { dirname, isAbsolute } from "node:path";

function absolutePath(value: unknown) {
  if (typeof value !== "string" || !isAbsolute(value)) throw new Error("Local file paths must be absolute");
  return value;
}

export function readConfig(path: string): unknown {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || (stat.mode & 0o022) || (stat.uid !== 0 && stat.uid !== process.getuid?.()) || stat.size > 16_384) {
      throw new Error("Use a regular config file writable only by root or the service user");
    }
    return JSON.parse(readFileSync(fd, "utf8"));
  } finally { closeSync(fd); }
}

export function secret(path: unknown) {
  const fd = openSync(absolutePath(path), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || (stat.mode & 0o077) || stat.nlink !== 1 || (stat.uid !== 0 && stat.uid !== process.getuid?.()) || stat.size > 66) throw new Error("Key files require private permissions and 64 hex characters");
    const value = readFileSync(fd, "utf8").trim();
    if (!/^[a-fA-F0-9]{64}$/.test(value)) throw new Error("Key files require 64 hex characters");
    return Buffer.from(value, "hex");
  } finally { closeSync(fd); }
}

export function privateDatabase(path: unknown, readOnly: boolean, initializeOnly = false) {
  const filename = absolutePath(path);
  const directory = lstatSync(dirname(filename));
  if (!directory.isDirectory() || directory.mode & 0o077 || directory.uid !== process.getuid?.()) {
    throw new Error("Monitor database parent must be a private directory owned by the service user");
  }
  const fd = openSync(filename, (readOnly ? constants.O_RDONLY : constants.O_CREAT | constants.O_RDWR | (initializeOnly ? constants.O_EXCL : 0)) | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.mode & 0o077 || stat.nlink !== 1 || stat.uid !== process.getuid?.()) throw new Error("Monitor database must be a private regular file owned by the service user");
  } finally { closeSync(fd); }
  return filename;
}
