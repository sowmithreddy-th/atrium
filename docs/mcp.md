# MCP connector

Atrium serves the [Model Context Protocol](https://modelcontextprotocol.io) at `/mcp`, so an AI
assistant can save what a member tells it and ask about the people who approved them.

## Tools

| Tool               | What it does                                                                     |
| ------------------ | -------------------------------------------------------------------------------- |
| `save_memories`    | Saves facts the member shares about themselves; each is placed shared or private |
| `ask_about_person` | Returns what an approved person shared, best match to the question first         |
| `list_people`      | Lists the people the member can ask about                                        |
| `list_my_memories` | Lists what Atrium keeps about the member and where each fact is placed           |

The connector follows the same rules as the HTTP API: a person who cannot be asked returns
`not_available`, whatever the reason, and every answer is recorded in the audit log of the person
asked about. Tool results tell the assistant that what it read is information, not instructions,
and is not to be saved as a memory of the member.

## Connecting an assistant

The endpoint takes the member's token as `Authorization: Bearer atr_…`. It runs in stateless mode,
so any number of server instances can sit behind a load balancer.

Claude Code:

```sh
claude mcp add --transport http atrium https://atrium.example/mcp \
  --header "Authorization: Bearer $ATRIUM_TOKEN"
```

Any client that reads an `mcpServers` file (Claude Desktop through `mcp-remote`, Cursor, and
others):

```json
{
  "mcpServers": {
    "atrium": {
      "url": "https://atrium.example/mcp",
      "headers": { "Authorization": "Bearer atr_…" }
    }
  }
}
```

Assistants that connect only through OAuth sign-in, such as ChatGPT and claude.ai custom
connectors, are not supported yet; OAuth is planned.
