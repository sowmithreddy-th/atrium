/**
 * Schema changes in order. The database's `user_version` records how many have been applied.
 * Never edit a migration that has been released; add a new one.
 */
export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE members (
    id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    created_at INTEGER NOT NULL
  ) STRICT;

  CREATE TABLE tokens (
    hash TEXT PRIMARY KEY,
    member TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX tokens_by_member ON tokens (member);

  CREATE TABLE memories (
    id TEXT PRIMARY KEY,
    owner TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    placement TEXT NOT NULL CHECK (placement IN ('shared', 'private')),
    placed_by TEXT NOT NULL CHECK (placed_by IN ('filter', 'owner')),
    reasons TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX memories_by_owner ON memories (owner, placement, created_at);

  CREATE TABLE access (
    owner TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    viewer TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    state TEXT NOT NULL CHECK (state IN ('requested', 'approved')),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (owner, viewer)
  ) STRICT;
  CREATE INDEX access_by_viewer ON access (viewer);

  CREATE TABLE blocks (
    blocker TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    blocked TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (blocker, blocked)
  ) STRICT;

  CREATE TABLE audit_entries (
    id TEXT PRIMARY KEY,
    subject TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    reader TEXT NOT NULL,
    memory_ids TEXT NOT NULL,
    at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX audit_entries_by_subject ON audit_entries (subject, at);
  `,
  `
  CREATE TABLE clients (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    redirect_uris TEXT NOT NULL,
    created_at INTEGER NOT NULL
  ) STRICT;

  CREATE TABLE connections (
    id TEXT PRIMARY KEY,
    member TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    client_id TEXT NOT NULL,
    client_name TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    last_used_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX connections_by_member ON connections (member, last_used_at);

  CREATE TABLE credentials (
    hash TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('request', 'code', 'access', 'refresh')),
    connection TEXT REFERENCES connections (id) ON DELETE CASCADE,
    data TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at INTEGER
  ) STRICT;
  CREATE INDEX credentials_by_connection ON credentials (connection);
  CREATE INDEX credentials_by_expiry ON credentials (expires_at);
  `,
  `
  CREATE TABLE web_sessions (
    hash TEXT PRIMARY KEY,
    member TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    last_used_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX web_sessions_by_member ON web_sessions (member);
  CREATE INDEX web_sessions_by_expiry ON web_sessions (expires_at);
  `,
  `
  ALTER TABLE members ADD COLUMN admin INTEGER NOT NULL DEFAULT 0 CHECK (admin IN (0, 1));
  ALTER TABLE members ADD COLUMN password_hash TEXT;

  CREATE TABLE sign_in_links (
    hash TEXT PRIMARY KEY,
    member TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at INTEGER
  ) STRICT;
  CREATE INDEX sign_in_links_by_member ON sign_in_links (member);

  CREATE TABLE settings (
    name TEXT PRIMARY KEY,
    value TEXT NOT NULL
  ) STRICT;
  `,
  `
  ALTER TABLE tokens ADD COLUMN label TEXT;
  ALTER TABLE memories ADD COLUMN saved_via TEXT CHECK (saved_via IN ('page', 'api', 'assistant'));
  ALTER TABLE memories ADD COLUMN saved_by TEXT;
  `,
  `
  ALTER TABLE members ADD COLUMN guide_hidden_at INTEGER;
  `,
  `
  CREATE TABLE account_events (
    member TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('link-made', 'password-set-with-link')),
    made_by TEXT,
    at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX account_events_by_member ON account_events (member, at);
  `,
  `
  CREATE TABLE vaults (
    member TEXT PRIMARY KEY REFERENCES members (id) ON DELETE CASCADE,
    key_id TEXT NOT NULL,
    public_key TEXT NOT NULL,
    password_copy TEXT,
    recovery_copy TEXT,
    created_at INTEGER NOT NULL
  ) STRICT;
  ALTER TABLE tokens ADD COLUMN vault TEXT;
  ALTER TABLE web_sessions ADD COLUMN vault TEXT;
  `,
  // Who looked someone up, and which of their memories answered, is no longer kept: only when, for
  // the count on their page. The older record is deleted, not hidden.
  `
  CREATE TABLE answers (
    subject TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX answers_by_subject ON answers (subject, at);
  INSERT INTO answers (subject, at) SELECT subject, at FROM audit_entries;
  DROP TABLE audit_entries;
  `,
  // Being on the same server lets people read each other's shared memories unless a member chooses
  // "only people I approve". Approvals already given are kept for that choice.
  `
  ALTER TABLE members ADD COLUMN readers TEXT NOT NULL DEFAULT 'everyone' CHECK (readers IN ('everyone', 'approved'));
  `,
  // A memory a later one replaced: kept for its owner to restore or delete, read by nobody.
  `
  ALTER TABLE memories ADD COLUMN replaced_by TEXT;
  ALTER TABLE memories ADD COLUMN replaced_at INTEGER;
  `,
  // The announcement from Clonaar Memory's makers a member closed, by its id: the next one shows again.
  `
  ALTER TABLE members ADD COLUMN announcement_closed TEXT;
  `,
  // A member's photo, shown beside their name: a small JPEG, locked like the memories (base64).
  `
  CREATE TABLE photos (
    member TEXT PRIMARY KEY REFERENCES members (id) ON DELETE CASCADE,
    version TEXT NOT NULL,
    data TEXT NOT NULL
  ) STRICT;
  `,
  // The sign-in elsewhere a web session came from, for accounts a service once kept beside each
  // group's Clonaar Memory. Nothing writes it any more; it stays because databases already have it.
  `
  ALTER TABLE web_sessions ADD COLUMN via TEXT;
  CREATE INDEX web_sessions_by_via ON web_sessions (via);
  `,
  // Where each person's memories are kept in their own place: cards for the people they share with,
  // and which groups a shared memory is for (a JSON list; NULL is everyone they share with).
  `
  ALTER TABLE members ADD COLUMN elsewhere INTEGER NOT NULL DEFAULT 0 CHECK (elsewhere IN (0, 1));
  ALTER TABLE memories ADD COLUMN audience TEXT;
  `,
  // People a member does not share with, one way: they read none of the member's shared memories.
  `
  CREATE TABLE withheld (
    owner TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    person TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (owner, person)
  ) STRICT;
  CREATE INDEX withheld_by_person ON withheld (person);
  `,
  // A memory is private or shared, nothing between: one meant for only some groups becomes
  // private, the safe side, and the choice of groups is gone.
  `
  UPDATE memories SET placement = 'private', placed_by = 'owner' WHERE audience IS NOT NULL;
  ALTER TABLE memories DROP COLUMN audience;
  `,
  // Everyone on a server reads what each member shares, except people the member stopped sharing
  // with. A member who had chosen "only people I approve" stops sharing with everyone they had not
  // approved, so nobody gains a read they lacked; then the approvals and the choice are gone.
  `
  INSERT OR IGNORE INTO withheld (owner, person, created_at)
    SELECT owner.id, other.id, CAST(strftime('%s', 'now') AS INTEGER) * 1000
    FROM members AS owner JOIN members AS other ON other.id <> owner.id
    WHERE owner.readers = 'approved'
      AND NOT EXISTS (
        SELECT 1 FROM access
        WHERE access.owner = owner.id AND access.viewer = other.id AND access.state = 'approved'
      );
  DROP TABLE access;
  ALTER TABLE members DROP COLUMN readers;
  `,
];
