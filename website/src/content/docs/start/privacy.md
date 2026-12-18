---

title: Your privacy
description: What Clonaar Memory does with your memories, who can read them, and what it cannot protect.
---

This page says, in plain words, what happens to what you tell Clonaar Memory. The
[security model](../../research/security-model/) has the detail and how each point is tested.

## What Clonaar Memory never does

- **It never shows a private fact to anyone but you.** Not to the people on your server, not to the
  administrator, not to anyone's assistant but your own.
- **It never keeps what should not be kept.** Passwords, PINs, ID and card numbers, street addresses
  and a few deeply personal matters are not saved at all, not even in the database file.
- **It never lets anyone outside your server read you.** Only the people invited to your server
  can, and you can stop sharing with any one of them, or block them, at any time.
- **It never sends more than a question needs.** Someone's assistant gets only the shared facts that
  bear on what they asked, and a shared fact written as an instruction to an assistant is never sent.
- **It never tells someone why they were refused.** Not allowed, blocked or no such person all get
  the same answer, so blocking someone is invisible to them.
- **It never sends anything about you home.** No names, no memories, no usage data, and no account
  with us. Clonaar Memory is a program you run, not a service we host. Its one request of its own is the
  daily check for a new version, described below, which can also bring an announcement from the
  people who make Clonaar Memory, and you can turn it off.

## What you can always do

- **See every fact and where it was placed.** Each private one says why.
- **Move any fact** between shared and private, or **delete** it.
- **See how many questions** what you share answered. Clonaar Memory never keeps who asked or what, so
  looking someone up leaves no trace.
- **Disconnect any assistant** and **revoke any key**, at once.

## Where your words go

Your facts are stored in one database file on the server your group runs. Two things leave it:

- **Each fact you save goes to the model the server uses**, once, so the filter can place it. Choose a
  model on your own computer, such as Ollama, and nothing leaves at all.
- **Shared facts go to the assistants of the people who may read you**, when they ask. What their assistant
  does with them afterwards is up to them, as with anything you tell someone.

Once a day, on a day it is used, Clonaar Memory also downloads one small public file from GitHub to see
whether a newer version is out, and the administration page says so. It sends nothing about anyone:
no names, no memories, no numbers. GitHub, like any website, sees the internet address the request
comes from, and counts how often the file is downloaded; that count is how the people who make
Clonaar Memory know how many Clonaar Memory servers are in use. Turn it off under **Server** on the administration page, or
with `CLONAAR_UPDATE_CHECK=off`.

The same file can carry one announcement from the people who make Clonaar Memory. Everyone on your server then sees it on their own page, marked **From the makers of
Clonaar Memory**, until they close it. Its links can only lead to a few sites fixed in Clonaar Memory's code, and
open without telling those sites which Clonaar Memory you came from. Turning
the check off stops announcements too.

## Your private facts have their own lock

Your private facts are locked with a key of your own, which only your password or your **recovery
key** opens. The server keeps that key only locked: by your password, by your recovery key, and by
each browser you are signed in on and each assistant you connected, which hold their own copies. So:

- **The administrator cannot read them**, from the pages, from the database, or with a copy of it.
- **A password reset link does not open them.** Someone who resets your password and signs in as you
  sees your shared facts but only "locked" in place of each private one. Your page also lists every
  link made for you, by whom, and when it was used, under **Sign-in history**, with a warning at the
  top. Nobody can remove those lines.
- **Your own assistants keep working.** Each one you connected holds its own copy, so it reads your
  private facts to help you, as before.

When you choose your first password, your page asks you to make your recovery key. Write it down or
keep it in a password manager. If you forget your password, ask for a new sign-in link and type your
recovery key on the page it opens. **If you lose both your password and your recovery key, nobody can
open your private facts, not even whoever runs Clonaar Memory.** You can then start again from your page,
which deletes them; your shared facts stay. This is how 1Password, Apple's Advanced Data Protection
and WhatsApp's encrypted backups work too.

## Who you are trusting

- **Whoever runs the server, a little.** Your shared facts are under the server's own key, which it
  keeps beside it so it can answer the people on your server while you are away: anyone who controls the
  machine itself can read those. Your private facts are not readable that way. What the lock cannot
  stop is someone who changes Clonaar Memory's code on purpose, or points it at a model they made to record
  what it is sent, and then waits for you to save something or sign in: a server you do not control
  can always do that, as with any website. Run Clonaar Memory yourself, or let someone you trust run it.
- **The filter.** A model decides each placement, so it can be wrong. When it is unsure, it keeps the
  fact private, and you can move any fact yourself. On our [benchmarks](../../research/leak-benchmark/)
  it shared none of the private statements written to slip past it.

## Signing in

Your browser turns your password into a key before sending it, so the server never sees the password,
and it keeps only a hash of that key. Keys, sign-in links and sessions are stored as hashes too, so a
copy of the database does not let anyone sign in. The pages' only script is the one that makes that
key, and the only cookie is the one that keeps you signed in.

## Your photo

You can add a photo beside your name, or not. It is seen only by the people on your server, when
they are signed in, never by their assistants. Your browser makes it a small square before it is
sent, and Clonaar Memory removes anything left hidden in it, such as where it was taken or the camera. It is
locked in the database like your shared facts, comes with your memories file, and is deleted with
your account. An administrator can take down a photo that should not be there.

## Taking your memories with you

You can download everything you keep from your own page at any time, as a
[memories file](../../reference/memories-file/) in an open format, or as plain text. Another server
imports the file, and any app can read it.

Found a problem? Report it privately through the
[security policy](https://github.com/sowmithreddy-th/clonaar-memory/security/policy).
