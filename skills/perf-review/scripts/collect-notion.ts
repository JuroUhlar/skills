// Collect one person's Notion pages and comments in a period, through Notion's hosted MCP server.
//
//   node collect-notion.ts [--token TOKEN_FILE] --from YYYY-MM-DD --to YYYY-MM-DD --out FILE [--user EMAIL_OR_ID]
//
// TOKEN_FILE comes from notion-login.ts; it defaults to NOTION_TOKEN_FILE from the environment or .env.local. The public Notion API sees only pages shared with an integration;
// the MCP server acts as the signed-in user, so it sees what they see. Read-only: calls only search, self/users, and comments.
// - pages_created / pages_edited: workspace search filtered to the user, one month at a time.
// - comments: the user's comments in the period, on those pages. Comments on other pages are missed.
import { closeSync, openSync, readFileSync, rmSync } from "node:fs";
import { parseArgs } from "node:util";
import { addDays, fatal, fetchJson, inPeriod, isMain, log, monthChunks, now, periodArgs, retryAfter, sleep, writeJson } from "./common.ts";
import { NOTION_MCP, requestToken, saveToken } from "./notion-login.ts";
import { notionToken, timestamp, type Day, type NotionFile, type NotionToken, type Period, type Timestamp } from "./records.ts";
import { array, boolean, isObject, nullable, object, parse, string, withDefault, type Infer } from "./schema.ts";

const USAGE = "usage: collect-notion.ts [--token TOKEN_FILE] --from YYYY-MM-DD --to YYYY-MM-DD --out FILE [--user EMAIL_OR_ID]";
const PAGE_SIZE = 50;

const REFRESH_MARGIN_MS = 5 * 60_000;
const readToken = (path: string) => parse(notionToken, JSON.parse(readFileSync(path, "utf8")), "token file");

/** A token valid for a few more minutes. Notion rotates refresh tokens, so two collectors (current and previous
 * period) must not refresh at once: a lock file serializes it, and a token the other one just saved is reused. */
async function freshToken(path: string): Promise<NotionToken> {
  const lock = `${path}.lock`;
  for (let waited = 0; ; waited++) {
    try {
      closeSync(openSync(lock, "wx"));
      break;
    } catch {
      if (waited >= 60) fatal(`${lock} has existed for a minute. Delete it if no other collect-notion.ts is running.`);
      await sleep(1000);
    }
  }
  try {
    const saved = readToken(path);
    if (saved.expires_at >= Date.now() + REFRESH_MARGIN_MS) return saved;
    if (!saved.refresh_token) fatal("The Notion token expired and has no refresh token. Run notion-login.ts again.");
    const t = await requestToken({ grant_type: "refresh_token", refresh_token: saved.refresh_token, client_id: saved.client_id });
    saveToken(path, t);
    return t;
  } finally {
    rmSync(lock, { force: true });
  }
}

// MCP over HTTP: JSON-RPC requests; replies come as JSON or as server-sent events.

const rpcReply = object({ id: withDefault(nullable(string), () => null), result: withDefault(nullable(object({
  content: withDefault(array(object({ type: string, text: withDefault(string, () => "") })), () => []),
  isError: withDefault(boolean, () => false),
})), () => null), error: withDefault(nullable(object({ message: string })), () => null) });

class Mcp {
  private session: string | null = null;
  private id = 0;
  private token: NotionToken;
  private readonly tokenPath: string;
  constructor(token: NotionToken, tokenPath: string) {
    this.token = token;
    this.tokenPath = tokenPath;
  }

  private async send(body: object): Promise<Response> {
    if (this.token.expires_at < Date.now() + REFRESH_MARGIN_MS) this.token = await freshToken(this.tokenPath);
    const res = await fetch(`${NOTION_MCP}/mcp`, {
      method: "POST",
      signal: AbortSignal.timeout(120_000),
      headers: {
        Authorization: `Bearer ${this.token.access_token}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream",
        ...(this.session ? { "mcp-session-id": this.session } : {}),
      },
      body: JSON.stringify(body),
    });
    if (res.status === 401) fatal("Notion rejected the token. Run notion-login.ts again.");
    this.session ??= res.headers.get("mcp-session-id");
    return res;
  }

  private async request(method: string, params: object): Promise<Infer<typeof rpcReply>> {
    const id = String(++this.id);
    for (let attempt = 1; ; attempt++) {
      let res: Response, text: string;
      try {
        res = await this.send({ jsonrpc: "2.0", id, method, params });
        text = await res.text();
      } catch (e) {
        if (attempt >= 6) throw new Error(`notion ${method} failed: ${String(e)}`, { cause: e });
        log(`  notion ${method}: ${String(e)}, retrying in ${10 * attempt}s`);
        await sleep(10_000 * attempt);
        continue;
      }
      const wait = retryAfter(res, attempt);
      if (wait !== null && attempt < 6) {
        log(`  notion ${method}: HTTP ${res.status}, retrying in ${wait}s`);
        await sleep(wait * 1000);
        continue;
      }
      if (!res.ok) throw new Error(`notion ${method}: HTTP ${res.status} ${text.slice(0, 300)}`);
      const messages = res.headers.get("content-type")?.includes("event-stream")
        ? text.split("\n").filter((l) => l.startsWith("data:") && l.slice(5).trim()).map((l) => JSON.parse(l.slice(5)) as unknown)
        : [JSON.parse(text) as unknown];
      const reply = messages.find((m) => isObject(m) && String(m.id) === id);
      if (reply === undefined) throw new Error(`notion ${method}: no reply in response`);
      const r = parse(rpcReply, reply, `notion ${method}`);
      if (r.error) throw new Error(`notion ${method}: ${r.error.message}`);
      return r;
    }
  }

  async connect(): Promise<void> {
    await this.request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "perf-review", version: "1" } });
    await (await this.send({ jsonrpc: "2.0", method: "notifications/initialized", params: {} })).text();
  }

  /** Call a tool and return its text output. */
  async call(name: string, args: object): Promise<string> {
    const r = await this.request("tools/call", { name, arguments: args });
    const text = (r.result?.content ?? []).map((c) => c.text).join("\n");
    if (r.result?.isError) throw new Error(`notion ${name}: ${text.slice(0, 300)}`);
    return text;
  }
}

// Search

const searchHit = object({
  id: string, title: withDefault(string, () => ""), url: withDefault(string, () => ""), type: withDefault(string, () => "page"),
  timestamp: withDefault(nullable(timestamp), () => null), path: withDefault(string, () => ""),
});
const searchResult = object({ results: withDefault(array(searchHit), () => []) });
const privatePageHit = object({ url: withDefault(string, () => ""), title: withDefault(string, () => "") });
const privatePagesResult = object({
  results: withDefault(array(privatePageHit), () => []),
  hasMore: withDefault(boolean, () => false),
  nextCursor: withDefault(nullable(string), () => null),
  next_cursor: withDefault(nullable(string), () => null),
});
const teamsResult = object({
  joinedTeams: withDefault(array(object({ id: string, in_trash: withDefault(boolean, () => false) })), () => []),
});
const notionUser = object({
  id: string,
  type: withDefault(string, () => "person"),
  name: withDefault(string, () => ""),
  email: withDefault(string, () => ""),
});
export type NotionUser = Infer<typeof notionUser>;
const usersResult = object({
  results: withDefault(array(notionUser), () => []),
  has_more: withDefault(boolean, () => false),
  next_cursor: withDefault(nullable(string), () => null),
});
type Page = NotionFile["pages_created"][number];

const toPage = (h: Infer<typeof searchHit>): Page => ({ id: h.id, title: h.title, url: h.url, type: h.type, last_edited: h.timestamp, path: h.path });

const NOTION_UUID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;

/** Normalize a Notion UUID or page URL to its lowercase 32-hex ID. */
export function normNotionId(idOrUrl: string): string {
  const m = /[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}/i.exec(idOrUrl);
  return (m ? m[0] : idOrUrl).replaceAll("-", "").toLowerCase();
}

/** Match a Notion workspace person by user UUID, email, or name. */
export function matchNotionUser(users: readonly NotionUser[], query: string): { match: NotionUser } | { error: string } {
  const q = query.trim().toLowerCase();
  if (!q) return { error: "empty Notion --user value" };
  const qNorm = NOTION_UUID.test(q) ? normNotionId(q) : null;
  const people = users.filter((u) => u.type === "person");
  for (const pred of [
    (u: NotionUser) => qNorm !== null && normNotionId(u.id) === qNorm,
    (u: NotionUser) => u.email.toLowerCase() === q,
    (u: NotionUser) => u.name.toLowerCase() === q,
  ]) {
    const hits = people.filter(pred);
    if (hits.length === 1 && hits[0]) return { match: hits[0] };
    if (hits.length > 1) return { error: `ambiguous Notion --user "${query}": ${hits.map((u) => `${u.name} <${u.email || u.id}>`).join(", ")}` };
  }
  if (people.length === 1 && people[0]) return { match: people[0] };
  if (people.length > 1) return { error: `ambiguous Notion --user "${query}": ${people.map((u) => `${u.name} <${u.email || u.id}>`).join(", ")}` };
  return { error: `Notion user "${query}" not found. Pass an email address, name, or user UUID.` };
}

async function resolveNotionUser(mcp: Mcp, query: string): Promise<NotionUser> {
  const trimmed = query.trim();
  const found: NotionUser[] = [];
  if (NOTION_UUID.test(trimmed)) {
    const res = parse(usersResult, JSON.parse(await mcp.call("notion-get-users", { user_id: trimmed })), "notion user");
    found.push(...res.results);
  } else {
    let cursor: string | null = null;
    for (;;) {
      const args: Record<string, unknown> = { query: trimmed, page_size: 100 };
      if (cursor) args.start_cursor = cursor;
      const res = parse(usersResult, JSON.parse(await mcp.call("notion-get-users", args)), "notion users");
      found.push(...res.results);
      if (!res.has_more || !res.next_cursor) break;
      cursor = res.next_cursor;
    }
  }
  const res = matchNotionUser(found, trimmed);
  if ("error" in res) fatal(res.error);
  return res.match;
}

/** True when a page sits in the user's Private sidebar or personal Home, not in a teamspace or shared tree. */
export function isPrivatePage(
  page: Pick<Page, "id" | "url" | "path">,
  privateIds: ReadonlySet<string>,
  privateTitles: ReadonlySet<string>,
  teamIds: ReadonlySet<string>,
): boolean {
  const id = normNotionId(page.id || page.url);
  if (teamIds.has(id)) return false;
  if (privateIds.has(id)) return true;
  const root = page.path.split(" / ")[0]?.trim() ?? "";
  return root === "Home" || (root !== "" && privateTitles.has(root));
}

async function listPrivateRoots(mcp: Mcp): Promise<{ ids: Set<string>; titles: Set<string> }> {
  const ids = new Set<string>();
  const titles = new Set<string>();
  let cursor: string | null = null;
  for (;;) {
    const args: Record<string, unknown> = { limit: 200 };
    if (cursor) args.cursor = cursor;
    const res = parse(privatePagesResult, JSON.parse(await mcp.call("notion-list-private-pages", args)), "notion private pages");
    for (const r of res.results) {
      if (r.url) ids.add(normNotionId(r.url));
      const t = r.title.trim();
      if (t) titles.add(t);
    }
    const next = res.nextCursor ?? res.next_cursor;
    if (!res.hasMore || !next) return { ids, titles };
    cursor = next;
  }
}

async function joinedTeamIds(mcp: Mcp): Promise<string[]> {
  const res = parse(teamsResult, JSON.parse(await mcp.call("notion-get-teams", {})), "notion teams");
  return res.joinedTeams.filter((t) => !t.in_trash).map((t) => t.id);
}

/** All pages matching one filter kind in a period; a full page of results is split in half, since search caps results. */
async function searchRange(mcp: Mcp, kind: "created" | "edited", p: Period, warnings: string[], userId: string, teamspaceIds?: readonly string[]): Promise<Page[]> {
  const filters: Record<string, unknown> = kind === "created"
    ? { created_by_user_ids: [userId], created_date_range: { start_date: p.from, end_date: p.to } }
    : { edited_by_user_ids: [userId], last_edited_date_range: { start_date: p.from, end_date: p.to } };
  if (teamspaceIds?.length) filters.teamspace_ids = teamspaceIds;
  const text = await mcp.call("notion-search", { query: "", filters, sort: kind === "created" ? "created" : "last_edited", page_size: PAGE_SIZE, max_highlight_length: 0 });
  const hits = parse(searchResult, JSON.parse(text), `notion search ${kind} ${p.from}`).results;
  if (hits.length < PAGE_SIZE || p.from === p.to) {
    if (hits.length >= PAGE_SIZE) warnings.push(`Pages ${kind} on ${p.from} may be incomplete: search returned its maximum of ${PAGE_SIZE} for one day.`);
    return hits.map(toPage);
  }
  const days = (Date.parse(`${p.to}T00:00:00Z`) - Date.parse(`${p.from}T00:00:00Z`)) / 86_400_000;
  const mid: Day = addDays(p.from, Math.floor(days / 2));
  return [...await searchRange(mcp, kind, { from: p.from, to: mid }, warnings, userId, teamspaceIds), ...await searchRange(mcp, kind, { from: addDays(mid, 1), to: p.to }, warnings, userId, teamspaceIds)];
}

async function searchAll(mcp: Mcp, kind: "created" | "edited", period: Period, warnings: string[], userId: string, teamspaceIds?: readonly string[]): Promise<Page[]> {
  const byId = new Map<string, Page>();
  for (const month of monthChunks(period)) for (const page of await searchRange(mcp, kind, month, warnings, userId, teamspaceIds)) byId.set(page.id, page);
  return [...byId.values()];
}

// Comments: the tool returns <discussion> and <comment> tags; self comments carry by-you="true",
// and every comment carries user-url="user://<uuid>/<email>" so another user's comments can be matched by UUID.

const attr = (tag: string, name: string): string | null => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? null;
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };
const decode = (s: string) => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e: string) => ENTITIES[e] ?? "");
export const htmlToText = (html: string) => decode(html.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).trim();

type Comment = NotionFile["comments"][number];
type DiscussionComment = NotionFile["discussions"][string][number];
type Discussion = { id: string; resolved: boolean; nextCursor: string | null; comments: { at: Timestamp; byYou: boolean; text: string }[] };

export function parseDiscussions(text: string, targetUserId?: string): { discussions: Discussion[]; omitted: number } {
  const body = (() => {
    try {
      const j: unknown = JSON.parse(text);
      return isObject(j) && typeof j.text === "string" ? j.text : text;
    } catch {
      return text;
    }
  })();
  const targetNorm = targetUserId ? normNotionId(targetUserId) : null;
  const discussions: Discussion[] = [];
  for (const [, open = "", inner = ""] of body.matchAll(/(<discussion\s[^>]*>)([\s\S]*?)<\/discussion>/g)) {
    const comments = [...inner.matchAll(/(<comment\s[^>]*>)([\s\S]*?)<\/comment>/g)].flatMap(([, tag = "", html = ""]) => {
      const at = attr(tag, "datetime");
      if (at === null) return [];
      const userUrl = attr(tag, "user-url");
      const byTarget = targetNorm !== null
        ? userUrl !== null && normNotionId(userUrl) === targetNorm
        : attr(tag, "by-you") === "true";
      return [{ at: parse(timestamp, at, "comment datetime"), byYou: byTarget, text: htmlToText(html) }];
    });
    discussions.push({ id: decode(attr(open, "id") ?? ""), resolved: attr(open, "resolved") === "true", nextCursor: decode(attr(open, "next-cursor") ?? "") || null, comments });
  }
  const head = /<discussions\s[^>]*>/.exec(body)?.[0] ?? "";
  const omitted = Number(attr(head, "total-count") ?? 0) - Number(attr(head, "shown-count") ?? 0);
  return { discussions, omitted: Math.max(0, omitted) };
}

async function commentsOn(mcp: Mcp, page: Page, period: Period, warnings: string[], discussions: Record<string, DiscussionComment[]>, targetUserId?: string): Promise<Comment[]> {
  const first = parseDiscussions(await mcp.call("notion-get-comments", { page_id: page.id, include_resolved: true }), targetUserId);
  if (first.omitted) warnings.push(`${first.omitted} discussions on "${page.title}" were not shown`);
  const out: Comment[] = [];
  for (const d of first.discussions) {
    const all = [...d.comments];
    for (let cursor = d.nextCursor; cursor; ) {
      const more = parseDiscussions(await mcp.call("notion-get-comments", { page_id: page.id, discussion_id: d.id, cursor, include_resolved: true }), targetUserId).discussions[0];
      all.push(...(more?.comments ?? []));
      cursor = more?.nextCursor ?? null;
    }
    const mine = all.filter((c) => c.byYou && inPeriod(c.at, period));
    if (mine.length && d.id) discussions[d.id] = all.map(({ at, byYou, text }) => ({ at, by_you: byYou, text }));
    for (const c of mine) {
      out.push({ page_id: page.id, page_title: page.title, page_url: page.url, discussion: d.id, at: c.at, resolved: d.resolved, text: c.text });
    }
  }
  return out;
}

async function main() {
  const { values } = parseArgs({ options: { token: { type: "string" }, from: { type: "string" }, to: { type: "string" }, out: { type: "string" }, user: { type: "string" } } });
  const { out, ...period } = periodArgs(values, USAGE);
  const tokenPath = values.token ?? process.env.NOTION_TOKEN_FILE;
  if (!tokenPath) fatal(`${USAGE}\nOr set NOTION_TOKEN_FILE. Get a token with notion-login.ts.`);
  const token = readToken(tokenPath);
  const mcp = new Mcp(token, tokenPath);
  await mcp.connect();

  const self = parse(object({ user: object({ name: string }) }), JSON.parse(await mcp.call("notion-get-self", {})), "notion self");
  const target = values.user ? await resolveNotionUser(mcp, values.user) : null;
  const user = target ? (target.name || target.email || target.id) : self.user.name;
  const searchUserId = target ? target.id : "me";
  const commentUserId = target?.id;
  log(`signed in to Notion as ${self.user.name}${target ? `; collecting Notion for ${user} (${target.id})` : ""}`);
  const warnings: string[] = [];
  const [{ ids: privateIds, titles: privateTitles }, teams] = await Promise.all([listPrivateRoots(mcp), joinedTeamIds(mcp)]);
  const teamIds = new Set<string>();
  if (teams.length) {
    for (const p of [...await searchAll(mcp, "created", period, warnings, searchUserId, teams), ...await searchAll(mcp, "edited", period, warnings, searchUserId, teams)]) {
      teamIds.add(normNotionId(p.id));
    }
  }
  const rawCreated = await searchAll(mcp, "created", period, warnings, searchUserId);
  const rawEdited = await searchAll(mcp, "edited", period, warnings, searchUserId);
  const skippedIds = new Set<string>();
  const keep = (p: Page) => {
    if (!isPrivatePage(p, privateIds, privateTitles, teamIds)) return true;
    skippedIds.add(normNotionId(p.id));
    return false;
  };
  const pagesCreated = rawCreated.filter(keep);
  const pagesEdited = rawEdited.filter(keep);
  log(`pages: ${pagesCreated.length} created, ${pagesEdited.length} edited (${skippedIds.size} private skipped)`);

  const pages = new Map([...pagesCreated, ...pagesEdited].map((p) => [p.id, p]));
  const comments: Comment[] = [];
  const discussions: Record<string, DiscussionComment[]> = {};
  for (const page of pages.values()) comments.push(...await commentsOn(mcp, page, period, warnings, discussions, commentUserId));
  comments.sort((a, b) => a.at.localeCompare(b.at));

  const file: NotionFile = {
    source: "notion", user, period, collected_at: now(),
    method: [
      target
        ? `Script through Notion's hosted MCP server, searching pages visible to ${self.user.name} filtered to ${user}.`
        : "Script through Notion's hosted MCP server, acting as the user.",
      "Private pages and personal Home views are excluded; only teamspace and shared pages are kept.",
      "Page timestamps are last-edited times; the search filter guarantees the created or edited range.",
      "Comments are only those on teamspace or shared pages the user created or edited in the period.",
      ...warnings,
    ].join(" "),
    pages_created: pagesCreated, pages_edited: pagesEdited, skipped_private: skippedIds.size, comments, discussions,
  };
  writeJson(out, file);
  log(`wrote ${out}: ${pagesCreated.length} pages created, ${pagesEdited.length} edited, ${comments.length} comments (${skippedIds.size} private skipped)`);
}

if (isMain(import.meta.url)) await main();
