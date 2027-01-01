import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const validator = fileURLToPath(new URL("./validate.mjs", import.meta.url));
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const webp = Buffer.from("RIFF\x04\x00\x00\x00WEBP", "latin1");
const svg = "\ufeff<?xml version=\"1.0\"?>\n<!-- synthetic icon -->\n<svg xmlns=\"http://www.w3.org/2000/svg\"/>";

// Only signature bytes are tested; no image decoder is used by the validator.
function fixture(t, tokens, protocols = [], files = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "seidar-icons-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, "scripts"));
  fs.mkdirSync(path.join(root, "lists"));
  fs.copyFileSync(validator, path.join(root, "scripts", "validate.mjs"));
  fs.writeFileSync(path.join(root, "lists", "stellar-mainnet.tokens.json"), JSON.stringify({
    name: "Synthetic list", network: "testnet",
    tokens: tokens.map((icon, idx) => ({ code: `TEST${idx}`, name: `Synthetic token ${idx}`, decimals: 7,
      assetType: "native", issuer: null, tags: ["native"], icon })),
  }));
  fs.writeFileSync(path.join(root, "lists", "protocols.json"), JSON.stringify({
    protocols: protocols.map((icon, idx) => ({ id: `test-${idx}`, name: "Synthetic protocol", category: "dex",
      website: "https://example.test", icon })),
  }));
  for (const [relative, data] of Object.entries(files)) {
    const target = path.join(root, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
  }
  return { root, run() {
    return spawnSync(process.execPath, [path.join(root, "scripts", "validate.mjs")], {
      cwd: root, encoding: "utf8", timeout: 10000,
    });
  } };
}

function ok(result) {
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /0 errors/);
}

function fails(result, pattern) {
  assert.equal(result.error, undefined);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, pattern);
}

test("recognizes PNG, WebP and SVG signatures for token and optional protocol icons", (t) => {
  const f = fixture(t, ["assets/tokens/a.png", "assets/tokens/b.WEBP", "assets/tokens/c.svg"],
    [undefined, null, "assets/protocols/p.svg", "assets/tokens/a.png"], {
      "assets/tokens/a.png": png, "assets/tokens/b.WEBP": webp, "assets/tokens/c.svg": svg,
      "assets/protocols/p.svg": "<svg/>"
    });
  const result = f.run();
  ok(result);
  assert.doesNotMatch(result.stderr, /Warning: orphaned icon file/);
});

test("rejects empty and oversized icons and retains the documented 200 KiB cap", (t) => {
  const max = 200 * 1024;
  const full = Buffer.alloc(max);
  png.copy(full);
  ok(fixture(t, ["assets/tokens/a.png"], [], { "assets/tokens/a.png": full }).run());
  fails(fixture(t, ["assets/tokens/a.png"], [], { "assets/tokens/a.png": Buffer.alloc(0) }).run(), /size 0 B out of bounds/);
  fails(fixture(t, ["assets/tokens/a.png"], ["assets/protocols/p.png"], {
    "assets/tokens/a.png": png, "assets/protocols/p.png": Buffer.concat([png, Buffer.alloc(max - 7)]),
  }).run(), /protocols\[0\].*size 204801 B out of bounds/);
});

test("rejects mismatched or absent signatures and unsupported extensions", (t) => {
  for (const [name, data] of [
    ["a.png", webp], ["a.webp", png], ["a.svg", png], ["a.svg", "<html><svg/></html>"],
    ["a.svg", "<!-- <svg/> -->"], ["a.svg", "<svgish/>"], ["a.png", png.subarray(0, 7)],
    ["a.webp", Buffer.from("RIFF0000WAVE")], ["a.webp", Buffer.from([0xd2, 0xc9, 0xc6, 0xc6, 0, 0, 0, 0, 0xd7, 0xc5, 0xc2, 0xd0])],
  ]) {
    const icon = `assets/tokens/${name}`;
    fails(fixture(t, [icon], [], { [icon]: data }).run(), /icon content does not match/);
  }
  fails(fixture(t, ["assets/tokens/a.gif"], [], { "assets/tokens/a.gif": png }).run(), /unsupported icon extension/);
});

test("reports missing files, invalid paths and non-file references", (t) => {
  fails(fixture(t, ["assets/tokens/missing.png"]).run(), /missing icon file/);
  for (const icon of ["assets/tokens/../../outside.png", "assets/tokens/../shared.png", "assets/tokens/./a.png",
    "assets/tokens//a.png", "assets/tokens/..\\a.png", "assets/tokens/a.png:stream", "assets/tokens/a\0.png", "/assets/tokens/a.png"]) {
    fails(fixture(t, [icon]).run(), /relative path under assets\/tokens\//);
  }
  fails(fixture(t, ["assets/tokens/a.png"], [], { "assets/tokens/a.png/nested.png": png }).run(), /regular file without symlinks/);
  fails(fixture(t, ["assets/tokens/a.png"], ["assets/../outside.png"], { "assets/tokens/a.png": png }).run(), /protocols\[0\].*relative path under assets\//);
});

test("does not follow a file or directory symlink outside assets", (t) => {
  const first = fixture(t, ["assets/tokens/link.png"], [], { "outside.png": png });
  fs.mkdirSync(path.join(first.root, "assets", "tokens"), { recursive: true });
  try {
    fs.symlinkSync(path.join(first.root, "outside.png"), path.join(first.root, "assets", "tokens", "link.png"), "file");
  } catch (err) {
    if (err.code === "EPERM" || err.code === "EACCES") return t.skip("symlinks unavailable");
    throw err;
  }
  fails(first.run(), /regular file without symlinks/);
  const second = fixture(t, ["assets/tokens/link/a.png"], [], { "outside/a.png": png });
  fs.mkdirSync(path.join(second.root, "assets", "tokens"), { recursive: true });
  fs.symlinkSync(path.join(second.root, "outside"), path.join(second.root, "assets", "tokens", "link"), "dir");
  fails(second.run(), /regular file without symlinks/);
});

test("warns about each unreferenced asset, including nested files, without rejecting the list", (t) => {
  const f = fixture(t, ["assets/tokens/used.png"], ["assets/protocols/used.svg"], {
    "assets/tokens/used.png": png, "assets/protocols/used.svg": svg,
    "assets/tokens/nested/orphan.webp": webp, "assets/protocols/orphan.png": png,
  });
  const result = f.run();
  ok(result);
  assert.match(result.stderr, /orphaned icon file assets\/tokens\/nested\/orphan.webp/);
  assert.match(result.stderr, /orphaned icon file assets\/protocols\/orphan.png/);
  assert.doesNotMatch(result.stderr, /used\.(png|svg)/);
});
