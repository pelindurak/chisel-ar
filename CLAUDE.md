@AGENTS.md

## Tool rules (from the user)

- **Do not use Bash or grep commands** (no Bash tool, no Grep tool). Read files with Read, find files with Glob, and use the Lens Studio MCP tools for anything in the project or preview first.
- **Git commands run on their own** (PowerShell tool): one git command per call, never chained with other commands (no `&&`, `;`, pipes or `cd` before it).
