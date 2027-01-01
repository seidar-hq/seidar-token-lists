# Seidar Token Lists

Community-maintained, CI-validated registry of verified Stellar mainnet tokens, pinned logo overrides, and Stellar DeFi protocol metadata for [Seidar](https://seidar.xyz) and ecosystem integrators.

## Structure

- [`lists/stellar-mainnet.tokens.json`](./lists/stellar-mainnet.tokens.json) — Verified Stellar mainnet tokens and pinned local icons
- [`lists/protocols.json`](./lists/protocols.json) — Stellar DeFi protocol directory
- [`assets/tokens/`](./assets/tokens) — Optimized PNG/SVG logo overrides (replaces unreliable IPFS pins)
- [`schemas/token-list.schema.json`](./schemas/token-list.schema.json) — Token list JSON Schema
- [`scripts/validate.mjs`](./scripts/validate.mjs) — Validation suite run automatically in CI

## Validate Locally

```bash
npm test
```

## Contributing a Token or Icon Fix

1. Fork this repository and create a branch.
2. Add or update the entry in `lists/stellar-mainnet.tokens.json` (and add an optimized `<= 200 KB` PNG/SVG icon under `assets/tokens/` if needed).
3. Include on-chain verification links (Stellar Expert + official `stellar.toml` domain) in your PR description.
4. Run `npm test` and open a PR against `main`.

See [CONTRIBUTING.md](./CONTRIBUTING.md) for full submission rules.

## License

[MIT](./LICENSE)
