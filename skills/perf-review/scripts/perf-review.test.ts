// Run: node --test 'skills/perf-review/scripts/*.test.ts'
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { reactionGroup, build, githubMetrics, jiraMetrics, monthly, notionMetrics, render, reviewStart, histogram, mergeRepos, summarizeScores } from "./build-report.ts";
import { toRecord } from "./collect-github.ts";
import { jqlUser, matchJiraUser, startedAt, toTicket } from "./collect-jira.ts";
import { htmlToText, isPrivatePage, matchNotionUser, normNotionId, parseDiscussions } from "./collect-notion.ts";
import { loadItems, prFacts, readCriteria, readScores, renderItem, standouts } from "./items.ts";
import { threadError } from "./collect-slack-threads.ts";
import { combine, questions } from "./score-jev.ts";
import { channelKind, matchSlackUser, threadOf } from "./collect-slack.ts";
import { automatedReason, cleanBodyChars, globToRegExp, inPeriod, isBot, isIgnoredDiffFile, isLockfile, median, monthChunks, percentile, prDiff, utcDay, weekdayHoursBetween } from "./common.ts";
import { batchTexts, pickItems } from "./prepare-batches.ts";
import { saveToken } from "./notion-login.ts";
import {
  day, highlights, isDay, plainSlack, withFiles, isTimestamp, toTimestamp, period, review, type Day, type GithubFile, type MergedPr, type Pr, type Review,
  type Ticket, type Timestamp,
} from "./records.ts";
import { array, literal, nullable, number, object, parse, ParseError, string, withDefault } from "./schema.ts";
import { jevCriteria } from "./records.ts";

const d = (s: string): Day => {
  assert.ok(isDay(s), s);
  return s;
};
const t = (s: string): Timestamp => {
  assert.ok(isTimestamp(s), s);
  return s;
};
const YEAR = { from: d("2026-01-01"), to: d("2026-12-31") };
const ME = { login: "me", type: "User" };
const who = (login: string, type = "User") => ({ login, type });
const dir = () => mkdtempSync(join(tmpdir(), "perf-review-"));

const merged = (over: Partial<MergedPr> = {}): MergedPr => ({
  repo: "acme/app", number: 1, url: "https://github.com/acme/app/pull/1", title: "Add export", author: ME, state: "MERGED",
  created_at: t("2026-03-01T10:00:00Z"), merged_at: t("2026-03-02T10:00:00Z"), closed_at: null, additions: 30, deletions: 10,
  changed_files: 2, head_ref: "feat/export", labels: [], body_chars: null, files: [], ready_for_review_at: [], review_requests: [], reviews: [], comments: [],
  truncated: [], ...over,
});
const open = (over: Partial<Pr> = {}): Pr => ({ ...merged(), state: "OPEN", merged_at: null, author: who("bob"), ...over });
const comment = (login: string, over: { type?: string; kind?: "comment" | "inline"; at?: string } = {}) =>
  ({ ...who(login, over.type), at: t(over.at ?? "2026-03-01T12:00:00Z"), kind: over.kind ?? "comment" });
const submitted = (login: string, at: string, state: Exclude<Review["state"], "PENDING"> = "APPROVED", body = 0): Review =>
  ({ ...who(login), state, at: t(at), body_chars: body, inline_comments: 0 });
const pending = (login: string): Review => ({ ...who(login), state: "PENDING", at: null, body_chars: 0, inline_comments: 0 });
const gh = (authored: MergedPr[] = [], reviewed: Pr[] = []): GithubFile =>
  ({ source: "github", user: "me", org: "acme", period: YEAR, collected_at: t("2026-12-31T00:00:00Z"), authored, reviewed });

describe("schema", () => {
  it("parses declared fields and drops unknown ones", () => {
    const s = object({ a: string, b: nullable(number), c: withDefault(array(literal("x", "y")), () => []) });
    assert.deepEqual(parse(s, { a: "1", b: undefined, extra: true }), { a: "1", b: null, c: [] });
  });
  it("reports the path of a bad value", () => {
    assert.throws(() => parse(object({ list: array(object({ n: number })) }), { list: [{ n: 1 }, { n: "2" }] }), (e: unknown) =>
      e instanceof ParseError && e.message.startsWith("list[1].n: expected number"));
  });
  it("gives every record its own default", () => {
    const s = array(object({ tags: withDefault(array(string), () => []) }));
    const [a, b] = parse(s, [{}, {}]);
    a?.tags.push("x");
    assert.deepEqual(b?.tags, []);
  });
  it("ignores inherited properties", () => {
    assert.throws(() => parse(object({ toString: string }), {}), ParseError);
  });
});

describe("records", () => {
  it("rejects impossible dates without throwing anything else", () => {
    for (const bad of ["2026-02-30", "2026-13-01", "2026-00-10", "2026-01-32", "26-01-01"]) assert.equal(isDay(bad), false, bad);
    assert.throws(() => parse(day, "2026-13-01"), ParseError);
  });
  it("rejects a period that ends before it starts", () => {
    assert.throws(() => parse(period, { from: "2026-02-01", to: "2026-01-01" }), ParseError);
  });
  it("accepts ISO and Jira timestamps, rejects others", () => {
    assert.ok(isTimestamp("2026-03-01T10:00:00Z") && isTimestamp("2026-03-01T10:00:00.123+0000") && isTimestamp("2026-03-01T10:00:00-05:00"));
    for (const bad of ["2026-03-01", "2026-03-01T10:00:00", "yesterday", "2026-13-01T10:00:00Z"]) assert.equal(isTimestamp(bad), false, bad);
  });
  it("requires a timestamp on submitted reviews only", () => {
    assert.deepEqual(parse(review, { login: "a", type: "User", state: "PENDING", at: null, body_chars: 0, inline_comments: 0 }).at, null);
    assert.throws(() => parse(review, { login: "a", type: "User", state: "APPROVED", at: null, body_chars: 0, inline_comments: 0 }), ParseError);
  });
  it("rejects highlights with typos or non-https links", () => {
    const ok = { title: "x", why: "y", tags: ["initiative"], at: "2026-03-01", source: "slack", links: [{ label: "#eng", url: "https://x.slack.com/a" }] };
    assert.equal(parse(highlights, [ok]).length, 1);
    assert.throws(() => parse(highlights, [{ ...ok, link: [] }]), /unknown field link/);
    assert.throws(() => parse(highlights, [{ ...ok, links: [{ label: "x", url: "javascript:alert(1)" }] }]), ParseError);
  });
});

describe("dates", () => {
  it("splits periods on calendar months, inclusive", () => {
    assert.deepEqual(monthChunks({ from: d("2026-01-16"), to: d("2026-03-05") }), [
      { from: "2026-01-16", to: "2026-01-31" }, { from: "2026-02-01", to: "2026-02-28" }, { from: "2026-03-01", to: "2026-03-05" }]);
    assert.deepEqual(monthChunks({ from: d("2025-12-20"), to: d("2026-01-02") }), [{ from: "2025-12-20", to: "2025-12-31" }, { from: "2026-01-01", to: "2026-01-02" }]);
  });
  it("converts offsets to UTC days, including Jira's +0000 form", () => {
    assert.ok(inPeriod(t("2025-12-31T23:30:00-05:00"), { from: d("2026-01-01"), to: d("2026-01-31") }));
    assert.equal(utcDay(t("2026-03-01T00:30:00.000+0100")), "2026-02-28");
    assert.equal(inPeriod(null, YEAR), false);
  });
  it("buckets by month from the period start", () => {
    assert.deepEqual(monthly([t("2026-02-01T00:00:00Z"), t("2026-02-09T00:00:00Z"), t("2027-01-01T00:00:00Z")], YEAR, (x) => x).slice(0, 3), [0, 2, 0]);
  });
  it("takes medians of odd, even, and empty lists", () => {
    assert.equal(median([3, 1, 2]), 2);
    assert.equal(median([4, 1, 3, 2]), 2.5);
    assert.equal(median([]), null);
  });
  it("counts weekday-only hours, skipping Saturday and Sunday UTC", () => {
    // 2026-03-06 is Friday, 2026-03-09 is Monday
    assert.equal(weekdayHoursBetween(t("2026-03-06T20:00:00Z"), t("2026-03-09T10:00:00Z")), 14);
    assert.equal(weekdayHoursBetween(t("2026-03-07T10:00:00Z"), t("2026-03-08T18:00:00Z")), 0);
    assert.equal(percentile([10, 20, 30, 40, 50, 60, 70, 80, 90, 100], 0.9), 90);
    assert.equal(percentile([], 0.9), null);
  });
});

describe("lockfiles, generated files, and PR bodies", () => {
  it("excludes lockfiles, generated/vendored files, and --ignore-files globs from PR diff sizes", () => {
    assert.ok(isLockfile("pnpm-lock.yaml") && isLockfile("sub/package-lock.json") && isLockfile("gradle.lockfile"));
    assert.equal(isLockfile("src/lock.ts"), false);
    for (const p of [
      "node_modules/prettier/index.mjs", "lib/go/apiv4/oas_json_gen.go", "lib/signal_fields_generated.json",
      "ios/FingerprintApi.g.swift", "android/FingerprintApi.g.kt", "tests/__snapshots__/a.test.ts.snap",
      ".github/actions/sync/dist/index.js", "pkg/api.pb.go",
    ]) assert.ok(isIgnoredDiffFile(p), p);
    for (const p of ["src/index.ts", "scripts/build.ts", "mintlify/docs.json"]) assert.equal(isIgnoredDiffFile(p), false, p);
    const extra = [globToRegExp("data/*.txt"), globToRegExp("mintlify/reference/*.json")];
    assert.ok(isIgnoredDiffFile("data/easylist.txt", extra));
    assert.ok(isIgnoredDiffFile("mintlify/reference/api.json", extra));
    assert.equal(isIgnoredDiffFile("data/sub/a.txt", extra), false);
    const diff = prDiff(merged({
      additions: 1530, deletions: 510,
      files: [
        { path: "pnpm-lock.yaml", additions: 1000, deletions: 500 },
        { path: "lib/oas_gen.go", additions: 300, deletions: 0 },
        { path: "data/easylist.txt", additions: 200, deletions: 0 },
        { path: "src/a.ts", additions: 30, deletions: 10 },
      ],
    }), extra);
    assert.deepEqual(diff, { additions: 30, deletions: 10, lines: 40 });
    assert.equal(cleanBodyChars("<!-- template hint -->\n  "), 0);
    assert.equal(cleanBodyChars("<!-- hint -->Fix race condition"), 18);
  });
});

describe("bots and automation", () => {
  it("detects bots by type, name, list, and extra logins", () => {
    for (const [login, type] of [["dependabot[bot]", null], ["renovate", null], ["some-ci-bot", null], ["app", "Bot"], ["fp-github-infra-robot", null], ["team-actions-runner", null]] as const) {
      assert.ok(isBot({ login, type }), login);
    }
    assert.ok(isBot({ login: null, type: null }));
    for (const login of ["alice", "robotics-fan", "botanist"]) assert.equal(isBot(who(login)), false, login);
    assert.ok(isBot(who("deploy-user"), new Set(["deploy-user"])));
  });
  it("flags release and dependency PRs, not human release PRs", () => {
    assert.ok(automatedReason(merged({ head_ref: "changeset-release/main", title: "Version Packages" })));
    assert.ok(automatedReason(merged({ title: "chore(deps): bump foo from 1 to 2" })));
    assert.ok(automatedReason(merged({ author: who("github-actions", "Bot") })));
    assert.equal(automatedReason(merged({ title: "chore(release): cut 2.0 with migration notes" })), null);
    assert.equal(automatedReason(merged({ title: "Release v2.0" })), null);
  });
  it("counts coding-agent PRs as the user's, even when the user also reviewed them", () => {
    const agent = merged({ author: who("copilot-swe-agent", "Bot"), reviews: [submitted("me", "2026-03-02T00:00:00Z")] });
    const g = githubMetrics(gh([agent], [agent]));
    assert.equal(g.metrics.merged_prs, 1);
    assert.equal(g.details?.["automated PRs left out of the numbers"]?.length, 0);
  });
  it("applies extra bot logins at report time", () => {
    const p = open({ author: who("deploy-user"), reviews: [submitted("me", "2026-03-02T00:00:00Z")] });
    assert.equal(githubMetrics(gh([], [p])).metrics.reviewed_prs, 1);
    assert.equal(githubMetrics(gh([], [p]), new Set(["deploy-user"])).metrics.reviewed_prs, 0);
  });
});

describe("notion comments", () => {
  it("reads discussions, your comments, cursors, and omitted counts", () => {
    const body = JSON.stringify({ text: `<discussions total-count="3" shown-count="2">
<discussion id="discussion://p/b/d1" resolved="true" next-cursor="c1"><comment datetime="2026-03-01T10:00:00.000Z">Theirs</comment><comment datetime="2026-03-02T10:00:00.000Z" by-you="true">Mine &amp; <b>bold</b><br />next</comment></discussion>
<discussion id="discussion://p/b/d2" resolved="false"><comment datetime="2026-03-03T10:00:00.000Z">x</comment></discussion></discussions>` });
    const { discussions, omitted } = parseDiscussions(body);
    assert.equal(omitted, 1);
    assert.equal(discussions.length, 2);
    assert.deepEqual(discussions[0]?.comments.map((c) => [c.byYou, c.text]), [[false, "Theirs"], [true, "Mine & bold\nnext"]]);
    assert.equal(discussions[0]?.nextCursor, "c1");
    assert.equal(discussions[0]?.resolved, true);
  });
  it("matches another user's Notion comments by user-url when targetUserId is given", () => {
    const body = `<discussions total-count="1" shown-count="1">
<discussion id="d1" resolved="false">
<comment user-url="user://1f9d872b-594c-8184-8fde-000265131b0b/dan@acme.com" datetime="2026-03-01T10:00:00.000Z">Dan's note</comment>
<comment user-url="user://829a1ce6-388b-434b-b870-f2fc08dde657/me@acme.com" datetime="2026-03-01T11:00:00.000Z" by-you="true">My reply</comment>
</discussion></discussions>`;
    const { discussions } = parseDiscussions(body, "1f9d872b594c81848fde000265131b0b");
    assert.deepEqual(discussions[0]?.comments.map((c) => [c.byYou, c.text]), [[true, "Dan's note"], [false, "My reply"]]);
  });
  it("matches Notion users by UUID, email, or name, ignoring bots and rejecting ambiguity", () => {
    const users = [
      { id: "1f9d872b-594c-8184-8fde-000265131b0b", type: "person", name: "Dan McNulty", email: "dan@acme.com" },
      { id: "22222222-2222-2222-2222-222222222222", type: "person", name: "Dan Pavlov", email: "dp@acme.com" },
      { id: "33333333-3333-3333-3333-333333333333", type: "bot", name: "Dan", email: "" },
    ];
    assert.deepEqual(matchNotionUser(users, "dan@acme.com"), { match: users[0] });
    assert.deepEqual(matchNotionUser(users, "1f9d872b594c81848fde000265131b0b"), { match: users[0] });
    assert.deepEqual(matchNotionUser([users[0]!, users[2]!], "Dan"), { match: users[0] });
    const amb = matchNotionUser(users, "Dan");
    assert.ok("error" in amb);
    assert.match(amb.error, /ambiguous/);
    const none = matchNotionUser([], "nobody");
    assert.ok("error" in none);
    assert.match(none.error, /not found/);
  });
  it("keeps typographic quotes as Notion stores them", () => {
    assert.equal(htmlToText("it’s &quot;ok&quot;"), "it’s \"ok\"");
  });
  it("excludes private Notion pages and Home views, but keeps teamspace and shared pages", () => {
    const privateIds = new Set([normNotionId("https://app.notion.com/p/37902f125ebd80928c94c7c2ba2ab6d6?pvs=204")]);
    const privateTitles = new Set(["Work summaries and promotions", "Archive"]);
    const teamIds = new Set([normNotionId("11111111-2222-3333-4444-555555555555")]);
    assert.equal(isPrivatePage({ id: "37902f12-5ebd-8092-8c94-c7c2ba2ab6d6", url: "", path: "" }, privateIds, privateTitles, teamIds), true);
    assert.equal(isPrivatePage({ id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", url: "", path: "Work summaries and promotions / Self-review" }, privateIds, privateTitles, teamIds), true);
    assert.equal(isPrivatePage({ id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", url: "", path: "Home" }, privateIds, privateTitles, teamIds), true);
    assert.equal(isPrivatePage({ id: "11111111-2222-3333-4444-555555555555", url: "", path: "Archive" }, privateIds, privateTitles, teamIds), false);
    assert.equal(isPrivatePage({ id: "cccccccc-cccc-cccc-cccc-cccccccccccc", url: "", path: "Incident Management Playbook" }, privateIds, privateTitles, teamIds), false);
    const nm = notionMetrics({
      source: "notion", user: "me", period: YEAR, collected_at: null, method: null,
      pages_created: [{ id: "1", title: "RFC", url: "https://notion.so/1", type: "page", last_edited: t("2026-03-01T00:00:00Z"), path: "Eng" }],
      pages_edited: [], skipped_private: 3, comments: [], discussions: {},
    });
    assert.equal(nm.details?.["Notion pages created"]?.length, 1);
    assert.match(nm.caveats.join(), /excluded 3 private pages/);
  });
});

describe("collect-slack-threads errors", () => {
  it("records only gone threads, stops on auth errors, and retries the rest", () => {
    assert.deepEqual(["thread_not_found", "channel_not_found", "missing_scope", "invalid_auth", "ratelimited", "internal_error"].map(threadError),
      ["gone", "gone", "auth", "auth", "retry", "retry"]);
  });
});

describe("saveToken", () => {
  it("leaves the token file readable only by the user, even when replacing a looser one", () => {
    const path = join(dir(), "token.json");
    writeFileSync(path, "{}", { mode: 0o644 });
    saveToken(path, { client_id: "c", access_token: "a", refresh_token: "r", expires_at: 1 });
    assert.equal(statSync(path).mode & 0o777, 0o600);
  });
});

describe("withFiles", () => {
  it("labels attached files so a file-only message isn't blank", () => {
    assert.equal(withFiles("", [{ name: "image.png", title: "image.png", pretty_type: "PNG" }]), "(PNG: image.png)");
    assert.equal(withFiles("look", [{ name: "a.gif", title: "Party", pretty_type: "GIF" }, { name: "", title: "", pretty_type: "" }]), "look (GIF: Party, a.gif) (file)");
    assert.equal(withFiles("plain", []), "plain");
  });
  it("falls back to attachment summaries only when the message is otherwise blank", () => {
    assert.equal(withFiles("", [], [{ fallback: "shared a GIF" }]), "(shared a GIF)");
    assert.equal(withFiles(" \n", [], [{ fallback: " shared a GIF " }]), "(shared a GIF)");
    assert.equal(withFiles("see link", [], [{ fallback: "Example page" }]), "see link");
  });
});

describe("plainSlack", () => {
  it("turns Slack markup into the text people see", () => {
    const names = new Map([["U1", "Ana"]]);
    assert.equal(plainSlack("<@U1> see <https://x.io/a|the doc> and <https://x.io/b> in <#C1|eng>, <!here> &amp; <@U9> <@S1>", names),
      "@Ana see the doc (https://x.io/a) and https://x.io/b in #eng, @here & @someone @team");
    assert.equal(plainSlack("<@U9|> <#C1|> <!subteam^S1|> <!date^1700000000^{date_short}|Nov 14, 2023>", names), "@someone #channel @team Nov 14, 2023");
  });
});

describe("jev scores", () => {
  it("ranks items per criterion and counts each criterion's top 5% as standouts", () => {
    const line = (url: string, insight: number, humor: number, text = "x") => ({ id: url, source: "slack" as const, at: t("2026-03-01T00:00:00Z"), where: "#c", url, text, model: "jev", scores: { insight, humor }, confidence: { insight: 1, humor: 1 }, parts: {} });
    const s = summarizeScores([line("a", 0.2, 2.1), line("b", 2.4, 0), line("c", 2, 0.1)], 2);
    assert.deepEqual(s.top.insight?.map((i) => i.url), ["b", "c"]);
    assert.deepEqual(s.strong, { insight: 1, humor: 1 });
    const all = summarizeScores([line("a", 0.2, 2.1), line("b", 2.4, 0, "z".repeat(400)), line("c", 2, 0.1)], Infinity, {}, {}, undefined, YEAR);
    assert.deepEqual(all.top.insight?.map((i) => i.url), ["b"]);
    assert.equal(all.top.insight?.[0]?.text.length, 281);
    assert.deepEqual(all.monthly?.insight?.slice(0, 4), [0, 0, 1, 0]);
  });
  it("handles no scores, scores all below the floor, and ties at the cut-off", () => {
    const line = (id: string, insight: number) => ({ id, source: "slack" as const, at: t("2026-03-01T00:00:00Z"), where: "#c", url: id, text: "x", model: "jev", scores: { insight }, confidence: {}, parts: {} });
    assert.equal(standouts([], 5, 1).size, 0);
    assert.equal(standouts([line("a", 0.9), line("b", 0.5)], 50, 1).size, 0);
    assert.deepEqual([...standouts([line("a", 2), line("b", 2), line("c", 1.5), line("d", 1)], 25, 1).keys()], ["a", "b"]);
  });
  it("reads scores.jsonl with the later line winning for an item scored twice", () => {
    const base = dir();
    const score = (insight: number) => JSON.stringify({ id: "x", source: "slack", at: "2026-02-02T00:00:00Z", where: "#c", url: "https://x", text: "x", model: "jev", scores: { insight }, confidence: {}, parts: {} });
    writeFileSync(join(base, "scores.jsonl"), `${score(0.5)}\n${score(2.5)}\n`);
    assert.deepEqual(readScores(base).map((l) => l.scores.insight), [2.5]);
    assert.deepEqual(readScores(dir()), []);
  });
  it("every criterion has a summary for the report", () => {
    for (const [k, c] of Object.entries(readCriteria())) assert.ok(c.summary, k);
  });
  it("picks each criterion's top percent, above a floor", () => {
    const line = (id: string, insight: number, captain: number) => ({ id, source: "slack" as const, at: t("2026-03-01T00:00:00Z"), where: "#c", url: id, text: "x", model: "jev", scores: { insight, captain }, confidence: {}, parts: {} });
    const lines = [line("a", 2.5, 0.1), line("b", 2.0, 0.2), line("c", 0.3, 1.4), line("d", 0.2, 0.9)];
    assert.deepEqual([...standouts(lines, 50, 1)], [["a", ["insight"]], ["b", ["insight"]], ["c", ["captain"]]]);
  });
});

describe("criteria with parts", () => {
  const criteria = parse(jevCriteria, {
    insight: { instructions: "i", criteria: ["0", "1"] },
    initiative: { parts: { origin: { instructions: "o", criteria: ["0", "1"] }, size: { instructions: "s", criteria: ["0", "1"] } }, floor: 2 },
  });
  it("asks each part separately and scores the criterion as its lowest part", () => {
    assert.deepEqual(Object.keys(questions(criteria)), ["insight", "initiative_origin", "initiative_size"]);
    const got = combine(criteria, { insight: { score: 1.5, confidence: 0.9 }, initiative_origin: { score: 2.8, confidence: 0.7 }, initiative_size: { score: 0.4, confidence: 0.6 } });
    assert.deepEqual(got, { scores: { insight: 1.5, initiative: 0.4 }, confidence: { insight: 0.9, initiative: 0.6 }, parts: { initiative_origin: 2.8, initiative_size: 0.4 } });
  });
  it("rejects a criterion with both a question and parts, or neither", () => {
    assert.throws(() => parse(jevCriteria, { x: { instructions: "i", criteria: ["0"], parts: { a: { instructions: "a", criteria: ["0"] } } } }), ParseError);
    assert.throws(() => parse(jevCriteria, { x: { summary: "only a summary" } }), ParseError);
  });
  it("keeps only items above a criterion's own floor", () => {
    const line = (id: string, initiative: number) => ({ id, source: "slack" as const, at: t("2026-03-01T00:00:00Z"), where: "#c", url: id, text: "x", model: "jev", scores: { initiative }, confidence: {}, parts: {} });
    const lines = [line("a", 2.4), line("b", 1.6), line("c", 0.2), line("d", 0.1)];
    assert.deepEqual([...standouts(lines, 50, 1).keys()], ["a", "b"]);
    assert.deepEqual([...standouts(lines, 50, 1, { initiative: 2 }).keys()], ["a"]);
  });
});

describe("mergeRepos", () => {
  it("counts a replaced repo as its successor in every metric", () => {
    const g = gh([merged({ repo: "org/documentation" }), merged({ url: "u2", repo: "org/docs" })]);
    const m = githubMetrics(mergeRepos({ ...g, org: "org" }, new Map([["documentation", "docs"]])));
    assert.equal(m.metrics.repos_contributed, 1);
    assert.deepEqual(m.lists?.["Repos (your merged PRs)"], [["org/docs", 2]]);
  });
});

describe("histogram", () => {
  it("buckets values by lower bound, with an open last bucket", () => {
    assert.deepEqual(histogram([0, 9, 10, 99, 100, 5000], [0, 10, 100], "lines"), { buckets: ["0–9", "10–99", "100+ lines"], counts: [2, 2, 2] });
    assert.deepEqual(histogram([0.5, 2, 7.9, 24, 90], [0, 2, 8, 24, 72], "h", true), { buckets: ["<2 h", "2–8 h", "8–24 h", "24–72 h", "72+ h"], counts: [1, 2, 0, 1, 1] });
  });
});

describe("github metrics", () => {
  it("counts comments received from people, including review bodies", () => {
    const p = merged({
      comments: [comment("alice"), comment("alice", { kind: "inline" }), comment("me"), comment("ci", { type: "Bot" })],
      reviews: [submitted("bob", "2026-03-01T13:00:00Z", "COMMENTED", 50), submitted("bob", "2026-03-01T14:00:00Z", "COMMENTED")],
    });
    const m = githubMetrics(gh([p])).metrics;
    assert.equal(m.comments_per_pr, 3); // the empty COMMENTED review only wraps the inline comment, so it isn't one more
  });
  it("counts PRs with change requests or pre-approval comment reviews, ignoring post-approval replies and bots", () => {
    const cr = merged({ url: "u1", reviews: [submitted("bob", "2026-03-01T13:00:00Z", "CHANGES_REQUESTED"), submitted("bob", "2026-03-01T14:00:00Z", "APPROVED")] });
    const preComment = merged({ url: "u2", reviews: [submitted("bob", "2026-03-01T13:00:00Z", "COMMENTED"), submitted("bob", "2026-03-01T14:00:00Z", "APPROVED")] });
    const postComment = merged({ url: "u3", reviews: [submitted("bob", "2026-03-01T13:00:00Z", "APPROVED"), submitted("bob", "2026-03-01T14:00:00Z", "COMMENTED")] });
    const byBot = merged({ url: "u4", reviews: [submitted("lint-bot", "2026-03-01T13:00:00Z", "CHANGES_REQUESTED")] });
    const m = githubMetrics(gh([cr, preComment, postComment, byBot])).metrics;
    assert.equal(m.prs_with_feedback_before_approval_pct, 50); // cr and preComment count; postComment and bot don't
  });
  it("averages comments per PR, not a median that is usually 0", () => {
    const discussed = merged({ comments: [comment("alice"), comment("alice"), comment("bob")] });
    const quiet = [merged({ url: "u2" }), merged({ url: "u3" })];
    const m = githubMetrics(gh([discussed, ...quiet])).metrics;
    assert.equal(m.comments_per_pr, 1);
  });
  it("leaves automated PRs out of the numbers but lists them once", () => {
    const bot = merged({ url: "u2", head_ref: "changeset-release/main", title: "Version Packages" });
    const g = githubMetrics(gh([merged(), bot], [bot]));
    assert.equal(g.metrics.merged_prs, 1);
    assert.equal(g.details?.["automated PRs left out of the numbers"]?.length, 1);
  });
  it("measures time to merge from ready for review", () => {
    const p = merged({ created_at: t("2026-03-01T00:00:00Z"), ready_for_review_at: [t("2026-03-03T00:00:00Z")], merged_at: t("2026-03-03T06:00:00Z") });
    assert.equal(githubMetrics(gh([p])).metrics.median_hours_to_merge, 6);
  });
  it("counts reviewed PRs, comments, and wait time; ignores pending reviews", () => {
    const p = open({
      created_at: t("2026-03-01T00:00:00Z"),
      review_requests: [{ reviewer: "me", type: "User", at: t("2026-03-02T00:00:00Z") }],
      reviews: [submitted("me", "2026-03-02T05:00:00Z", "COMMENTED", 20), submitted("me", "2026-03-02T06:00:00Z", "COMMENTED"),
        submitted("me", "2026-03-03T00:00:00Z"), pending("me")],
    });
    const m = githubMetrics(gh([], [p])).metrics;
    assert.equal(m.median_hours_to_first_review, 5);
    assert.equal(m.p90_hours_to_first_review, 5);
    assert.equal(m.reviewed_within_24h_pct, 100);
    assert.equal(m.reviewed_prs, 1);
    assert.equal(m.direct_review_requests, 1);
    assert.equal(m.people_requesting_your_review, 1);
    assert.equal(m.substantive_reviews_pct, 100);
    assert.equal(m.review_comments_per_pr, 1);
  });
  it("tracks PR description coverage, substantive review share, and +add/-del diff cells excluding lockfiles", () => {
    const p1 = merged({ url: "u1", additions: 5020, deletions: 10, body_chars: 42, files: [{ path: "yarn.lock", additions: 5000, deletions: 0 }, { path: "a.ts", additions: 20, deletions: 10 }] });
    const p2 = merged({ url: "u2", additions: 100, deletions: 0, body_chars: 0, files: [{ path: "b.ts", additions: 100, deletions: 0 }] });
    const rBare = open({ url: "r1", reviews: [submitted("me", "2026-03-02T00:00:00Z", "APPROVED", 0)] });
    const rComment = open({ url: "r2", reviews: [submitted("me", "2026-03-02T00:00:00Z", "APPROVED", 25)] });
    const g = githubMetrics(gh([p1, p2], [rBare, rComment]));
    assert.equal(g.metrics.median_pr_diff_lines, 65);
    assert.equal(g.metrics.p90_pr_diff_lines, 100);
    assert.equal(g.metrics.pr_description_pct, 50);
    assert.equal(g.metrics.substantive_reviews_pct, 50);
    assert.deepEqual(g.details?.["merged PRs"]?.map((r) => r.lines), [{ add: 20, del: 10 }, { add: 100, del: 0 }]);
  });
  it("skips wait time when the first review was before the period", () => {
    const p = open({ created_at: t("2025-12-20T00:00:00Z"), reviews: [submitted("me", "2025-12-21T00:00:00Z", "COMMENTED", 5), submitted("me", "2026-01-05T00:00:00Z")] });
    const m = githubMetrics(gh([], [p])).metrics;
    assert.equal(m.median_hours_to_first_review, null);
    assert.equal(m.reviewed_prs, 1);
  });
  it("starts the review wait at the right moment", () => {
    const late = open({ created_at: t("2026-03-01T00:00:00Z"), review_requests: [{ reviewer: "me", type: "User", at: t("2026-03-05T00:00:00Z") }] });
    assert.equal(reviewStart(late, "me", t("2026-03-02T00:00:00Z")), "2026-03-01T00:00:00Z");
    const draft = open({
      created_at: t("2026-03-01T00:00:00Z"), ready_for_review_at: [t("2026-03-04T00:00:00Z")],
      review_requests: [{ reviewer: "me", type: "User", at: t("2026-03-01T01:00:00Z") }, { reviewer: "team", type: "Team", at: t("2026-03-04T00:00:00Z") }],
    });
    assert.equal(reviewStart(draft, "me", t("2026-03-05T00:00:00Z")), "2026-03-04T00:00:00Z");
  });
});

describe("collect-github toRecord", () => {
  const conn = <T>(nodes: T[], totalCount = nodes.length) => ({ totalCount, nodes });
  const a = (login: string, __typename = "User") => ({ login, __typename });
  const node = {
    number: 7, url: "https://github.com/acme/app/pull/7", title: "x", body: "<!-- hint -->Summary", createdAt: t("2026-03-01T00:00:00Z"), mergedAt: null, closedAt: null,
    state: "OPEN" as const, additions: 1, deletions: 2, changedFiles: 1, headRefName: "b", repository: { nameWithOwner: "acme/app" }, author: a("bob"),
    labels: { nodes: [{ name: "bug" }] },
    files: conn([{ path: "a.ts", additions: 1, deletions: 2 }]),
    comments: conn([{ author: a("me"), createdAt: t("2026-03-01T01:00:00Z") }], 101),
    reviews: conn([
      { author: a("me"), state: "COMMENTED" as const, submittedAt: t("2026-03-01T02:00:00Z"), body: " 👍 ", comments: { totalCount: 1 } },
      { author: a("me"), state: "PENDING" as const, submittedAt: null, body: "", comments: { totalCount: 0 } },
    ]),
    reviewThreads: conn([{ comments: conn([{ author: null, createdAt: t("2026-03-01T03:00:00Z") }], 51) }]),
    timelineItems: conn([
      { __typename: "ReadyForReviewEvent", createdAt: t("2026-03-01T00:30:00Z"), requestedReviewer: null },
      { __typename: "ReviewRequestedEvent", createdAt: t("2026-03-01T00:40:00Z"), requestedReviewer: { __typename: "Team", login: null, slug: "core" } },
    ]),
  };
  it("flattens comments, reviews, events, and truncation", () => {
    const r = toRecord(node);
    assert.deepEqual(r.comments.map((c) => [c.login, c.kind]), [["me", "comment"], [null, "inline"]]);
    assert.deepEqual(r.reviews.map((x) => [x.state, x.at, x.body_chars]), [["COMMENTED", "2026-03-01T02:00:00Z", 1], ["PENDING", null, 0]]);
    assert.deepEqual(r.ready_for_review_at, ["2026-03-01T00:30:00Z"]);
    assert.deepEqual(r.review_requests, [{ reviewer: "core", type: "Team", at: "2026-03-01T00:40:00Z" }]);
    assert.deepEqual(r.truncated, ["comments", "thread_comments"]);
  });
});

describe("slack", () => {
  const ch = { id: "C1", name: "x", is_im: false, is_mpim: false, is_private: null, is_channel: false, is_group: false, is_archived: false, is_ext_shared: false };
  it("classifies channels and fails closed", () => {
    assert.equal(channelKind({ ...ch, is_im: true, is_private: true }), "dm");
    assert.equal(channelKind({ ...ch, is_mpim: true, is_private: true }), "group_dm");
    assert.equal(channelKind({ ...ch, is_private: true, is_channel: true }), "private_channel");
    assert.equal(channelKind({ ...ch, is_private: false, is_channel: true }), "public");
    assert.equal(channelKind(ch), "unknown");
    assert.equal(channelKind({ ...ch, is_channel: true }), "unknown");
  });
  it("reads the thread from a permalink", () => {
    assert.equal(threadOf("https://x.slack.com/archives/C1/p1?thread_ts=1767348484.123456&cid=C1"), "1767348484.123456");
    assert.equal(threadOf("https://x.slack.com/archives/C1/p1"), null);
    assert.equal(threadOf("not a url"), null);
  });
  it("matches Slack users by @handle, ID, or name and prefers active over deleted", () => {
    const members = [
      { id: "U1", name: "dan", real_name: "Dan Old", deleted: true, profile: { display_name: "Dan", email: "" } },
      { id: "U2", name: "dan", real_name: "Dan McNulty", deleted: false, profile: { display_name: "Dan M", email: "dan@acme.com" } },
      { id: "U3", name: "ilya.t", real_name: "Ilya T", deleted: false, profile: { display_name: "Ilya", email: "ilya@acme.com" } },
      { id: "U4", name: "ilya.p", real_name: "Ilya P", deleted: false, profile: { display_name: "Ilya", email: "ilyap@acme.com" } },
    ];
    assert.deepEqual(matchSlackUser(members, "@dan"), { match: { user_id: "U2", user: "dan" } });
    assert.deepEqual(matchSlackUser(members, "u3"), { match: { user_id: "U3", user: "ilya.t" } });
    assert.deepEqual(matchSlackUser(members, "dan@acme.com"), { match: { user_id: "U2", user: "dan" } });
    const amb = matchSlackUser(members, "Ilya");
    assert.ok("error" in amb);
    assert.match(amb.error, /ambiguous/);
    const none = matchSlackUser(members, "ghost");
    assert.ok("error" in none);
    assert.match(none.error, /not found/);
  });
});

describe("jira", () => {
  const ticket = (key: string, resolution: string | null, resolved = "2026-03-01T00:00:00.000+0000", started: string | null = "2026-02-01T00:00:00.000+0000"): Ticket => ({
    key, summary: "s", type: "Task", status: "Done", project: "A", priority: null, parent: null,
    created: t("2026-01-01T00:00:00.000+0000"), started: started === null ? null : t(started), resolved: t(resolved), resolution, url: "u" });
  it("leaves won't-do, duplicate, and out-of-period tickets out of implemented", () => {
    const j = jiraMetrics({ source: "jira", user: null, site: "x", period: YEAR, collected_at: t("2026-12-31T00:00:00Z"),
      implemented: [ticket("A-1", "Done"), ticket("A-2", "Won't Do"), ticket("A-3", "Duplicate"), ticket("A-4", null), ticket("A-5", "Done", "2027-01-01T01:00:00.000+0000")], reported: [] });
    assert.equal(j.metrics.tickets_implemented, 2);
    assert.equal(j.caveats.length, 2); // won't-do dropped, unknown resolution
  });
  it("measures weekday days from first In Progress to done, counting tickets that never started as 2 hours", () => {
    // 2026-02-02 is Monday; 2026-02-07..08 is a weekend.
    const j = jiraMetrics({ source: "jira", user: null, site: "x", period: YEAR, collected_at: t("2026-12-31T00:00:00Z"),
      implemented: [
        ticket("A-1", "Done", "2026-02-04T12:00:00.000+0000", "2026-02-02T00:00:00.000+0000"), // 2.5 weekdays
        ticket("A-2", "Done", "2026-02-09T00:00:00.000+0000", "2026-02-06T00:00:00.000+0000"), // Fri -> Mon = 1 weekday
        ticket("A-3", "Done", "2026-03-01T00:00:00.000+0000", "2026-02-02T00:00:00.000+0000"), // 20 weekdays
        ticket("A-4", "Done", "2026-03-01T00:00:00.000+0000", null), // 2 hours = 0.08 days
      ], reported: [] });
    assert.equal(j.metrics.median_days_to_done, 1.8); // median of 0.08, 1, 2.5, 20
    assert.match(j.caveats.join(), /1 of 4 .* 2 hours/);
  });
  it("counts reported tickets resolved by others within the period, excluding won't-do and self-implemented", () => {
    const j = jiraMetrics({ source: "jira", user: null, site: "x", period: YEAR, collected_at: t("2026-12-31T00:00:00Z"),
      implemented: [ticket("A-1", "Done")],
      reported: [
        ticket("A-1", "Done"), // implemented by user
        ticket("A-2", "Done"), // resolved by someone else in period
        ticket("A-3", "Won't Do"), // not done
        ticket("A-4", "Done", "2027-01-15T00:00:00.000+0000"), // resolved after period
      ] });
    assert.equal(j.metrics.tickets_reported, 4);
    assert.equal(j.metrics.tickets_reported_resolved_by_others, 1);
  });
  it("formats JQL users and matches Jira users by email, name, or accountId", () => {
    assert.equal(jqlUser(null), "currentUser()");
    assert.equal(jqlUser("712020:abc-123"), '"712020:abc-123"');
    const users = [
      { accountId: "712020:1", displayName: "Ilya Taratukhin", emailAddress: "ilya.t@acme.com", accountType: "atlassian", active: true },
      { accountId: "712020:2", displayName: "Ilya Penyaev", emailAddress: "ilya.p@acme.com", accountType: "atlassian", active: true },
      { accountId: "712020:3", displayName: "Automation", emailAddress: "", accountType: "app", active: true },
    ];
    assert.deepEqual(matchJiraUser(users, "ilya.t@acme.com"), { match: users[0] });
    assert.deepEqual(matchJiraUser([users[0]!, users[2]!], "Ilya"), { match: users[0] });
    const amb = matchJiraUser(users, "Ilya");
    assert.ok("error" in amb);
    assert.match(amb.error, /ambiguous/);
    const none = matchJiraUser([users[2]!], "Automation");
    assert.ok("error" in none);
    assert.match(none.error, /not found/);
  });
  it("starts the clock at the first move into an In Progress status", () => {
    const h = (at: string, to: string) => ({ created: t(at), items: [{ field: "status", to }] });
    const inProgress = new Set(["3"]);
    assert.equal(startedAt([h("2026-02-05T00:00:00.000+0000", "3"), h("2026-02-02T00:00:00.000+0000", "3"), h("2026-02-01T00:00:00.000+0000", "1")], inProgress), "2026-02-02T00:00:00.000+0000");
    assert.equal(startedAt([h("2026-02-01T00:00:00.000+0000", "10008")], inProgress), null);
  });
  it("maps API issues to tickets", () => {
    const tk = toTicket("acme.atlassian.net", { key: "A-1", fields: { summary: "s", issuetype: { name: "Bug" }, status: null, project: { key: "A" },
      priority: null, parent: null, created: t("2026-02-01T00:00:00.000+0000"), resolutiondate: null, resolution: null } });
    assert.equal(tk.url, "https://acme.atlassian.net/browse/A-1");
    assert.equal(tk.type, "Bug");
  });
});

describe("files and report", () => {
  const write = (path: string, data: unknown) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(data));
  };
  const slack = (messages: unknown[]) => ({ source: "slack", user_id: "U", user: "me", team: "t", team_url: "", period: YEAR,
    collected_at: "2026-12-31T00:00:00Z", skipped_non_public: { dm: 2 }, messages });
  const message = (ts: string, at: string, channel_id: string, thread_ts: string | null, text = "a message long enough to keep in a batch") =>
    ({ ts, at, channel_id, channel: channel_id, archived: false, shared: false, thread_ts, permalink: "https://x.slack.com/p", text });

  it("counts Slack messages in the period by UTC day, replies by thread", () => {
    const base = dir();
    write(join(base, "current", "slack.json"), slack([
      message("1.1", "2026-02-01T10:00:00Z", "C1", null), message("2.1", "2026-02-01T11:00:00Z", "C1", "1.1"),
      message("3.1", "2026-05-01T11:00:00Z", "C2", "0.5"), message("4.1", "2027-01-01T00:30:00Z", "C2", "0.5"),
    ]));
    const s = build(base).sources.slack?.current;
    assert.deepEqual(s?.metrics, { messages: 3, threads_started_per_100_messages: 33.3, active_channels: 2, mentions_received: null, people_mentioning_you: null, appreciation_per_100_messages: null, laughs_per_100_messages: null });
    assert.deepEqual(s?.monthly?.messages?.slice(0, 5), [0, 2, 0, 0, 1]);
  });
  it("groups reactions into laughs, appreciation, and the rest", () => {
    const groups = (names: string[]) => names.map(reactionGroup);
    assert.deepEqual(groups(["joy", "rolling_on_the_floor_laughing", "laughing", "sweat_smile"]), ["laugh", "laugh", "laugh", "laugh"]);
    assert.deepEqual(groups(["thankyou", "raised_hands", "+1", "fireball", "tada", "party_blob", "extreme-teamwork", "gratitude-thank-you", "100"]), Array(9).fill("appreciation"));
    assert.deepEqual(groups(["eyes", "white_check_mark", "heavy_plus_sign", "one", "b", "ack-2", "very-sadge", "lgtm"]), Array(8).fill("other"));
    assert.deepEqual(groups(["face_with_rolling_eyes", "side_eye", "disagree", "broken_heart", "dumpster_fire", "rainbow", "four_leaf_clover", "lollipop", "joystick", "-1"]), Array(10).fill("other"));
    assert.deepEqual(groups(["yess", "agree", "heart", "star-struck", "joy_cat"]), ["appreciation", "appreciation", "appreciation", "appreciation", "laugh"]);
  });
  it("counts reactions and @mentions others left in the user's threads", () => {
    const base = dir();
    write(join(base, "current", "slack.json"), slack([message("1770000000.0", "2026-02-01T10:00:00Z", "C1", null), message("1770000100.0", "2026-02-01T11:00:00Z", "C1", null)]));
    write(join(base, "current", "slack-threads.json"), { source: "slack-threads", user_id: "U", collected_at: "2026-12-31T00:00:00Z",
      threads: {
        "C1/1770000000.0": [
          { ts: "1770000000.0", user_id: "U", name: "me", text: "x <@U>", reactions: { joy: 3, "+1": 1, "+1::skin-tone-2": 1, eyes: 2, "handshake::skin-tone-2::skin-tone-5": 1 } },
          { ts: "1770000010.0", user_id: "U2", name: "Ann", text: "hey <@U> thoughts?" },
          { ts: "1770000020.0", user_id: "U2", name: "Ann", text: "ping again <@U>" },
          { ts: "1770000030.0", user_id: "U3", name: "Bob", text: "<@U|me> can you look?" },
        ],
        "C1/1770000100.0": [{ ts: "1770000100.0", user_id: "U", name: "me", text: "y" }],
      } });
    const s = build(base).sources.slack?.current;
    assert.equal(s?.metrics.laughs_per_100_messages, 150);
    assert.equal(s?.metrics.appreciation_per_100_messages, 100);
    assert.equal(s?.metrics.mentions_received, 3);
    assert.equal(s?.metrics.people_mentioning_you, 2);
    assert.equal(s?.lists?.["Reactions you received"], undefined);
    assert.match(renderItem(loadItems(base).items[0] ?? assert.fail(), "me"), /Colleagues reacted with: :joy: ×3, :\+1: ×2, :eyes: ×2, :handshake: ×1$/);
  });
  it("gives a thread reply the thread start and the replies just above it", () => {
    const base = dir();
    write(join(base, "current", "slack.json"), slack([message("5.0", "2026-02-01T10:00:00Z", "C1", "1.0", "my answer")]));
    const line = (ts: string, name: string) => ({ ts, user_id: null, name, text: `msg ${ts}` });
    write(join(base, "current", "slack-threads.json"), { source: "slack-threads", user_id: "U", collected_at: "2026-12-31T00:00:00Z",
      threads: { "C1/1.0": [line("1.0", "Ann"), line("2.0", "Bob"), line("3.0", "Cy"), line("4.0", "Di"), line("5.0", "me"), line("6.0", "Ed")] } });
    const { items, missingThreads } = loadItems(base, 2);
    assert.equal(missingThreads, 0);
    const first = items[0];
    assert.ok(first);
    assert.deepEqual(first.context.map((c) => `${c.role}:${c.name}`), ["thread start:Ann", "earlier reply:Cy", "earlier reply:Di"]);
    assert.match(renderItem(first, "me"), /Thread start, by Ann:\nmsg 1\.0[\s\S]*Final message, by me \(the one to rate\):\nmy answer$/);
  });
  it("describes linked PRs with their tickets, so assigned and self-started work read differently", () => {
    const base = dir();
    const tk = (key: string, created: string, parent: string | null): Ticket => ({ key, summary: `about ${key}`, type: "Task", status: "Done", project: "A", priority: null, parent,
      created: t(created), started: null, resolved: null, resolution: null, url: "u" });
    write(join(base, "current", "github.json"), gh(
      [merged({ number: 1, title: "AB-1 Add export", head_ref: "ab-2-export" }), merged({ repo: "acme/new", number: 7, title: "Fix typo", head_ref: "fix" })],
      [open({ number: 3, title: "Their change" })]));
    write(join(base, "current", "jira.json"), { source: "jira", site: "x", period: YEAR, collected_at: "2026-12-31T00:00:00Z",
      implemented: [tk("AB-1", "2026-02-20T00:00:00.000+0000", "AB-100")], reported: [tk("AB-2", "2026-03-03T00:00:00.000+0000", null)] });
    const facts = prFacts(base, "Me", new Map([["old", "new"]]));
    assert.deepEqual(facts("see github.com/acme/app/pull/1 and https://github.com/acme/app/pull/1/files, https://github.com/ACME/old/pull/7, github.com/acme/app/pull/3, github.com/acme/app/pull/99"), [
      `acme/app#1 "AB-1 Add export", opened by Me on 2026-03-01, +30/-10 lines in 2 files; ticket AB-1 "about AB-1" was reported by someone else, under epic AB-100, created 9 days before the PR was opened; ticket AB-2 "about AB-2" was reported by Me, not under an epic, created 2 days after the PR was opened.`,
      'acme/new#7 "Fix typo", opened by Me on 2026-03-01, +30/-10 lines in 2 files.',
      'acme/app#3 "Their change", opened by bob and reviewed by Me.',
    ]);
    assert.deepEqual(prFacts(dir(), "Me")("github.com/acme/app/pull/1"), []);
  });
  it("gives a Notion comment earlier messages in the same discussion and linked PR facts", () => {
    const base = dir();
    write(join(base, "current", "github.json"), gh([merged({ number: 1, title: "Add export" })]));
    write(join(base, "current", "notion.json"), {
      source: "notion", user: "Me", period: YEAR, method: null,
      comments: [
        { page_title: "Spec", page_url: "https://notion.so/p", discussion: "d1", at: "2026-02-01T12:00:00Z", text: "See github.com/acme/app/pull/1" },
        { page_title: "Spec", page_url: "https://notion.so/p", discussion: "d2", at: "2026-02-02T10:00:00Z", text: "first note" },
        { page_title: "Spec", page_url: "https://notion.so/p", discussion: "d2", at: "2026-02-02T11:00:00Z", text: "follow up" },
      ],
      discussions: {
        d1: [
          { at: "2026-02-01T10:00:00Z", by_you: false, text: "How should this work?" },
          { at: "2026-02-01T11:00:00Z", by_you: false, text: "Maybe via export?" },
          { at: "2026-02-01T12:00:00Z", by_you: true, text: "See github.com/acme/app/pull/1" },
        ],
      },
    });
    const { items } = loadItems(base, 2);
    const first = items.find((i) => i.thread === "d1");
    const last = items.find((i) => i.text === "follow up");
    assert.ok(first && last);
    assert.deepEqual(first.context.map((c) => `${c.role}:${c.name}:${c.text}`), [
      "page:page:Spec",
      "thread start:a colleague:How should this work?",
      "earlier reply:a colleague:Maybe via export?",
    ]);
    assert.equal(first.prs.length, 1);
    assert.match(first.prs[0] ?? "", /acme\/app#1 "Add export"/);
    assert.deepEqual(last.context.map((c) => `${c.role}:${c.name}:${c.text}`), [
      "page:page:Spec",
      "thread start:Me:first note",
    ]);
  });
  it("calls the person by their thread display name, not their Slack handle", () => {
    const base = dir();
    write(join(base, "current", "slack.json"), slack([message("2.0", "2026-02-01T10:00:00Z", "C1", "1.0", "mine")]));
    write(join(base, "current", "slack-threads.json"), { source: "slack-threads", user_id: "U", collected_at: "2026-12-31T00:00:00Z",
      threads: { "C1/1.0": [{ ts: "1.0", user_id: "U", name: "Display Me", text: "start" }, { ts: "2.0", user_id: "U", name: "Display Me", text: "mine" }] } });
    assert.equal(loadItems(base).person, "Display Me");
  });
  it("keeps a thread's picked items together, once per thread, and never splits a thread across batches", () => {
    const item = (id: string, thread: string, at: string, earlier: string[] = []) => ({ id, source: "slack" as const, at: toTimestamp(new Date(at)), where: "#C1 (thread reply)", url: `https://x/${id}`,
      thread, key: id, text: `text ${id}`, prs: [], reactions: {},
      context: [{ key: `${thread}-start`, name: "Ann", text: `start of ${thread}`, role: "thread start" as const },
        ...earlier.map((e) => ({ key: e, name: "me", text: `edited copy of ${e}`, role: "earlier reply" as const }))] });
    const pick = (i: ReturnType<typeof item>) => ({ item: i, scores: { insight: 2 }, standsOut: ["insight"] });
    const picked = [pick(item("b", "T1", "2026-02-02T00:00:00Z")), pick(item("c", "T2", "2026-02-03T00:00:00Z")), pick(item("a", "T1", "2026-02-01T00:00:00Z"))];
    const [one, two, ...rest] = batchTexts(picked, "me", 1);
    assert.equal(rest.length, 0);
    assert.match(one ?? "", /^=== Thread with 2 messages by me[\s\S]*--- https:\/\/x\/a[\s\S]*--- https:\/\/x\/b/);
    assert.equal((one ?? "").split("start of T1").length - 1, 1);
    assert.match(two ?? "", /^=== Single message\n\n--- https:\/\/x\/c/);
  });
  it("shows a thread's earlier message once by identity, even if its copy's text differs, and keeps distinct look-alikes", () => {
    const pick = (i: ReturnType<typeof item>) => ({ item: i, scores: { insight: 2 }, standsOut: ["insight"] });
    const item = (id: string, at: string, context: { key: string; text: string }[]) => ({ id, source: "slack" as const, at: toTimestamp(new Date(at)), where: "#C1", url: `https://x/${id}`,
      thread: "T", key: id, text: `text ${id}`, prs: [], reactions: {}, context: context.map((c) => ({ ...c, name: "Bob", role: "earlier reply" as const })) });
    const [text] = batchTexts([pick(item("b", "2026-02-02T00:00:00Z", [{ key: "a", text: "edited a" }, { key: "x", text: "(PNG: image.png)" }, { key: "y", text: "(PNG: image.png)" }])),
      pick(item("a", "2026-02-01T00:00:00Z", []))], "me", 10);
    assert.equal((text ?? "").includes("edited a"), false);
    assert.equal((text ?? "").split("(PNG: image.png)").length - 1, 2);
  });
  it("starts a new batch before a thread that would overflow it", () => {
    const pick = (id: string, thread: string) => ({ item: { id, source: "slack" as const, at: toTimestamp(new Date("2026-02-01T00:00:00Z")), where: "#C1", url: `https://x/${id}`,
      thread, key: id, text: id, prs: [], reactions: {}, context: [] }, scores: null, standsOut: [] });
    const picked = [pick("1", "A"), pick("2", "B"), pick("3", "C"), pick("4", "D"), ...["5", "6", "7"].map((id) => pick(id, "E")), pick("8", "F")];
    assert.deepEqual(batchTexts(picked, "me", 5).map((b) => b.split("--- https://x/").length - 1), [4, 4]);
  });
  it("picks long items by date without scores, and strong items first with them", () => {
    const base = dir();
    write(join(base, "current", "slack.json"), slack([message("2.1", "2026-02-02T00:00:00Z", "C1", null), message("1.1", "2026-02-01T00:00:00Z", "C1", null, "ok")]));
    write(join(base, "current", "notion.json"), { source: "notion", user: "me", period: YEAR, method: null,
      comments: [{ page_title: "Plan", page_url: "https://notion.so/p", at: "2026-01-15T00:00:00Z", text: "a Notion comment long enough to keep" }] });
    const opts = { before: 3, top: 50, minScore: 1.5, minChars: 20 };
    assert.deepEqual(pickItems(base, opts).picked.map((p) => p.item.where), ['Notion comment on "Plan"', "#C1"]);
    write(join(base, "current", "slack.json"), slack([message("2.1", "2026-02-02T00:00:00Z", "C1", "1.1")]));
    assert.deepEqual(pickItems(base, opts).picked.map((p) => p.item.where), ['Notion comment on "Plan"', "#C1 (thread reply)"]);
    const score = (id: string, insight: number) => JSON.stringify({ id, source: "slack", at: "2026-02-02T00:00:00Z", where: "#C1", url: id, text: "x", model: "jev", scores: { insight }, confidence: { insight: 1 } });
    writeFileSync(join(base, "scores.jsonl"), `${score("https://x.slack.com/p", 2.2)}\n${score("https://notion.so/p@2026-01-15T00:00:00Z", 0.4)}\n`);
    assert.deepEqual(pickItems(base, opts).picked.map((p) => p.item.where), ["#C1 (thread reply)"]);
    assert.deepEqual(build(base).sources.notion?.current?.metrics, { notion_pages_created: 0, notion_comments: 1 });
  });
  it("loads per-review config.json and merges CLI overrides on top", () => {
    const base = dir();
    write(join(base, "config.json"), { bots: ["deploy-user"], same_repo: { old: "new" }, ignore_files: ["data/*.txt"] });
    write(join(base, "current", "github.json"), gh(
      [merged({ repo: "acme/old", additions: 520, deletions: 10, files: [{ path: "data/list.txt", additions: 500, deletions: 0 }, { path: "src/a.ts", additions: 20, deletions: 10 }] })],
      [open({ author: who("deploy-user"), reviews: [submitted("me", "2026-03-02T00:00:00Z")] })],
    ));
    const report = build(base);
    const cur = report.sources.github?.current;
    assert.equal(cur?.metrics.reviewed_prs, 0);
    assert.equal(cur?.metrics.median_pr_diff_lines, 30);
    assert.deepEqual(cur?.lists?.["Repos (your merged PRs)"], [["acme/new", 1]]);
  });
  it("builds from files, flags period mismatches, and escapes markup in data", () => {
    const base = dir();
    write(join(base, "current", "github.json"), gh([merged({ title: "</script><!--<script>alert(1)</script>" })]));
    write(join(base, "current", "jira.json"), { source: "jira", user: "Ada Lovelace", site: "x", period: { from: "2026-01-01", to: "2026-06-30" }, collected_at: "2026-07-01T00:00:00Z", implemented: [], reported: [] });
    const report = build(base);
    assert.equal(report.person, "Ada Lovelace");
    assert.equal(report.sources.github?.current?.metrics.merged_prs, 1);
    assert.ok(report.missing.includes("previous/github.json"));
    assert.ok(report.caveats.some((c) => c.includes("current/jira.json covers")));
    const html = render(report);
    assert.match(html, /<title>Ada Lovelace · Performance review data points 2026<\/title>/);
    const start = html.indexOf("const {m} = ");
    assert.notEqual(start, -1);
    const data = html.slice(start, html.indexOf("\n", start));
    assert.ok(data.includes("\\u003c/script>"));
    assert.equal(data.includes("</script>"), false);
    assert.equal(data.includes("<!--"), false);
  });
});

describe("cli", () => {
  it("runs a script started through a symlinked folder", () => {
    const link = join(dir(), "skill");
    symlinkSync(dirname(fileURLToPath(import.meta.url)), link);
    assert.throws(() => execFileSync(process.execPath, [join(link, "build-report.ts")], { stdio: "pipe" }), (e: unknown) =>
      e instanceof Error && "stderr" in e && String(e.stderr).includes("usage: build-report.ts"));
  });
});
