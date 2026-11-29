// The current period's Slack messages and Notion comments as uniform items, each with the conversation
// it belongs to, for scoring (score-jev.ts) and highlight picking (prepare-batches.ts).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { prDiff, readJson, utcDay } from "./common.ts";
import { epochMs, githubFile, isReply, jevCriteria, jiraFile, notionFile, plainSlack, reactionsOn, scoreLine, slackFile, slackNames, slackThreadsFile, threadKey, type JevCriteria, type Pr, type ScoreLine, type Ticket, type Timestamp } from "./records.ts";
import { parse } from "./schema.ts";

/** `key`: the message's identity, so a thread's message is printed once across its items. */
export type ContextLine = { key: string; name: string; text: string; role: "thread start" | "earlier reply" | "page" };
export type Item = {
  id: string;
  source: "slack" | "notion";
  at: Timestamp;
  /** Where it was written, e.g. "#eng (thread reply)" or a Notion page title. */
  where: string;
  url: string;
  /** The conversation it belongs to: a Slack thread or a Notion discussion. Items sharing it are one effort. */
  thread: string;
  /** This message's identity, matching the `key` of its copy in a later item's context. */
  key: string;
  text: string;
  /** Facts about the PRs the message links and their tickets, from github.json and jira.json. */
  prs: string[];
  context: ContextLine[];
  /** Emoji reactions from others, e.g. {"joy": 3}. */
  reactions: Record<string, number>;
};

export const DEFAULT_CRITERIA = fileURLToPath(new URL("../references/jev-criteria.json", import.meta.url));
export const readCriteria = (path = DEFAULT_CRITERIA): JevCriteria => parse(jevCriteria, JSON.parse(readFileSync(path, "utf8")), path);
/** Each criterion's own standout floor, for standouts(). */
export const criteriaFloors = (criteria: JevCriteria): Record<string, number> =>
  Object.fromEntries(Object.entries(criteria).flatMap(([k, c]) => (c.floor === null ? [] : [[k, c.floor]])));

/** DIR/scores.jsonl from score-jev.ts, one line per item; if an item was scored twice, the later line wins. Empty without the file. */
export function readScores(dir: string): ScoreLine[] {
  const path = join(dir, "scores.jsonl");
  if (!existsSync(path)) return [];
  const lines = readFileSync(path, "utf8").split("\n").filter(Boolean).map((l, i) => parse(scoreLine, JSON.parse(l), `${path}:${i + 1}`));
  return [...new Map(lines.map((l) => [l.id, l])).values()];
}

const CONTEXT_CHARS = 1500;
const clip = (s: string) => (s.length > CONTEXT_CHARS ? `${s.slice(0, CONTEXT_CHARS)}…` : s);

const PR_LINK = /github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)/gi;
const TICKET_KEY = /\b[A-Z][A-Z0-9]+-\d+\b/gi;
const MAX_PRS = 6;

/** Looks up the PRs a message links and the tickets named in their title or branch. Without these facts a bare
 * "here's a PR" reads the same whether the work was assigned or self-started, and small or large; who reported the ticket,
 * whether it sits under an epic, whether it was created after the PR, and the PR's size tell them apart. `sameRepo` maps an old repo name to the
 * one github.json uses. */
export function prFacts(
  dir: string,
  person: string,
  sameRepo: ReadonlyMap<string, string> = new Map(),
  ignoreFiles: readonly RegExp[] = [],
): (text: string) => string[] {
  const github = readJson(join(dir, "current", "github.json"), githubFile);
  const jira = readJson(join(dir, "current", "jira.json"), jiraFile);
  if (!github) return () => [];
  const full = (r: string) => (r.includes("/") ? r : `${github.org}/${r}`).toLowerCase();
  const renamed = new Map([...sameRepo].map(([from, into]) => [full(from), full(into)]));
  const prs = new Map<string, { pr: Pr; mine: boolean }>();
  for (const pr of github.reviewed) prs.set(`${pr.repo.toLowerCase()}#${pr.number}`, { pr, mine: false });
  for (const pr of github.authored) prs.set(`${pr.repo.toLowerCase()}#${pr.number}`, { pr, mine: true });
  const tickets = new Map<string, { ticket: Ticket; reported: boolean }>();
  for (const ticket of jira?.implemented ?? []) tickets.set(ticket.key, { ticket, reported: false });
  for (const ticket of jira?.reported ?? []) tickets.set(ticket.key, { ticket, reported: true });
  const days = (from: Timestamp, to: Timestamp) => Math.round((epochMs(to) - epochMs(from)) / 86_400_000);
  const when = (n: number) => (n === 0 ? "the same day as the PR" : `${Math.abs(n)} day${Math.abs(n) === 1 ? "" : "s"} ${n > 0 ? "after" : "before"} the PR was opened`);

  return (text) => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const [, repo = "", number = ""] of text.matchAll(PR_LINK)) {
      const key = `${renamed.get(repo.toLowerCase()) ?? repo.toLowerCase()}#${number}`;
      const found = prs.get(key);
      if (!found || seen.has(key) || out.length >= MAX_PRS) continue;
      seen.add(key);
      const { pr, mine } = found;
      if (!mine) {
        out.push(`${pr.repo}#${pr.number} "${pr.title}", opened by ${pr.author.login ?? "a colleague"} and reviewed by ${person}.`);
        continue;
      }
      const keys = new Set(`${pr.title} ${pr.head_ref}`.match(TICKET_KEY)?.map((k) => k.toUpperCase()));
      const about = [...keys].flatMap((k) => {
        const t = tickets.get(k);
        if (!t) return [];
        const by = t.reported ? `reported by ${person}` : "reported by someone else";
        const epic = t.ticket.parent ? `under epic ${t.ticket.parent}` : "not under an epic";
        return [`ticket ${k} "${t.ticket.summary}" was ${by}, ${epic}, created ${when(days(pr.created_at, t.ticket.created))}`];
      });
      const diff = prDiff(pr, ignoreFiles);
      out.push(`${pr.repo}#${pr.number} "${pr.title}", opened by ${person} on ${utcDay(pr.created_at)}, +${diff.additions}/-${diff.deletions} lines in ${pr.changed_files} file${pr.changed_files === 1 ? "" : "s"}${about.length ? `; ${about.join("; ")}` : ""}.`);
    }
    return out;
  };
}

/** `before`: how many messages just above a thread reply to include, besides the thread's first message.
 * `sameRepo`: old repo name to the one github.json uses, for PR links to renamed repos. */
export function loadItems(
  dir: string,
  before = 3,
  sameRepo: ReadonlyMap<string, string> = new Map(),
  ignoreFiles: readonly RegExp[] = [],
): { items: Item[]; person: string; missingThreads: number } {
  const slack = readJson(join(dir, "current", "slack.json"), slackFile);
  const threads = readJson(join(dir, "current", "slack-threads.json"), slackThreadsFile);
  const notion = readJson(join(dir, "current", "notion.json"), notionFile);
  const items: Item[] = [];
  let missingThreads = 0;
  const names = slackNames(threads);
  // The thread's display name, so the person reads the same in every message; the Slack handle only as a fallback.
  if (slack && !names.has(slack.user_id)) names.set(slack.user_id, slack.user);
  const plain = (text: string) => clip(plainSlack(text, names));
  const person = (slack && names.get(slack.user_id)) ?? notion?.user ?? "the reviewed person";
  const facts = prFacts(dir, person, sameRepo, ignoreFiles);

  for (const m of slack?.messages ?? []) {
    const context: ContextLine[] = [];
    if (isReply(m) && m.thread_ts) {
      const thread = threads?.threads[threadKey(m.channel_id, m.thread_ts)];
      if (thread === undefined) missingThreads++;
      else {
        const [root, ...rest] = thread;
        if (root) context.push({ key: threadKey(m.channel_id, root.ts), name: root.name, text: plain(root.text), role: "thread start" });
        for (const r of rest.filter((r) => r.ts < m.ts).slice(-before)) context.push({ key: threadKey(m.channel_id, r.ts), name: r.name, text: plain(r.text), role: "earlier reply" });
      }
    }
    const reactions = reactionsOn(m, threads) ?? {};
    items.push({ id: m.permalink, source: "slack", at: m.at, where: `#${m.channel}${isReply(m) ? " (thread reply)" : ""}`, url: m.permalink, thread: threadKey(m.channel_id, m.thread_ts ?? m.ts), key: threadKey(m.channel_id, m.ts), text: plainSlack(m.text, names), prs: facts(m.text), context, reactions });
  }
  const notionByDiscussion = new Map<string, { at: Timestamp; by_you: boolean; text: string }[]>();
  for (const c of notion?.comments ?? []) {
    if (!c.discussion) continue;
    notionByDiscussion.set(c.discussion, [...(notionByDiscussion.get(c.discussion) ?? []), { at: c.at, by_you: true, text: c.text }]);
  }
  for (const c of notion?.comments ?? []) {
    const id = `${c.discussion || c.page_url}@${c.at}`;
    const context: ContextLine[] = [{ key: `page:${c.page_url}`, name: "page", text: c.page_title, role: "page" }];
    const thread = c.discussion ? (notion?.discussions[c.discussion] ?? notionByDiscussion.get(c.discussion)) : undefined;
    if (thread?.length) {
      const sorted = [...thread].sort((a, b) => a.at.localeCompare(b.at));
      const [root, ...rest] = sorted;
      const who = (byYou: boolean) => (byYou ? person : "a colleague");
      if (root && root.at < c.at) context.push({ key: `${c.discussion}@${root.at}`, name: who(root.by_you), text: clip(root.text), role: "thread start" });
      for (const r of rest.filter((r) => r.at < c.at).slice(-before)) {
        context.push({ key: `${c.discussion}@${r.at}`, name: who(r.by_you), text: clip(r.text), role: "earlier reply" });
      }
    }
    items.push({
      id, source: "notion", at: c.at, where: `Notion comment on "${c.page_title}"`, url: c.page_url, thread: c.discussion || id, key: id, text: c.text, prs: facts(c.text),
      context, reactions: {},
    });
  }
  items.sort((a, b) => a.at.localeCompare(b.at));
  return { items, person, missingThreads };
}

/** The item as one block of text: the conversation first, then the person's message, marked as the one to judge.
 * `shown`: keys of messages already printed above, for later items of one thread; they are skipped, and this item's are added. */
export function renderItem(item: Item, person: string, shown?: Set<string>): string {
  const lines = [`${item.where}, ${item.at.slice(0, 10)}. The reviewed person is ${person}.`, ""];
  for (const c of item.context) {
    if (shown?.has(c.key)) continue;
    shown?.add(c.key);
    lines.push(c.role === "page" ? `Page: ${c.text}` : `${c.role === "thread start" ? "Thread start" : "Earlier reply"}, by ${c.name}:\n${c.text}`, "");
  }
  shown?.add(item.key);
  lines.push(`Final message, by ${person} (the one to rate):`, item.text);
  if (item.prs.length) lines.push("", "Linked PRs:", ...item.prs.map((p) => `- ${p}`));
  const reactions = Object.entries(item.reactions);
  if (reactions.length) lines.push("", `Colleagues reacted with: ${reactions.map(([k, n]) => `:${k}: ×${n}`).join(", ")}`);
  return lines.join("\n");
}

/** Defaults for standouts(): the top 5% of each criterion, if scoring at least 1 of 3. */
export const STANDOUT_PERCENT = 5, STANDOUT_FLOOR = 1;

/** Item id to the criteria it stands out on: in the criterion's top `percent` and scoring at least `floor` (of 3), or the
 * criterion's own floor from `floors` if higher. A fixed score cut-off alone would pick many items for criteria Jev scores
 * generously and none for strict ones; a criterion's own floor keeps only the strong ones where precision matters more. */
export function standouts(lines: readonly ScoreLine[], percent: number, floor: number, floors: Readonly<Record<string, number>> = {}): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const k of new Set(lines.flatMap((l) => Object.keys(l.scores)))) {
    const sorted = lines.map((l) => l.scores[k] ?? 0).sort((a, b) => b - a);
    const cut = Math.max(floor, floors[k] ?? 0, sorted[Math.max(1, Math.ceil((sorted.length * percent) / 100)) - 1] ?? Infinity);
    for (const l of lines) if ((l.scores[k] ?? 0) >= cut) out.set(l.id, [...(out.get(l.id) ?? []), k]);
  }
  return out;
}
