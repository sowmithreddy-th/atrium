# Clonaar Memory

Shared memory for your family and friends. Each person tells their own AI assistant (ChatGPT,
Claude) about themselves; Clonaar Memory keeps it, and when someone asks their assistant about another
person, it hears only what that person chose to share.

This is Clonaar Memory 0.1.0, running on your own Cloudflare account. Your memories are kept there,
locked with a key Cloudflare keeps for you apart from them. Nobody else hosts anything.

## Finish setting up

1. Open your Clonaar Memory's address, which Cloudflare showed when it finished deploying. It looks like
   `https://clonaar.<your-name>.workers.dev`. You can also find it in the Cloudflare dashboard,
   under **Workers & Pages**.
2. Type the setup code you made up when you deployed.
3. Give your server a name, then choose your name, a username and a password. You become its
   administrator.
4. Choose the AI model that sorts each fact into shared or private, and paste its API key, from
   OpenAI or Anthropic. Saving a fact costs a small fraction of a cent.
5. Invite your family from the administration page. Each person gets a link to choose their own
   password.

## Connect ChatGPT or Claude

On your own page in Clonaar Memory, open **Assistants**. It shows the address to give ChatGPT or Claude,
which is your Clonaar Memory's address followed by `/mcp`, and the steps for each.

## Updates

Once a week this repository checks for a newer Clonaar Memory and, if there is one, copies it in.
Cloudflare then deploys it by itself. To update now, open **Actions** in this repository, choose
**Update Clonaar Memory**, and press **Run workflow**.

## Your data

Everything lives in your Cloudflare account, in this Worker's Durable Object, which Cloudflare
stores durably. Each person can download everything Clonaar Memory keeps about them from their own page,
as a file in the open `clonaar-memories` format, and take it to another app.

Once a day, on a day it is used, your server downloads one small public file from GitHub to see
whether a newer version is out. It sends nothing about anyone; GitHub's count of those downloads is
how the people who make Clonaar Memory know how many Clonaar Memory servers are in use. Turn it off under **Server** on the
administration page.

## The free plan

Clonaar Memory is built to fit Cloudflare's free plan: a family uses a tiny part of its daily allowance.
If your server ever stops answering with a "limit" message, it is back the next day, or you can
move to Cloudflare's paid Workers plan, which costs a few dollars a month.

Clonaar Memory is open source, under the Apache License 2.0. The source is at
https://github.com/sowmithreddy-th/clonaar-memory.
