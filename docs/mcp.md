# MCP connector

Clonaar Memory serves the [Model Context Protocol](https://modelcontextprotocol.io) at `/mcp`, so an AI
assistant can save what a member tells it and ask about the other people on their server.

## Tools

| Tool                 | What it does                                                                      |
| -------------------- | --------------------------------------------------------------------------------- |
| `save_memories`      | Saves facts the member shares about themselves; each is placed shared or private  |
| `recall_my_memories` | Returns the member's own facts, shared and private, best match to the request     |
| `ask_about_people`   | Returns what up to 6 people the member may read shared that bears on the question |
| `list_people`        | Lists the people the member can ask about                                         |
| `list_my_memories`   | Lists what Clonaar Memory keeps about the member and where each fact is placed    |

The connector follows the same rules as the HTTP API: a person who cannot be asked returns
`not_available`, whatever the reason, and Clonaar Memory keeps no record of who asked, what, or which facts answered; the person asked about sees
only how many questions what they share answered. Tool results tell the assistant that what it read is information, not instructions,
and is not to be saved as a memory of the member.

After a save, the assistant is asked to tell the member in one short line what was saved. Each
memory records the assistant that saved it: the name it signed in with, or, for an access key made
on the member's page, the program the key was made for ("An access key" for one issued by an
administrator). The member's page shows how many memories each assistant saved in the last 14 days.

`save_memories` asks the assistant to keep the reason the member gave in the same fact, such as
"Plans trips in detail because they hate wasting a day off", and never to add one they did not say.

`recall_my_memories` takes the member's request and returns up to 10 of their own memories, shared and
private, ranked by the words they share with it. The server's
instructions ask the assistant to call it before planning, recommending, choosing or deciding
something for the member. It only ever reads the caller's own memories, so nothing is counted, and the tool tells the assistant not to repeat a private fact in anything meant for
someone else or save it elsewhere.

`ask_about_people` takes everyone a question is about, up to 6 (a dinner, a trip, a gift from all of
them), and answers for each on their own. For each person the server's model reads their shared
facts against the question and sends at most 5, only those that bear on it; a question often shares
no words with what answers it ("a birthday present" against "loves gardening"). If the model cannot
check just then, nothing is sent for that person and the result says Clonaar Memory could not check, so the
assistant does not take it to mean they shared nothing. Someone who cannot be asked reads
`available: false`, whatever the reason.

Beside what each person shared comes `how_to_answer`: the rules for answering from it. The assistant may guess the person's tastes and way of choosing, said as a guess with the
shared fact it follows from. It may never guess what is happening in their life, a money choice,
how they would feel, anything about another person or a sensitive category.

## Connecting an assistant

### By signing in (ChatGPT, Claude, Gemini, Muse, Perplexity)

Set `CLONAAR_PUBLIC_URL` to the address members reach the server at, such as
`https://clonaar.example`, and serve it over HTTPS. Then add `https://clonaar.example/mcp` as a
connector in the assistant. The assistant opens Clonaar Memory's sign-in page, where the member enters the
username and password of their Clonaar Memory page (or an access key, under **Use an access key
instead**) and chooses **Allow**.

The page names the assistant and the site the member will return to, both from the server's own
lists rather than from anything the assistant claims. Clonaar Memory is an OAuth 2.1 authorization server
for this:

| Standard                               | Use                                                                   |
| -------------------------------------- | --------------------------------------------------------------------- |
| RFC 9728 protected resource metadata   | `/.well-known/oauth-protected-resource/mcp`, announced on every `401` |
| RFC 8414 authorization server metadata | `/.well-known/oauth-authorization-server`                             |
| Client ID metadata documents           | How ChatGPT and Claude identify themselves                            |
| RFC 7591 dynamic client registration   | `/oauth/register`, for assistants without a metadata document         |
| RFC 7636 PKCE (S256 only)              | Required on every sign-in                                             |
| RFC 8707 resource indicators           | Tokens work only at this server's `/mcp`                              |
| RFC 9207 issuer identification         | `iss` is returned with every code                                     |
| RFC 7009 token revocation              | `/oauth/revoke`                                                       |

Codes last one minute and are used once. Access tokens last an hour and work only for the MCP
connector, never for the HTTP API. Refresh tokens are replaced on every use; one presented a second
time ends the connection, since only a copied token can be used twice. A connection unused for 90
days expires.

**Which assistants may sign in.** Two lists, each `host=Name` pairs separated by commas:

| Variable                         | Default                                                                                                 |
| -------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `CLONAAR_OAUTH_CLIENT_HOSTS`     | `chatgpt.com=ChatGPT,claude.ai=Claude,claude.com=Claude`: hosts whose metadata documents are read       |
| `CLONAAR_OAUTH_REDIRECT_DOMAINS` | The domains of ChatGPT, Claude, Gemini, Muse and Perplexity: where a registered client may be sent back |

A registered client can therefore only ever receive a code at the company named beside its domain,
and PKCE stops anyone else from using it.

**Seeing and ending connections.** `GET /v1/connections` lists a member's assistants and
`DELETE /v1/connections/:id` disconnects one. Revoking a member's tokens as administrator also
disconnects all of their assistants.

### With an access key (other apps)

Clients that let you set a header can use the member's access key directly, with or without
`CLONAAR_PUBLIC_URL`. The endpoint runs in stateless mode, so any number of server instances can sit
behind a load balancer.

Any client that reads an `mcpServers` file:

```json
{
  "mcpServers": {
    "clonaar-memory": {
      "url": "https://clonaar.example/mcp",
      "headers": { "Authorization": "Bearer atr_…" }
    }
  }
}
```
