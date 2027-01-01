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
    if (typeof t.icon !== "string" || !t.icon.startsWith("assets/tokens/")) {
      err(`${label}: icon must be a relative path under assets/tokens/`);
    } else {
      const iconPath = path.join(root, t.icon);
      if (!fs.existsSync(iconPath)) {
        err(`${label}: missing icon file ${t.icon}`);
      } else {
        const size = fs.statSync(iconPath).size;
        if (size === 0 || size > MAX_ICON_BYTES) {
          err(`${label}: icon file size ${size} B out of bounds (1..${MAX_ICON_BYTES})`);
        }
      }
    }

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
  }
}

if (errors.length > 0) {
  console.error(`Validation failed with ${errors.length} error(s):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(
  `OK: validated ${tokensDoc.tokens.length} tokens and ${protocolsDoc.protocols.length} protocols with 0 errors.`,
);
