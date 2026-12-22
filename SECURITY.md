# Security Policy

## Supported Versions

| Version | Supported |
| ------- | --------- |
| latest  | ✅         |
| < 1.0   | ❌         |

## Reporting a Vulnerability

**Do not open a public GitHub issue for security vulnerabilities.**

Please report via one of the following channels:

- **GitHub private security advisory**: use the [Report a Vulnerability](../../security/advisories/new) link in the Security tab
- **Email**: protect@ifoundry.com

### What to include

- Description of the vulnerability and affected component
- Steps to reproduce
- Potential impact assessment
- Suggested remediation (if known)

### Response timeline

- **Acknowledgement**: within 48 hours
- **Initial assessment**: within 5 business days
- **Resolution target**: within 90 days for critical issues

## Security Standards

This repository enforces:
- OWASP Top 10 guidelines
- Dependency scanning via Dependabot (automated PRs)
- Secret scanning with push protection enabled

Never attach anything from a real `data/` folder to a report. Reproduce with the sample household (`npm run sample`) or made-up figures.
