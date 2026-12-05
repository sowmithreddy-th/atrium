# Atrium

**Shared memory for AI agents, with a private side.**
Every fact is sorted as it's learned, so people's AIs can ask about each other and hear only what's shared.

In a Roman house, the atrium was the open hall where guests were welcome. The rooms behind it stayed private.
Atrium gives each person's AI memory the same shape: a shared part the people they approve may ask about,
and a private part nobody else ever sees. Every fact is sorted automatically, the moment it is learned.

> 🚧 Under construction. Not ready to use yet.

## What it does

- **Remembers each person** — their AI assistant saves lasting facts about them.
- **Sorts every fact automatically** into *shared*, *private* or *never stored*.
  "Loves gardening" → shared. "Stressed about a loan" → private. A card number → never stored.
- **Lets approved people ask** — "What should I get Mom?" reads only what Mom shared, and only if she approved you.
- **Shows who asked** — every question about you is logged where you can see it.
- **Works with the assistants people already use** through MCP (ChatGPT, Claude and others), or through its API.
- **Runs on your own machine.** Nothing is sent anywhere you did not configure.

## License

Atrium is licensed under the [GNU Affero General Public License v3.0](LICENSE).
The name "Atrium" and its logo are not covered by that license.
