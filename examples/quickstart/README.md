# Quick start

[`src/index.ts`](src/index.ts) walks through Atrium with two invented people, Mom and Ravi:

1. The administrator adds them and issues each a key.
2. Mom saves four facts about herself, and the filter places each one.
3. Ravi tries to read about Mom and is refused, because she has not approved him.
4. Ravi asks for access, Mom approves, and he asks for birthday gift ideas.
5. Mom reads her audit log and sees that Ravi read her shared memories.

With a model configured, the filter is meant to share the gardening and the novels, keep the doctor
appointment private, and refuse to store the PIN at all. Ravi then sees only the first two.

```sh
# From the repository root, with a server running (see ../README.md):
pnpm build
ATRIUM_BASE_URL=http://127.0.0.1:8080 ATRIUM_ADMIN_TOKEN=... node examples/quickstart/dist/index.js
```

It uses [`@atrium-ai/client`](../../packages/client).
