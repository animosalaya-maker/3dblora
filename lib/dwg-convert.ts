import { execFile } from "node:child_process";
import { access, mkdtemp, readFile, rm, writeFile, chown } from "node:fs/promises";
import { constants } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * DWG → DXF through GNU LibreDWG's dwg2dxf, built into the production image. (Writing DWG is left out:
 * LibreDWG's writer is experimental and lost objects in tests; DXF export is what AutoCAD gets.)
 * The converters parse untrusted files, so each run gets: its own temporary folder, no shell, a time limit,
 * memory/CPU/file-size limits through prlimit when available, and an unprivileged user when the server runs as root.
 */
export const DWG_LIMITS = { inputBytes: 40 * 1024 * 1024, outputBytes: 120 * 1024 * 1024, timeoutMs: 60_000 } as const;
const TOOLS_DIR = process.env.DWG_TOOLS_DIR || "/usr/local/bin";
const CONVERT_UID = Number(process.env.DWG_CONVERT_UID ?? 10001);

export class DwgUnavailableError extends Error {}
export class DwgConvertError extends Error {}

async function exists(path: string) { try { await access(path, constants.X_OK); return true; } catch { return false; } }

export async function dwgToolsAvailable() { return exists(join(TOOLS_DIR, "dwg2dxf")); }

function run(file: string, args: string[], cwd: string, asUser: boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    const options = { cwd, timeout: DWG_LIMITS.timeoutMs, killSignal: "SIGKILL" as const, maxBuffer: 4 * 1024 * 1024, encoding: "utf8" as const, env: { PATH: "/usr/bin:/bin", HOME: cwd, NODE_ENV: "production" } as NodeJS.ProcessEnv, ...(asUser ? { uid: CONVERT_UID, gid: CONVERT_UID } : {}) };
    // a non-zero exit is not fatal: LibreDWG often exits with warnings yet writes a usable file (checked by the caller)
    execFile(file, args, options, (error: Error | null) => error && (error as { killed?: boolean }).killed ? reject(new DwgConvertError("TIMEOUT")) : resolve());
  });
}

/** Runs one conversion: writes `input` as `inName`, runs `tool`, returns the bytes of `outName` (null when nothing usable came out). */
async function convert(tool: "dwg2dxf", input: Uint8Array, inName: string, outName: string): Promise<Uint8Array> {
  if (!(await dwgToolsAvailable())) throw new DwgUnavailableError("DWG tools are not installed");
  if (input.byteLength > DWG_LIMITS.inputBytes) throw new DwgConvertError("TOO_LARGE");
  const dir = await mkdtemp(join(tmpdir(), "blora-dwg-"));
  try {
    const asUser = typeof process.getuid === "function" && process.getuid() === 0;
    await writeFile(join(dir, inName), input);
    if (asUser) { await chown(dir, CONVERT_UID, CONVERT_UID).catch(() => undefined); await chown(join(dir, inName), CONVERT_UID, CONVERT_UID).catch(() => undefined); }
    const toolPath = join(TOOLS_DIR, tool), args = ["-y", "-o", outName, inName];
    const prlimit = "/usr/bin/prlimit";
    if (await exists(prlimit)) await run(prlimit, ["--as=2000000000", "--cpu=60", "--fsize=" + DWG_LIMITS.outputBytes, "--nofile=64", "--", toolPath, ...args], dir, asUser);
    else await run(toolPath, args, dir, asUser);
    const out = await readFile(join(dir, outName)).catch(() => null);
    if (!out || out.byteLength < 64) throw new DwgConvertError("NO_OUTPUT");
    return new Uint8Array(out);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** DWG (any version LibreDWG reads, R13–2018+) → ASCII DXF text. */
export async function dwgToDxf(dwg: Uint8Array): Promise<string> {
  const magic = Buffer.from(dwg.subarray(0, 6)).toString("latin1");
  if (!/^AC10\d\d$|^AC1\d\d\d$/.test(magic)) throw new DwgConvertError("NOT_DWG");
  const dxf = Buffer.from(await convert("dwg2dxf", dwg, "in.dwg", "out.dxf")).toString("utf8");
  if (!/\n\s*0\s*\r?\n\s*EOF\s*$/.test(dxf.slice(-64))) throw new DwgConvertError("TRUNCATED");
  return dxf;
}
