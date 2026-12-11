import { execFile, execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { get } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { start } from "./server.ts";

const hybrid = "X25519MLKEM768";
const opensslVersion = execFileSync("openssl", ["version"], { encoding: "utf8" });
const cliSupportsHybrid = /^OpenSSL 3\.[5-9]\.|^OpenSSL [4-9]\./.test(opensslVersion);
let dir, server, cert, certPath, port;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "protect-tls-"));
  const key = join(dir, "key.pem");
  certPath = join(dir, "cert.pem");
  execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
    "-nodes", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost",
    "-days", "1", "-keyout", key, "-out", certPath], { stdio: "ignore" });
  cert = readFileSync(certPath);
  const path = join(dir, "guard.json");
  writeFileSync(path, JSON.stringify({
    listen: { host: "127.0.0.1", port: 0 },
    tls: { cert: certPath, key, mode: "hybrid-required" },
    policy: new URL("./policy.example.json", import.meta.url).pathname,
    auditLog: join(dir, "audit.jsonl"),
    check: { enabled: true },
  }));
  server = start(path);
  await once(server, "listening");
  port = server.address().port;
});

afterAll(async () => {
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  if (dir) rmSync(dir, { recursive: true, force: true });
});

function health(ecdhCurve, version = "TLSv1.3") {
  return new Promise((resolve, reject) => {
    const req = get({ hostname: "127.0.0.1", servername: "localhost", port, path: "/healthz",
      ca: cert, agent: false, ecdhCurve, minVersion: version, maxVersion: version }, res => {
      const protocol = res.socket.getProtocol();
      res.resume();
      res.once("end", () => resolve({ protocol, status: res.statusCode }));
    });
    req.setTimeout(2_000, () => req.destroy(new Error("TLS test timeout")));
    req.once("error", reject);
  });
}

it("allows a trusted Node client that offers only the hybrid group", async () => {
  await expect(health(hybrid)).resolves.toEqual({ protocol: "TLSv1.3", status: 200 });
});

it("rejects classical-only TLS and protocols older than 1.3", async () => {
  await expect(health("X25519:P-256")).rejects.toThrow(/handshake failure/i);
  await expect(health("P-256", "TLSv1.2")).rejects.toThrow(/protocol version/i);
});

it.skipIf(!cliSupportsHybrid)("reports the negotiated group in a compatible OpenSSL CLI", async () => {
  const { stdout, stderr } = await new Promise((resolve, reject) => {
    const child = execFile("openssl", ["s_client", "-brief", "-ign_eof",
      "-connect", `127.0.0.1:${port}`, "-servername", "localhost", "-CAfile", certPath,
      "-verify_hostname", "localhost", "-verify_return_error", "-tls1_3", "-groups", hybrid], { timeout: 3_000 },
    (error, stdout, stderr) => error ? reject(error) : resolve({ stdout, stderr }));
    child.stdin.end("GET /healthz HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n");
  });
  expect(stderr).toMatch(/Verification: OK/);
  expect(stderr).toMatch(/X25519MLKEM768/i);
  expect(stdout).toMatch(/HTTP\/1\.1 200/);
});
