# Security Policy

## Reporting a vulnerability

**Please do not open a public issue for a security problem.**

Report it through GitHub's [private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability) on this repository: go to the **Security** tab → **Report a vulnerability**. That opens a private channel visible only to the maintainers.

Include whatever you have — the affected component, what an attacker can do with it, and the steps to reproduce. A rough report sent privately is far more useful than a polished one sent publicly.

## What to expect

This is a small project, currently maintained by one person. Realistic timelines:

- **Acknowledgement:** within 5 days
- **Initial assessment:** within 14 days
- **Fix for a confirmed high-severity issue:** as fast as is practical, and you will be kept informed if it takes longer

If you have not heard anything after 14 days, please chase — a missed notification is more likely than a deliberate silence.

## Scope

neuscreen runs as a hosted product at [neuscreen.app](https://www.neuscreen.app) and as self-hostable source in this repository. Both are in scope.

Particularly interested in:

- Authentication and session handling (`apps/server/src/services/auth.ts`, `apps/server/src/middleware/requireAuth.ts`)
- Access control on recordings — anything letting one account read another's recording, context manifest, or transcript
- The share-link model: recordings are reachable by slug, so slug predictability or enumeration matters
- The Chrome extension's message passing between page, content script, and background worker
- Presigned URL generation and object storage scoping

Out of scope:

- Findings from automated scanners with no demonstrated impact
- Denial of service through sheer volume
- Missing hardening headers with no exploitable consequence
- Social engineering, physical access, or attacks on third-party services we depend on (report those to the service)

## Please do not

Test against the hosted instance in ways that affect other people — no automated scanning, no brute forcing, no accessing recordings that are not yours. Run the stack locally instead; the [README](README.md) covers setup. If a finding genuinely cannot be reproduced locally, say so in your report and we will work out a safe way to confirm it.

## Disclosure

Once a fix ships, we are happy to credit you in the advisory. Tell us how you would like to be named, or say if you would rather stay anonymous.

## Supported versions

The project is in beta. Only the current `main` branch receives security fixes; there are no maintained release branches yet.
