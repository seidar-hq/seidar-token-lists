import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TOKEN_LIST = path.join(root, "lists", "stellar-mainnet.tokens.json");
const PROTOCOL_LIST = path.join(root, "lists", "protocols.json");
const VALID_TAGS = new Set(["native", "stablecoin", "rwa", "defi", "btc", "governance", "pinned-icon"]);
const VALID_ASSET_TYPES = new Set(["native", "credit_alphanum4", "credit_alphanum12", "soroban"]);
const VALID_CATEGORIES = new Set(["lending", "dex", "vaults", "perps", "bridge"]);
const G_ADDR = /^G[A-Z2-7]{55}$/;
const C_ADDR = /^C[A-Z2-7]{55}$/;
const MAX_ICON_BYTES = 200 * 1024;

const errors = [];
const err = (msg) => errors.push(msg);
const referencedIcons = new Set();
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// A format check, not a full image decoder or SVG sanitizer.
function matchesFormat(data, extension) {
  if (extension === ".png") return data.subarray(0, 8).equals(pngSignature);
  if (extension === ".webp") {
    return data.length >= 12 && data.subarray(0, 4).equals(Buffer.from("RIFF")) && data.subarray(8, 12).equals(Buffer.from("WEBP"));
  }
  if (extension === ".svg") {
    // SVG is XML rather than a format with binary magic bytes. Allow the
    // usual XML declaration and comments, but require an SVG root, not HTML
    // that happens to embed an SVG.
    let text;
    try { text = new TextDecoder("utf8", { fatal: true }).decode(data).trimStart(); } catch { return false; }
    if (/^<\?xml\s/.test(text)) {
      const end = text.indexOf("?>");
      if (end === -1) return false;
      text = text.slice(end + 2).trimStart();
    }
    while (text.startsWith("<!--")) {
      const end = text.indexOf("-->");
      if (end === -1) return false;
      text = text.slice(end + 3).trimStart();
    }
    return /^<svg(?:\s|\/?>)/.test(text);
  }
  return false;
}

function validateIcon(icon, label, prefix) {
  // Require a canonical repo-relative path and refuse symlinks in any
  // component; a path supplied by a list must not read outside assets/.
  if (typeof icon !== "string" || !icon.startsWith(prefix) || /[\\:\0]/.test(icon) ||
      icon.split("/").some((part) => !part || part === "." || part === "..")) {
    err(`${label}: icon must be a relative path under ${prefix}`);
    return;
  }
  referencedIcons.add(icon);
  const extension = path.extname(icon).toLowerCase();
  if (![".png", ".svg", ".webp"].includes(extension)) {
    err(`${label}: unsupported icon extension ${extension || "(none)"}: ${icon}`);
    return;
  }
  try {
    const parts = icon.split("/");
    let iconPath = root;
    for (const [idx, part] of parts.entries()) {
      iconPath = path.join(iconPath, part);
      const info = fs.lstatSync(iconPath);
      if (info.isSymbolicLink() || (idx === parts.length - 1 ? !info.isFile() : !info.isDirectory())) {
        err(`${label}: icon path must point to a regular file without symlinks: ${icon}`);
        return;
      }
      if (idx === parts.length - 1) {
        if (info.size === 0 || info.size > MAX_ICON_BYTES) {
          err(`${label}: icon file size ${info.size} B out of bounds (1..${MAX_ICON_BYTES}): ${icon}`);
          return;
        }
        const data = fs.readFileSync(iconPath);
        if (data.length === 0 || data.length > MAX_ICON_BYTES) {
          err(`${label}: icon file size ${data.length} B out of bounds (1..${MAX_ICON_BYTES}): ${icon}`);
        } else if (!matchesFormat(data, extension)) {
          err(`${label}: icon content does not match ${extension} format: ${icon}`);
        }
      }
    }
  } catch (e) {
    err(`${label}: ${e.code === "ENOENT" ? "missing icon file" : "cannot read icon file"} ${icon}`);
  }
}

function warnOrphans(relativeDir) {
  const directory = path.join(root, relativeDir);
  try {
    const info = fs.lstatSync(directory);
    if (info.isSymbolicLink() || !info.isDirectory()) {
      err(`Expected an asset directory without symlinks: ${relativeDir}`);
      return;
    }
    for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const relative = `${relativeDir}/${entry.name}`;
      if (!entry.isSymbolicLink() && entry.isDirectory()) warnOrphans(relative);
      else if (!referencedIcons.has(relative)) console.warn(`Warning: orphaned icon file ${relative}`);
    }
  } catch (e) {
    if (e.code !== "ENOENT") err(`Cannot inspect asset directory ${relativeDir}`);
  }
}

function loadJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    err(`Invalid JSON in ${path.relative(root, file)}: ${e.message}`);
    return null;
  }
}

const tokensDoc = loadJson(TOKEN_LIST);
if (tokensDoc) {
  if (!tokensDoc.name || typeof tokensDoc.name !== "string") err("tokens.name must be a non-empty string");
  if (tokensDoc.network !== "mainnet" && tokensDoc.network !== "testnet") err("tokens.network must be mainnet or testnet");
  if (!Array.isArray(tokensDoc.tokens) || tokensDoc.tokens.length === 0) err("tokens.tokens must be a non-empty array");

  const seenKeys = new Set();
  const seenContracts = new Set();

  for (const [idx, t] of (tokensDoc.tokens ?? []).entries()) {
    const label = `tokens[${idx}] (${t?.code ?? "unknown"})`;
    if (typeof t.code !== "string" || !/^[A-Z0-9]{1,16}$/.test(t.code)) {
      err(`${label}: code must be 1-16 uppercase alphanumeric chars`);
    }
    if (typeof t.name !== "string" || t.name.length < 1 || t.name.length > 80) {
      err(`${label}: name must be 1-80 chars`);
    }
    if (!Number.isInteger(t.decimals) || t.decimals < 0 || t.decimals > 18) {
      err(`${label}: decimals must be integer 0..18`);
    }
    if (!VALID_ASSET_TYPES.has(t.assetType)) {
      err(`${label}: invalid assetType "${t.assetType}"`);
    }
    if (t.issuer != null && (typeof t.issuer !== "string" || !G_ADDR.test(t.issuer))) {
      err(`${label}: issuer must be null or a valid Stellar G-address`);
    }
    if (t.contract != null && (typeof t.contract !== "string" || !C_ADDR.test(t.contract))) {
      err(`${label}: contract must be null or a valid Soroban C-contract`);
    }
    if (t.assetType === "native" && t.issuer !== null) {
      err(`${label}: native asset must have issuer = null`);
    }
    if (!Array.isArray(t.tags) || t.tags.some((tag) => !VALID_TAGS.has(tag))) {
      err(`${label}: invalid tags array`);
    }
    validateIcon(t.icon, label, "assets/tokens/");

    const uniqKey = `${t.code}:${t.issuer ?? ""}:${t.contract ?? ""}`;
    if (seenKeys.has(uniqKey)) err(`${label}: duplicate token entry ${uniqKey}`);
    seenKeys.add(uniqKey);

    if (t.contract) {
      if (seenContracts.has(t.contract)) err(`${label}: duplicate contract ${t.contract}`);
      seenContracts.add(t.contract);
    }
  }
}

const protocolsDoc = loadJson(PROTOCOL_LIST);
if (protocolsDoc) {
  const seenIds = new Set();
  for (const [idx, p] of (protocolsDoc.protocols ?? []).entries()) {
    const label = `protocols[${idx}] (${p?.id ?? "unknown"})`;
    if (typeof p.id !== "string" || !/^[a-z0-9-]+$/.test(p.id)) err(`${label}: invalid id`);
    if (seenIds.has(p.id)) err(`${label}: duplicate protocol id`);
    seenIds.add(p.id);
    if (typeof p.name !== "string" || !p.name.trim()) err(`${label}: name required`);
    if (!VALID_CATEGORIES.has(p.category)) err(`${label}: invalid category "${p.category}"`);
    if (typeof p.website !== "string" || !p.website.startsWith("https://")) err(`${label}: website must be https://`);
    if (p.icon != null) validateIcon(p.icon, label, "assets/");
  }
}

warnOrphans("assets");

if (errors.length > 0) {
  console.error(`Validation failed with ${errors.length} error(s):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(
  `OK: validated ${tokensDoc.tokens.length} tokens and ${protocolsDoc.protocols.length} protocols with 0 errors.`,
);
