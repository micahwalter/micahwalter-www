# Technology Stack

Versions are the ranges declared in `package.json`, not the installed versions.

## Languages and Runtime

- TypeScript ^5 for the site, JavaScript for scripts
- Node.js 20 in CI (`.github/workflows/checks.yml`)
- Go for the newsletter and ticket Lambdas (not scanned)

## Site

| Library | Version | Use |
|---------|---------|-----|
| `next` | ^15.1.6 | Static site framework |
| `react`, `react-dom` | ^19.0.0 | UI |
| `tailwindcss` | ^3.4.1 | Styling |
| `gray-matter` | ^4.0.3 | Frontmatter |
| `unified` | ^11.0.5 | Markdown processing |

## Scripts

| Library | Version | Use |
|---------|---------|-----|
| `sharp` | ^0.34.5 | Images |
| `exifreader` | ^4.36.1 | Photo details |
| `turndown` | ^7.2.2 | Plain text email |
| `@aws-sdk/client-dynamodb` | ^3.1089.0 | Photo records |

## Build and Test

npm, with Node's built-in test runner. See `code-quality-assessment.md`.
