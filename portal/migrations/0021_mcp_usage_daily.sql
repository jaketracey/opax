-- Daily connector (MCP) usage, kept for good. The pool counters in community_limits are cleared about a
-- day after they expire, so they hold two days at most; these rows are never deleted (src/mcp-access.ts).
-- One row per UTC day, pool and count, as numbers only:
--   pool   shared (Claude's and ChatGPT's server addresses) | direct (every other caller without an
--          account) | member (a member key or a connected client)
--   count  requests | progress (queries to the Progress knowledge base)
-- Never an address, a network hash, a member, a tool, a query or an argument: the checks below leave no
-- column that could hold one.
CREATE TABLE IF NOT EXISTS mcp_usage_daily (
  utc_day TEXT NOT NULL CHECK(utc_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  pool TEXT NOT NULL CHECK(pool IN ('shared', 'direct', 'member')),
  count TEXT NOT NULL CHECK(count IN ('requests', 'progress')),
  hits INTEGER NOT NULL DEFAULT 0 CHECK(hits >= 0),
  PRIMARY KEY (utc_day, pool, count)
);
