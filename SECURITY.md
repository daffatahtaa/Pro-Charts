# Security Policy

## Scope & Trading Safety Notice

**Pro-Charts** connects directly to your local **MetaTrader 5** terminal via Python IPC and executes real or demo orders when you explicitly trigger chart trading actions.

- Always test new strategies, Pine Script indicators, and broker connections on a **Demo Account** first.
- Never commit `.env` files, MetaTrader 5 account passwords, broker credentials, or local `backend/data/` databases to public repositories.
- The backend is meant for the machine it runs on: it listens on `127.0.0.1`, accepts only `localhost` / `127.0.0.1` host names, and refuses state-changing requests and WebSockets from other web origins. It has no user accounts, so do not expose it to a network.
- Saved MT5 account passwords are kept in the operating system's credential store (for example Windows Credential Manager), not in the app's database.

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `2.6.x` | Yes |
| `< 2.6.0` | No — please update to the latest `main` branch |

## Reporting a Vulnerability

If you discover a security vulnerability (for example, arbitrary code execution via Pine Script parsing, credential leakage, or unsafe order execution):

1. **Do not** open a public GitHub issue with exploit details.
2. Use GitHub's **Security Advisories** ("Report a vulnerability" under the **Security** tab) or contact the maintainer via their [GitHub profile](https://github.com/daffatahtaa).
3. Include steps to reproduce, affected files, and suggested remediation if available.

We aim to acknowledge reports within 72 hours and ship fixes promptly.
