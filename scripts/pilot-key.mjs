/**
 * The evidence signing key, kept on the operator's own computer.
 * The private key is written only in encrypted form. A lost passphrase cannot
 * be recovered: make a new key and give the customer the new fingerprint.
 *
 *   node scripts/pilot-key.mjs NEW_FOLDER
 */
import { createCipheriv, createDecipheriv, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, scryptSync } from "node:crypto";
import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { fingerprint } from "./pilot-verify.mjs";

const SCHEMA = "noshashi.encrypted-signing-key.v1";
const KDF = Object.freeze({N:2 ** 17, r:8, p:1}); // About 128 MB per guess.
const derive = (passphrase, salt) =>
  scryptSync(passphrase.normalize("NFKC"), salt, 32, {...KDF, maxmem:256 * 1024 * 1024});

export function encryptKey(privateKey, passphrase) {
  if (typeof passphrase !== "string" || passphrase.length < 16) throw Error("PASSPHRASE_TOO_SHORT: use at least 16 characters");
  const salt = randomBytes(16), iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", derive(passphrase, salt), iv);
  cipher.setAAD(Buffer.from(SCHEMA));
  const data = Buffer.concat([cipher.update(privateKey.export({type:"pkcs8", format:"der"})), cipher.final()]);
  return {schema:SCHEMA, kdf:"scrypt-N131072-r8-p1", cipher:"aes-256-gcm", salt:salt.toString("base64"),
    iv:iv.toString("base64"), tag:cipher.getAuthTag().toString("base64"), data:data.toString("base64")};
}

export function decryptKey(file, passphrase) {
  try {
    if (file.schema !== SCHEMA || file.kdf !== "scrypt-N131072-r8-p1" || file.cipher !== "aes-256-gcm") throw Error();
    const [salt, iv, tag, data] = ["salt", "iv", "tag", "data"].map(k => Buffer.from(file[k], "base64"));
    const decipher = createDecipheriv("aes-256-gcm", derive(passphrase, salt), iv, {authTagLength:16});
    decipher.setAAD(Buffer.from(SCHEMA)).setAuthTag(tag);
    const key = createPrivateKey({key:Buffer.concat([decipher.update(data), decipher.final()]), format:"der", type:"pkcs8"});
    if (key.asymmetricKeyType !== "ed25519") throw Error();
    return key;
  } catch { throw Error("KEY_NOT_OPENED: wrong passphrase or damaged file"); }
}

/** The repository is public, so key folders and deliveries stay out of any Git folder. */
export function refuseGitFolder(path) {
  let at = resolve(path);
  while (!existsSync(at)) at = dirname(at);
  for (at = realpathSync(at); ; at = dirname(at)) {
    if (existsSync(join(at, ".git"))) throw Error("INSIDE_GIT_FOLDER: choose a folder outside any repository");
    if (dirname(at) === at) return;
  }
}

export function createKeyFolder(folder, passphrase) {
  refuseGitFolder(folder);
  const {privateKey, publicKey} = generateKeyPairSync("ed25519");
  const encrypted = encryptKey(privateKey, passphrase);
  // Prove the file opens before anyone relies on it.
  if (!createPublicKey(decryptKey(encrypted, passphrase)).equals(publicKey)) throw Error("KEY_CHECK_FAILED");
  mkdirSync(folder, {mode:0o700}); // Fails if the folder exists, so no key is overwritten.
  writeFileSync(join(folder, "signing-key.encrypted.json"), JSON.stringify(encrypted, null, 2) + "\n", {flag:"wx", mode:0o600});
  writeFileSync(join(folder, "public-key.pem"), publicKey.export({type:"spki", format:"pem"}), {flag:"wx"});
  return fingerprint(publicKey);
}

/** Reads from the keyboard without showing it. Never accepts an argument or environment variable. */
export function askPassphrase(label, input = process.stdin, output = process.stderr) {
  if (!input.isTTY) throw Error("TERMINAL_REQUIRED: type the passphrase in a terminal");
  output.write(label);
  return new Promise((done, fail) => {
    let text = "";
    const finish = (settle, value) => {
      input.off("data", read).setRawMode(false).pause();
      output.write("\n");
      settle(value);
    };
    const read = chunk => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") return finish(done, text);
        if (char === "\u0003") return finish(fail, Error("CANCELLED"));
        if (char === "\u007f" || char === "\b") text = [...text].slice(0, -1).join("");
        else if (char >= " ") text += char;
      }
    };
    input.setRawMode(true).setEncoding("utf8").on("data", read).resume();
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [folder, extra] = process.argv.slice(2);
    if (!folder || extra) throw Error("Usage: node scripts/pilot-key.mjs NEW_FOLDER");
    refuseGitFolder(folder);
    const passphrase = await askPassphrase("New passphrase (16 characters or more): ");
    if (passphrase !== await askPassphrase("Type it again: ")) throw Error("PASSPHRASES_DIFFER");
    console.log("Key created. Fingerprint to read to the customer:\n" + createKeyFolder(folder, passphrase));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
