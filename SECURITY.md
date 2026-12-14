# Security Policy

Clonaar Memory stores personal information and decides who may read it, so security reports are treated as the
highest priority.

## Reporting a vulnerability

Please **do not** open a public issue. Report it privately through GitHub:
[Report a vulnerability](https://github.com/sowmithreddy-th/clonaar-memory/security/advisories/new).

Include what you found, how to reproduce it, and the impact you expect. You will receive an
acknowledgement within three working days and an assessment within ten.

## Scope

Of particular interest:

- A person's `private` or `never_store` facts reaching anyone else
- Shared facts reaching someone outside the person's Clonaar Memory, after a block, or, for a person who
  approves their readers, without an approval or after it is removed
- Anything that lets one member learn who asked about them, or what
- Authentication or authorization bypasses in the server or the MCP connector
- Prompt injection that changes where a fact is placed or who may read it

## Supported versions

Clonaar Memory has not had a stable release. Fixes are made on the `main` branch and in the latest published
version.

## Disclosure

Fixes are released before details are published. Reporters are credited in the advisory unless they
prefer otherwise.
