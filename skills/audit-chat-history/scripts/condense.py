#!/usr/bin/env python3
"""Condense Claude Code transcripts into readable per-session files, stats, and review batches.

Usage: condense.py OUT_DIR [--since YYYY-MM-DD] [--skills-dir DIR] [--batch-kb 450]

Writes OUT_DIR/sessions/*.md, OUT_DIR/stats.json, OUT_DIR/models.json (one row per main session
and sub-agent run: model, turns, tokens), and OUT_DIR/batches/*.txt (one file list per sub-agent).
Sessions in the skills repo itself go to batch "meta"; scheduled and headless temp-dir runs go to batch "automated".

The previous audit is the newest sibling of OUT_DIR with a stats.json and an earlier name. Without --since,
only events after it are read, and stats.json gets "change": the delta in skill loads and tool errors.
Stats (costs, token totals, and user-vs-model skill attribution) are best-effort approximations for audit trends.
"""
import argparse, collections, datetime, glob, hashlib, json, os, re

claude_dir = os.environ.get("CLAUDE_CONFIG_DIR", os.path.expanduser("~/.claude"))

ap = argparse.ArgumentParser()
ap.add_argument("out")
ap.add_argument("--since")
ap.add_argument("--skills-dir", default=os.path.normpath(os.path.join(os.path.dirname(__file__), "../..")))
ap.add_argument("--batch-kb", type=int, default=450)
a = ap.parse_args()

out_parent, out_name = os.path.split(os.path.abspath(a.out))
prev = max((d for d in os.listdir(out_parent) if d < out_name and os.path.isfile(os.path.join(out_parent, d, "stats.json"))),
           default=None) if os.path.isdir(out_parent) else None
prev_stats = None
if prev:
    with open(os.path.join(out_parent, prev, "stats.json")) as fh:
        prev_stats = json.load(fh)
a.since = a.since or (prev_stats.get("generated_at") if prev_stats else None) or prev or "0000"
scan_until = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S")

root = os.path.join(claude_dir, "projects")
real_skills = os.path.realpath(a.skills_dir) if os.path.isdir(a.skills_dir) else None
meta_root = (os.path.dirname(real_skills)
             if real_skills and os.path.basename(real_skills) == "skills"
             and os.path.exists(os.path.join(os.path.dirname(real_skills), ".git"))
             else real_skills)
skills = ({d for d in os.listdir(a.skills_dir) if os.path.isfile(os.path.join(a.skills_dir, d, "SKILL.md"))}
          if os.path.isdir(a.skills_dir) else set())
os.makedirs(f"{a.out}/sessions", exist_ok=True)
os.makedirs(f"{a.out}/batches", exist_ok=True)

def short(s, n):
    s = s if isinstance(s, str) else json.dumps(s)
    return s if len(s) <= n else s[:n] + f" …[+{len(s) - n}]"

def text_of(content):
    if isinstance(content, str):
        return content
    return " ".join(x.get("text", "") for x in content or [] if isinstance(x, dict) and x.get("type") == "text")

# First match wins. Order matters: a gh 403 inside "Exit code 1" output is "external", not "exit".
ERR_CLASSES = [
    ("denied", r"doesn't want to proceed|tool use was rejected"),
    ("hook", r"hook error"),
    ("harness", r"<tool_use_error>"),
    ("external", r"(HTTP|status|code|failed)\W{0,4}(401|403|404|429|5\d\d)\b|Forbidden|Unauthorized|timed out|not installed|"
                 r"current credentials|not authenticated|sign in|insufficient scope|ECONN\w+|ENOTFOUND|rate limit"),
    ("exit", r"^Exit code \d+"),
]

def err_class(body):
    # Only the head: long command output quotes "403" or "timed out" without failing for that reason.
    return next((c for c, rx in ERR_CLASSES if re.search(rx, body[:300], re.I)), "other")

SHELL_WORDS = {"cd", "export", "sudo", "time", "set", "umask", "source", "for", "while", "if", "then", "else", "do", "done", "fi", "[", "[[", "{", "(", "!"}

def tool_key(name, inp):
    """Group calls by MCP server, by program for Bash, else by tool name."""
    if name.startswith("mcp__"):
        return "mcp:" + name.split("__")[1]
    if name == "Bash":
        for seg in re.split(r"&&|\|\||;|\|", inp.get("command", "")):
            words = [w for w in seg.split() if "=" not in w]
            if words and words[0] not in SHELL_WORDS:
                return "Bash:" + os.path.basename(words[0])
    return name

def skill_name(s):
    return s.split(":")[-1]

NEG_WORDS = re.compile(r"\b(?:don't|do\s+not|never|skip|avoid|without|no|not)\b", re.I)

def user_requested_skill(text, sk):
    """True only when the user explicitly invoked `/sk` or asked to use it without negation."""
    if not text:
        return False
    esc = re.escape(sk)
    if re.search(rf"<command-name>/(?:[\w-]+:)?{esc}</command-name>", text):
        return True
    for rx in (
        rf"(?:^|[\s(])/(?:[\w-]+:)?{esc}(?![\w:-])",
        rf"\b(?:use|run|load|invoke|apply|try|follow)\s+(?:the\s+)?(?:`(?:[\w-]+:)?{esc}`|(?:[\w-]+:)?{esc}(?![\w:-]))",
    ):
        for m in re.finditer(rx, text, re.I):
            clause = re.split(r"[.!?\n;]", text[:m.start()])[-1]
            if not NEG_WORDS.search(clause):
                return True
    return False

def write_session_parts(out_dir, base_name, header, lines, max_bytes):
    full = header + "\n".join(lines) + "\n"
    if len(full.encode()) <= max_bytes:
        path = f"{out_dir}/sessions/{base_name}.md"
        with open(path, "w") as fh:
            fh.write(full)
        return [path]
    hdr_base = header.rstrip("\n")
    hdr_reserve = len(f"{hdr_base} | part=999/999\n\n".encode())
    budget = max(256, max_bytes - hdr_reserve)
    parts, cur, cur_bytes = [], [], 0
    for ln in lines:
        segs = [ln]
        if len(ln.encode()) + 1 > budget:
            segs, buf, buf_b = [], [], 0
            for ch in ln:
                cb = len(ch.encode())
                if buf and buf_b + cb > budget - 1:
                    segs.append("".join(buf))
                    buf, buf_b = [], 0
                buf.append(ch)
                buf_b += cb
            if buf:
                segs.append("".join(buf))
        for seg in segs:
            sb = len(seg.encode()) + 1
            if cur and cur_bytes + sb > budget:
                parts.append(cur)
                cur, cur_bytes = [], 0
            cur.append(seg)
            cur_bytes += sb
    if cur or not parts:
        parts.append(cur)
    paths = []
    for i, part in enumerate(parts, 1):
        path = f"{out_dir}/sessions/{base_name}_part{i}.md"
        with open(path, "w") as fh:
            fh.write(f"{hdr_base} | part={i}/{len(parts)}\n\n" + "\n".join(part) + "\n")
        paths.append(path)
    return paths

def parse_transcript(path, since, until, is_subagent=False):
    """Parse one main or sub-agent transcript, selecting events in [since, until)."""
    lines, title, start, cwd, last_user, current_ts = [], "", None, "", "", ""
    cost_before = cost_in_window = None
    n_user = n_interrupt = 0
    automated = False
    s_loads, s_prior_skills, s_hooks, s_mcp = [], set(), collections.Counter(), collections.Counter()
    s_tool_ids, s_pending_skills = {}, {}
    s_calls, s_errs, s_loops = collections.Counter(), [], collections.Counter()
    model_usage = collections.defaultdict(lambda: {"turns": 0, "tokens": 0})
    msg_before, msg_in_window = {}, {}
    streak = None  # [signature, line index, count] of the current run of identical failures

    with open(path, errors="ignore") as fh:
        for raw in fh:
            try:
                o = json.loads(raw)
            except ValueError:
                continue
            t = o.get("type")
            if o.get("timestamp"):
                current_ts = o["timestamp"][:19]
            if o.get("cwd") and not cwd:
                cwd = o["cwd"]
            if t == "ai-title":
                title = o.get("aiTitle", "")
                continue
            if t == "cost-state":
                val = o.get("totalCostUSD")
                if val is not None and current_ts < until:
                    if since and current_ts < since:
                        cost_before = val
                    else:
                        cost_in_window = val
                        if not start and current_ts:
                            start = current_ts[:16]
                continue
            if current_ts >= until:
                continue
            in_window = not since or current_ts >= since
            if in_window and not start and current_ts:
                start = current_ts[:16]
            if t == "attachment" and "hook" in (o.get("attachment") or {}).get("type", ""):
                if in_window:
                    att = o["attachment"]
                    cmd = str(att.get("command") or "").replace('"', "").split()
                    s_hooks[f'{att.get("hookName") or att.get("hookEvent")} {os.path.basename(cmd[0]) if cmd else ""}'.strip()] += 1
                continue
            if t == "user" and not o.get("isMeta"):
                content = (o.get("message") or {}).get("content")
                user_texts, interrupted = [], False
                for it in content if isinstance(content, list) else [{"type": "text", "text": content}]:
                    if not isinstance(it, dict):
                        continue
                    if it.get("type") == "tool_result":
                        tid = it.get("tool_use_id")
                        body = text_of(it.get("content")) if not isinstance(it.get("content"), str) else it["content"]
                        if not it.get("is_error"):
                            streak = None
                            pending = s_pending_skills.pop(tid, None)
                            if pending:
                                sk, by, raw_sk = pending
                                if in_window:
                                    s_loads.append((sk, by))
                                    lines.append(f"  >> SKILL {raw_sk} ({by})")
                                else:
                                    s_prior_skills.add(sk)
                            continue
                        s_pending_skills.pop(tid, None)
                        if not in_window:
                            continue
                        (key, tool, inp_sig), cls = s_tool_ids.get(tid, ("?", "?", "")), err_class(body)
                        s_errs.append((key, tool, cls, body))
                        line, sig = f"  TOOL_ERR {key} [{cls}]: " + short(body, 300), (tool, inp_sig, body[:120])
                        if streak and streak[0] == sig:
                            streak[2] += 1
                            lines[streak[1]] = f"{line} (repeated {streak[2]} times)"
                            s_loops[key] += streak[2] == 2
                        else:
                            streak = [sig, len(lines), 1]
                            lines.append(line)
                        continue
                    if it.get("type") != "text":
                        continue
                    tx = it.get("text") or ""
                    if not tx.strip() or tx.startswith(("<system-reminder>", "<local-command")) or "Base directory for this skill" in tx:
                        continue
                    if "<scheduled-task" in tx[:300]:
                        automated = True
                    if "Request interrupted" in tx:
                        interrupted = True
                        continue
                    user_texts.append(tx)
                if interrupted and in_window:
                    n_interrupt += 1
                    if not is_subagent:
                        lines.append("USER: [INTERRUPTED]")
                if user_texts:
                    tx = "\n".join(user_texts)
                    last_user = tx
                    for cmd in re.finditer(r"<command-name>/([^<]+)</command-name>", tx):
                        if ":" in cmd.group(1) or skill_name(cmd.group(1)) in skills:
                            if in_window:
                                s_loads.append((skill_name(cmd.group(1)), "user"))
                                lines.append(f"  >> SKILL {cmd.group(1)} (user)")
                            else:
                                s_prior_skills.add(skill_name(cmd.group(1)))
                    if in_window:
                        n_user += 1
                        if not is_subagent:
                            lines.append("USER: " + short(re.sub(r"<command-(message|name)>[^<]*</command-\1>\s*", "", tx), 3000))
            elif t == "assistant":
                m = o.get("message") or {}
                mid, mdl = m.get("id"), m.get("model", "<synthetic>")
                if mdl != "<synthetic>":
                    u = m.get("usage") or {}
                    tok = sum(u.get(k) or 0 for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens", "output_tokens"))
                    if mid is None:
                        if in_window:
                            model_usage[mdl]["turns"] += 1
                            model_usage[mdl]["tokens"] += tok
                    elif not in_window:
                        if u or mid not in msg_before:
                            msg_before[mid] = tok
                    else:
                        prev_tok = msg_in_window[mid][1] if mid in msg_in_window else 0
                        msg_in_window[mid] = (mdl, tok if u else prev_tok)
                for it in m.get("content", []):
                    if not isinstance(it, dict):
                        continue
                    if it.get("type") == "text" and it["text"].strip():
                        if in_window and not is_subagent:
                            lines.append("ASSISTANT: " + short(it["text"], 900))
                    elif it.get("type") == "tool_use":
                        name, inp = it["name"], it.get("input", {})
                        key = tool_key(name, inp)
                        inp_sig = hashlib.sha256(json.dumps(inp, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
                        tid = it.get("id")
                        s_tool_ids[tid] = (key, name, inp_sig)
                        if name == "Skill":
                            raw_sk = inp.get("skill", "")
                            sk = skill_name(raw_sk)
                            if sk:
                                by = "user" if (not is_subagent and user_requested_skill(last_user, sk)) else "model"
                                s_pending_skills[tid] = (sk, by, raw_sk)
                        if not in_window:
                            continue
                        s_calls[key] += 1
                        if name == "Skill":
                            pass
                        elif name.startswith("mcp__"):
                            s_mcp[name.split("__")[1]] += 1
                            if not is_subagent:
                                lines.append(f"  >> {name} {short(inp, 120)}")
                        elif not is_subagent:
                            if name in ("Agent", "Task"):
                                lines.append(f"  >> AGENT {short(inp.get('description', ''), 80)} :: {short(inp.get('prompt', ''), 300)}")
                            elif name == "Bash":
                                lines.append("  >> Bash: " + short(inp.get("command", ""), 160))
                            elif name in ("Edit", "Write", "Read"):
                                lines.append(f"  >> {name} {inp.get('file_path', '')}")
                            else:
                                lines.append(f"  >> {name} {short(inp, 120)}")

    for mid, (mdl, tok) in msg_in_window.items():
        if mid in msg_before:
            delta = max(0, tok - msg_before[mid])
            if delta:
                model_usage[mdl]["tokens"] += delta
        else:
            model_usage[mdl]["turns"] += 1
            model_usage[mdl]["tokens"] += tok

    cost = max(0.0, cost_in_window - (cost_before or 0.0)) if cost_in_window is not None else None
    return {
        "lines": lines, "title": title, "cost": cost, "start": start, "cwd": cwd,
        "n_user": n_user, "n_interrupt": n_interrupt, "automated": automated,
        "loads": s_loads, "prior_skills": s_prior_skills, "hooks": s_hooks, "mcp": s_mcp,
        "calls": s_calls, "errs": s_errs, "loops": s_loops, "model_usage": model_usage,
    }

loads = collections.defaultdict(lambda: {"model": 0, "user": 0, "sessions": set()})
hooks, mcp, session_groups, rows, runs = collections.Counter(), collections.Counter(), collections.Counter(), [], []
total_cost = 0.0
tools = collections.defaultdict(lambda: {"calls": 0, "sessions": set(), "classes": collections.Counter(), "loops": 0, "sample": ""})

for old_file in glob.glob(f"{a.out}/sessions/*.md") + glob.glob(f"{a.out}/batches/*.txt"):
    os.remove(old_file)

for f in sorted(glob.glob(f"{root}/*/*.jsonl")):
    sid = os.path.basename(f)[:-6]
    main = parse_transcript(f, a.since, scan_until, is_subagent=False)
    sub_results = []
    for sub in sorted(glob.glob(f"{f[:-6]}/subagents/*.jsonl")):
        meta_path = sub[:-6] + ".meta.json"
        if os.path.exists(meta_path):
            with open(meta_path) as fh:
                meta = json.load(fh)
        else:
            meta = {}
        sr = parse_transcript(sub, a.since, scan_until, is_subagent=True)
        if sr["model_usage"] or sr["loads"] or sr["errs"] or sr["hooks"] or sr["n_interrupt"]:
            sub_results.append((meta, sr))

    main_active = bool(main["n_user"] or main["n_interrupt"] or main["model_usage"] or main["loads"] or main["errs"] or main["hooks"] or (main["cost"] or 0) > 0)
    if not main_active and not sub_results:
        continue

    all_parts = [main] + [sr for _, sr in sub_results]
    for part in all_parts:
        for sk, by in part["loads"]:
            loads[sk][by] += 1
            loads[sk]["sessions"].add(sid)
        hooks.update(part["hooks"])
        mcp.update(part["mcp"])
        for key, n in part["calls"].items():
            tools[key]["calls"] += n
        for key, n in part["loops"].items():
            tools[key]["loops"] += n
        for key, tool, cls, body in part["errs"]:
            t = tools[key]
            t["classes"][cls] += 1
            t["sessions"].add(sid)
            if cls != "exit":  # Mostly harmless (grep with no match); counted, but not sampled.
                t["sample"] = t["sample"] or f"{tool}: {short(body, 200)}"

    project = os.path.basename(os.path.dirname(f))
    lines = list(main["lines"])
    for mdl, u in sorted(main["model_usage"].items(), key=lambda kv: -kv[1]["turns"]):
        runs.append({"session": sid, "kind": "main", "model": mdl, "turns": u["turns"], "tokens": u["tokens"], "job": main["title"]})
    for meta, sr in sub_results:
        kind, job = meta.get("agentType", "subagent"), meta.get("description", "")
        s_models = sorted(sr["model_usage"].items(), key=lambda kv: -kv[1]["turns"])
        for mdl, u in s_models:
            runs.append({"session": sid, "kind": kind, "model": mdl, "turns": u["turns"], "tokens": u["tokens"], "job": job})
        s_turns = sum(u["turns"] for _, u in s_models)
        s_tokens = sum(u["tokens"] for _, u in s_models)
        mdl_label = ",".join(m for m, _ in s_models) or "?"
        s_prior = sorted(sr["prior_skills"] - {sk for sk, _ in sr["loads"]})
        s_prior_part = f" (prior_skills={','.join(s_prior)})" if s_prior else ""
        lines.append(f"  SUBAGENT {kind} on {mdl_label}, {s_turns} turns, {s_tokens / 1e6:.1f}M tokens{s_prior_part}: {job}")
        for ln in sr["lines"]:
            lines.append("  " + ln)

    main_models = sorted(main["model_usage"].items(), key=lambda kv: -kv[1]["turns"])
    model_label = ",".join(m for m, _ in main_models) or "?"
    main_turns = sum(u["turns"] for _, u in main_models)
    start = main["start"] or next((sr["start"] for _, sr in sub_results if sr["start"]), "0000-00-00T00:00")
    automated = main["automated"] or os.path.basename(os.path.dirname(f)).startswith("-private-tmp")
    real_cwd = os.path.realpath(main["cwd"]) if main["cwd"] else ""
    in_skills_repo = bool(meta_root and (real_cwd == meta_root or real_cwd.startswith(meta_root + os.sep)))
    base_name = f"{start[:10]}_{project[-40:]}_{sid[:8]}"
    prior = sorted(main["prior_skills"] - {sk for sk, _ in main["loads"]})
    prior_part = f" | prior_skills={','.join(prior)}" if prior else ""
    header = f"# {project} | {sid} | {start} | title={main['title']} | model={model_label} | turns={main_turns} | cost=${main['cost'] and round(main['cost'], 2)} | user_msgs={main['n_user']} | interrupts={main['n_interrupt']}{prior_part}\n\n"
    group = "automated" if automated else "meta" if in_skills_repo else "work"
    session_groups[group] += 1
    total_cost += main["cost"] or 0.0
    for path in write_session_parts(a.out, base_name, header, lines, a.batch_kb * 1024):
        rows.append({"file": path, "bytes": os.path.getsize(path), "group": group, "date": start[:10]})

grouped = collections.defaultdict(list)
for r in sorted(rows, key=lambda r: r["date"]):
    grouped[r["group"]].append(r)
batches = {}
for group, items in grouped.items():
    chunks, cur, size = [], [], 0
    for r in items:
        if cur and size + r["bytes"] > a.batch_kb * 1024:
            chunks.append(cur)
            cur, size = [], 0
        cur.append(r["file"])
        size += r["bytes"]
    if cur:
        chunks.append(cur)
    prefix = "batch" if group == "work" else group
    for i, chunk in enumerate(chunks, 1):
        key = prefix if (group != "work" and len(chunks) == 1) else f"{prefix}{i}"
        batches[key] = chunk
for k, files in batches.items():
    with open(f"{a.out}/batches/{k}.txt", "w") as fh:
        fh.write("\n".join(files) + "\n")

with open(f"{a.out}/models.json", "w") as fh:
    json.dump(runs, fh, indent=1)
by_model = collections.defaultdict(lambda: {"runs": 0, "turns": 0, "tokens": 0})
for r in runs:
    agg = by_model[f'{"main" if r["kind"] == "main" else "subagent " + r["kind"]} | {r["model"]}']
    agg["runs"] += 1
    agg["turns"] += r["turns"]
    agg["tokens"] += r["tokens"]

stats = {
    "generated_at": scan_until,
    "since": a.since,
    "sessions": dict(session_groups),
    "cost_usd": round(total_cost, 2),
    "skill_loads": {k: {"model": v["model"], "user": v["user"], "sessions": len(v["sessions"])}
                    for k, v in sorted(loads.items(), key=lambda kv: -len(kv[1]["sessions"]))},
    "never_loaded": sorted(skills - set(loads)),
    "hook_firings": dict(hooks.most_common()),
    "mcp_calls": dict(mcp.most_common()),
    "tool_errors": {k: {"calls": v["calls"], "sessions": len(v["sessions"]), "loops": v["loops"],
                        "classes": dict(v["classes"].most_common()), "sample": v["sample"]}
                    for k, v in sorted(tools.items(), key=lambda kv: (-kv[1]["classes"]["external"] - kv[1]["classes"]["harness"],
                                                                       -kv[1]["loops"], -sum(kv[1]["classes"].values())))
                    if v["classes"]},
    "models": dict(sorted(by_model.items(), key=lambda kv: -kv[1]["tokens"])),
    "batches": {k: len(v) for k, v in sorted(batches.items())},
}
def failures(errs):
    return {k: sum(n for c, n in v.get("classes", {}).items() if c != "exit") or v.get("errors", 0) for k, v in errs.items()}

if prev_stats:
    old_loads, new_loads = prev_stats.get("skill_loads", {}), stats["skill_loads"]
    old_errs, new_errs = failures(prev_stats.get("tool_errors", {})), failures(stats["tool_errors"])
    stats["change"] = {
        "previous": prev,
        "model_loads": {k: new_loads.get(k, {}).get("model", 0) - old_loads.get(k, {}).get("model", 0)
                        for k in sorted(set(old_loads) | set(new_loads))},
        "tool_failures": {k: new_errs.get(k, 0) - old_errs.get(k, 0) for k in sorted(set(old_errs) | set(new_errs))},
    }
    for field in ("model_loads", "tool_failures"):
        stats["change"][field] = {k: v for k, v in stats["change"][field].items() if v}
with open(f"{a.out}/stats.json", "w") as fh:
    json.dump(stats, fh, indent=1)
print(json.dumps(stats, indent=1))
