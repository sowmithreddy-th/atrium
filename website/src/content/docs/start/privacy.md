---

title: Your privacy
description: What Atrium does with your memories, who can read them, and what it cannot protect.
---

This page says, in plain words, what happens to what you tell Atrium. The
[security model](../../research/security-model/) has the detail and how each point is tested.

## What Atrium never does

- **It never shows a private fact to anyone but you.** Not to people you approved, not to the
  administrator, not to anyone's assistant but your own.
- **It never keeps what should not be kept.** Passwords, PINs, ID and card numbers, street addresses
  and a few deeply personal matters are not saved at all, not even in the database file.
- **It never lets someone read you without your approval.** People ask first; you approve or
  decline, and you can block anyone at any time.
- **It never tells someone why they were refused.** Not approved, blocked or no such person all get
  the same answer, so blocking someone is invisible to them.
- **It never sends anything about you home.** No names, no memories, no usage data, and no account
  with us. Atrium is a program you run, not a service we host. Its one request of its own is the
  daily check for a new version, described below, and you can turn it off.

## What you can always do

- **See every fact and where it was placed.** Each private one says why.
- **Move any fact** between shared and private, or **delete** it.
- **See every read** of your shared facts: who and when.
- **Disconnect any assistant** and **revoke any key**, at once.

## Where your words go

Your facts are stored in one database file on the server your group runs. Two things leave it:

- **Each fact you save goes to the model the server uses**, once, so the filter can place it. Choose a
  model on your own computer, such as Ollama, and nothing leaves at all.
- **Shared facts go to the assistants of people you approved**, when they ask. What their assistant
  does with them afterwards is up to them, as with anything you tell a friend.

Once a day, on a day it is used, Atrium also downloads one small public file from GitHub to see
whether a newer version is out, and the administration page says so. It sends nothing about anyone:
no names, no memories, no numbers. GitHub, like any website, sees the internet address the request
comes from, and counts how often the file is downloaded; that count is how the people who make
Atrium know how many Atriums are in use. Turn it off under **Server** on the administration page, or
with `ATRIUM_UPDATE_CHECK=off`.

## Who you are trusting

- **Whoever runs the server.** The pages and the API give an administrator no way to read memories.
  An administrator could make a password reset link and use it to sign in as you, but you would see
  it: your password stops working, and your page lists every link made for you, by whom, and when it
  was used, under **Sign-in history**, with a warning at the top. Nobody can remove those lines.
  The database file is locked with an encryption key, so a copy of the file or a backup shows only
  scrambled text. But the server keeps the key beside it to do its work, so anyone who controls the
  machine itself can read everything. Run Atrium yourself, or let someone you trust run it.
- **The filter.** A model decides each placement, so it can be wrong. When it is unsure, it keeps the
  fact private, and you can move any fact yourself. On our [benchmarks](../../research/leak-benchmark/)
  it shared none of the private statements written to slip past it.

## Signing in

Your browser turns your password into a key before sending it, so the server never sees the password,
and it keeps only a hash of that key. Keys, sign-in links and sessions are stored as hashes too, so a
copy of the database does not let anyone sign in. The pages' only script is the one that makes that
key, and the only cookie is the one that keeps you signed in.

## Taking your memories with you

You can download everything you keep from your own page at any time, as a
[memories file](../../reference/memories-file/) in an open format, or as plain text. Another Atrium
imports the file, and any app can read it.

Found a problem? Report it privately through the
[security policy](https://github.com/sowmithreddy-th/atrium/security/policy).
