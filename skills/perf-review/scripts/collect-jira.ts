// Collect Jira tickets one person implemented or reported in a period.
//
//   JIRA_SITE=acme.atlassian.net JIRA_EMAIL=... JIRA_API_TOKEN=... node collect-jira.ts --from YYYY-MM-DD --to YYYY-MM-DD --out FILE [--user EMAIL_OR_ID]
//
// - implemented: Done tickets assigned to the user, resolved in the period, with when work started
//   (the first move into an In Progress status, from the changelog).
// - reported: tickets the user created in the period, any status.
// Tickets are kept by UTC date, matching the other sources.
import { parseArgs } from "node:util";
import { addDays, earliest, env, fatal, fetchJson, inPeriod, isMain, isNonEmpty, log, now, periodArgs, writeJson } from "./common.ts";
import { timestamp, type JiraFile, type Period, type Ticket, type Timestamp } from "./records.ts";
import { array, boolean, nullable, number, object, parse, string, withDefault, type Infer } from "./schema.ts";

const USAGE = "usage: JIRA_SITE=... JIRA_EMAIL=... JIRA_API_TOKEN=... collect-jira.ts --from YYYY-MM-DD --to YYYY-MM-DD --out FILE [--user EMAIL_OR_ID]";
const FIELDS = ["summary", "issuetype", "status", "project", "created", "resolutiondate", "resolution", "priority", "parent"];

const named = nullable(object({ name: string }));
const issueShape = {
  key: string,
  fields: object({
    summary: withDefault(string, () => ""),
    issuetype: named,
    status: named,
    project: nullable(object({ key: string })),
    priority: named,
    parent: nullable(object({ key: string })),
    created: timestamp,
    resolutiondate: nullable(timestamp),
    resolution: named,
  }),
};
const issue = object(issueShape);
const history = object({ created: timestamp, items: array(object({ field: string, to: nullable(string) })) });
const changelog = object({ total: number, histories: array(history) });
const searchResponse = object({
  issues: array(object({ ...issueShape, changelog: withDefault(nullable(changelog), () => null) })),
  nextPageToken: nullable(string),
  isLast: nullable(boolean),
});
const changelogPage = object({ values: array(history), isLast: boolean });
const statuses = array(object({ id: string, statusCategory: object({ key: string }) }));
const jiraUser = object({
  accountId: string,
  displayName: withDefault(string, () => ""),
  emailAddress: withDefault(string, () => ""),
  accountType: withDefault(string, () => "atlassian"),
  active: withDefault(boolean, () => true),
});
export type JiraUser = Infer<typeof jiraUser>;
type History = Infer<typeof history>;

const JIRA_ACCOUNT_ID = /^(?:[0-9a-f]{24}|[0-9a-zA-Z_-]+:[0-9a-f-]{36})$/;

/** JQL RHS for assignee/reporter: currentUser() for self, or a quoted accountId (which may contain colons). */
export const jqlUser = (accountId: string | null): string => (accountId === null ? "currentUser()" : JSON.stringify(accountId));

/** Match a Jira Cloud user by accountId, email, or display name, ignoring app and customer accounts. */
export function matchJiraUser(users: readonly JiraUser[], query: string): { match: JiraUser } | { error: string } {
  const q = query.trim().toLowerCase();
  if (!q) return { error: "empty Jira --user value" };
  const people = users.filter((u) => u.accountType === "atlassian");
  const pick = (hits: JiraUser[]) => {
    const active = hits.filter((u) => u.active);
    return active.length ? active : hits;
  };
  for (const pred of [
    (u: JiraUser) => u.accountId.toLowerCase() === q,
    (u: JiraUser) => u.emailAddress.toLowerCase() === q,
    (u: JiraUser) => u.displayName.toLowerCase() === q,
  ]) {
    const hits = pick(people.filter(pred));
    if (hits.length === 1 && hits[0]) return { match: hits[0] };
    if (hits.length > 1) return { error: `ambiguous Jira --user "${query}": ${hits.map((u) => `${u.displayName} <${u.emailAddress || u.accountId}>`).join(", ")}` };
  }
  const fallback = pick(people);
  if (fallback.length === 1 && fallback[0]) return { match: fallback[0] };
  if (fallback.length > 1) return { error: `ambiguous Jira --user "${query}": ${fallback.map((u) => `${u.displayName} <${u.emailAddress || u.accountId}>`).join(", ")}` };
  return { error: `Jira user "${query}" not found. Pass an email address or accountId.` };
}

async function resolveJiraUser(site: string, auth: string, query: string): Promise<JiraUser> {
  const trimmed = query.trim();
  if (JIRA_ACCOUNT_ID.test(trimmed)) {
    return parse(jiraUser, await fetchJson(`https://${site}/rest/api/3/user?accountId=${encodeURIComponent(trimmed)}`, { headers: headers(auth) }), "jira user");
  }
  const found = parse(array(jiraUser), await fetchJson(`https://${site}/rest/api/3/user/search?query=${encodeURIComponent(trimmed)}&maxResults=50`, { headers: headers(auth) }), "jira user search");
  const res = matchJiraUser(found, trimmed);
  if ("error" in res) fatal(res.error);
  return res.match;
}

/** First time the ticket moved into a status in the In Progress category ("indeterminate" in the API). */
export function startedAt(histories: History[], inProgress: ReadonlySet<string>): Timestamp | null {
  const starts = histories.filter((h) => h.items.some((it) => it.field === "status" && it.to !== null && inProgress.has(it.to))).map((h) => h.created);
  return isNonEmpty(starts) ? earliest(starts) : null;
}

export function toTicket(site: string, i: Infer<typeof issue>, started: Timestamp | null = null): Ticket {
  const f = i.fields;
  return {
    key: i.key,
    summary: f.summary,
    type: f.issuetype?.name ?? null,
    status: f.status?.name ?? null,
    project: f.project?.key ?? null,
    priority: f.priority?.name ?? null,
    parent: f.parent?.key ?? null,
    created: f.created,
    started,
    resolved: f.resolutiondate,
    resolution: f.resolution?.name ?? null,
    url: `https://${site}/browse/${i.key}`,
  };
}

/** The full changelog; search embeds only the first page of a long one. */
async function fullHistory(site: string, auth: string, key: string, first: Infer<typeof changelog>): Promise<History[]> {
  if (first.histories.length >= first.total) return first.histories;
  const out: History[] = [];
  for (let startAt = 0; ; ) {
    const raw = await fetchJson(`https://${site}/rest/api/3/issue/${encodeURIComponent(key)}/changelog?startAt=${startAt}&maxResults=100`, { headers: headers(auth) });
    const page = parse(changelogPage, raw, `jira changelog ${key}`);
    out.push(...page.values);
    if (page.isLast || page.values.length === 0) return out;
    startAt += page.values.length;
  }
}

const headers = (auth: string) => ({ Authorization: `Basic ${auth}`, "Content-Type": "application/json", Accept: "application/json" });

/** `inProgress`: status ids to read start dates from the changelog; omit to skip the changelog. */
async function search(site: string, auth: string, jql: string, inProgress?: ReadonlySet<string>): Promise<Ticket[]> {
  const out: Ticket[] = [];
  let nextPageToken: string | null = null;
  for (;;) {
    const raw = await fetchJson(`https://${site}/rest/api/3/search/jql`, {
      method: "POST",
      headers: headers(auth),
      body: JSON.stringify({ jql, fields: FIELDS, maxResults: 100, ...(inProgress ? { expand: "changelog" } : {}), ...(nextPageToken ? { nextPageToken } : {}) }),
    });
    const page = parse(searchResponse, raw, "jira search");
    for (const i of page.issues) {
      const started = inProgress && i.changelog ? startedAt(await fullHistory(site, auth, i.key, i.changelog), inProgress) : null;
      out.push(toTicket(site, i, started));
    }
    if (page.isLast === true || !page.nextPageToken) return out;
    nextPageToken = page.nextPageToken;
  }
}

async function main() {
  const { values } = parseArgs({ options: { from: { type: "string" }, to: { type: "string" }, out: { type: "string" }, user: { type: "string" } } });
  const { out, ...period } = periodArgs(values, USAGE);
  const site = env("JIRA_SITE", "e.g. acme.atlassian.net").replace(/^https?:\/\//, "").replace(/\/$/, "");
  const email = env("JIRA_EMAIL", "your Atlassian account email");
  const token = env("JIRA_API_TOKEN", "create one at https://id.atlassian.com/manage-profile/security/api-tokens");
  const auth = Buffer.from(`${email}:${token}`).toString("base64");
  // Jira answers an unauthenticated search with an empty 200, so check the login first; /myself returns 401 instead.
  const me = parse(jiraUser, await fetchJson(`https://${site}/rest/api/3/myself`, { headers: headers(auth) }), "jira myself");
  const target = values.user ? await resolveJiraUser(site, auth, values.user) : null;
  const who = jqlUser(target?.accountId ?? null);
  const label = (target ?? me).displayName || (target ?? me).emailAddress || (target ?? me).accountId;
  log(`signed in as ${me.displayName || me.accountId}${target ? `; collecting Jira for ${label} (${target.accountId})` : ""}`);
  // JQL dates are midnight in the user's Jira time zone, so query a day wider on each side and keep tickets by UTC date.
  const wide: Period = { from: addDays(period.from, -1), to: addDays(period.to, 2) };

  const all = parse(statuses, await fetchJson(`https://${site}/rest/api/3/status`, { headers: headers(auth) }), "jira statuses");
  const inProgress = new Set(all.filter((s) => s.statusCategory.key === "indeterminate").map((s) => s.id));

  const implemented = (await search(site, auth, `assignee = ${who} AND statusCategory = Done AND resolved >= "${wide.from}" AND resolved < "${wide.to}" ORDER BY resolved`, inProgress))
    .filter((t) => inPeriod(t.resolved, period));
  const reported = (await search(site, auth, `reporter = ${who} AND created >= "${wide.from}" AND created < "${wide.to}" ORDER BY created`))
    .filter((t) => inPeriod(t.created, period));
  const file: JiraFile = { source: "jira", user: label, site, period, collected_at: now(), implemented, reported };
  writeJson(out, file);
  log(`wrote ${out}: ${implemented.length} implemented, ${reported.length} reported`);
}

if (isMain(import.meta.url)) await main();
