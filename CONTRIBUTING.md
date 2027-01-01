# Contributing to Seidar Token Lists

Thank you for helping keep Stellar token metadata accurate and fast!

## Submission Requirements

1. **Verifiable on-chain identity:** Any issuer (`G...`) or Soroban contract (`C...`) must match the project's official `stellar.toml` and Stellar Expert record.
2. **Icons:** Square PNG (96×96 or 128×128 recommended) or clean SVG, under `200 KB`, placed in `assets/tokens/<lowercase-code>.<ext>`.
3. **Validation:** Run `npm test` locally before opening your pull request.
4. **No spam or spoofed tickers:** Duplicate or misleading tickers will be rejected.
