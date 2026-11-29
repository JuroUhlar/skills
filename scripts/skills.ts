// Build and check the skills repo.
//
//   npm run build   # regenerate .claude-plugin/marketplace.json
//   npm run check   # type-check this script, then fail on any repo rule violation

import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { parse as parseYaml } from "yaml";

const ROOT = resolve(import.meta.dirname, "..");
const SKILLS_DIR = join(ROOT, "skills");
const MARKETPLACE = join(ROOT, ".claude-plugin", "marketplace.json");
const README = join(ROOT, "README.md");
const MAX_INSPIRATION = 3;

type Frontmatter = {
  name?: string;
  description?: string;
  metadata?: { inspiration?: string[] | string };
};

/** Skill folders under skills/ that ship, skipping gitignored ones. */
function publicSkills(): string[] {
  if (!existsSync(SKILLS_DIR)) return [];
  const dirs = readdirSync(SKILLS_DIR)
    .filter((name) => existsSync(join(SKILLS_DIR, name, "SKILL.md")))
    .sort();
  const ignored = new Set(gitCheckIgnore(dirs.map((name) => `skills/${name}`)));
  return dirs.filter((name) => !ignored.has(`skills/${name}`));
}

function gitCheckIgnore(paths: string[]): string[] {
  try {
    return execFileSync("git", ["check-ignore", "--stdin"], { cwd: ROOT, input: paths.join("\n"), encoding: "utf8" })
      .split("\n")
      .filter(Boolean);
  } catch (error) {
    // Exit code 1 means none of the paths are ignored.
    if ((error as { status?: number }).status === 1) return [];
    throw error;
  }
}

function frontmatter(skill: string): Frontmatter {
  const text = readFileSync(join(SKILLS_DIR, skill, "SKILL.md"), "utf8");
  const match = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!match) throw new Error(`skills/${skill}/SKILL.md has no frontmatter`);
  try {
    return parseYaml(match[1]) as Frontmatter;
  } catch (error) {
    const reason = (error as Error).message.split("\n")[0];
    throw new Error(`skills/${skill}/SKILL.md: invalid frontmatter (${reason})`);
  }
}

/**
 * Merge every skill's hooks/hooks.json for the bundle. A skill's own plugin loads its file
 * automatically, but the bundle's root is skills/, so script paths gain the skill folder.
 */
function bundleHooks(skills: string[]): Record<string, unknown[]> | undefined {
  const merged: Record<string, unknown[]> = {};
  for (const skill of skills) {
    const file = join(SKILLS_DIR, skill, "hooks", "hooks.json");
    if (!existsSync(file)) continue;
    const text = readFileSync(file, "utf8").replaceAll("${CLAUDE_PLUGIN_ROOT}/", `\${CLAUDE_PLUGIN_ROOT}/${skill}/`);
    for (const [event, matchers] of Object.entries(JSON.parse(text).hooks as Record<string, unknown[]>)) {
      (merged[event] ??= []).push(...matchers);
    }
  }
  return Object.keys(merged).length ? merged : undefined;
}

function renderMarketplace(): string {
  const marketplace = JSON.parse(readFileSync(MARKETPLACE, "utf8"));
  const skills = publicSkills();
  // The bundle ships skills/ so relative links between sibling skills resolve.
  const bundle = {
    name: "all",
    description: "Every skill in this marketplace, including the pmode router. Install this or individual skills, not both.",
    source: "./skills",
    strict: false,
    skills: skills.map((skill) => `./${skill}`),
    hooks: bundleHooks(skills),
  };
  marketplace.plugins = [
    bundle,
    ...skills.map((skill) => ({
      name: skill,
      description: (frontmatter(skill).description ?? "").split(/\s+/).join(" ").trim(),
      source: `./skills/${skill}`,
      strict: false,
      skills: ["./"],
    })),
  ];
  return JSON.stringify(marketplace, null, 2) + "\n";
}

function headingAnchors(md: string): Set<string> {
  const headings = readFileSync(md, "utf8").matchAll(/^#+\s+(.*)$/gm);
  return new Set(
    [...headings].map(([, heading]) =>
      heading.trim().toLowerCase().replace(/[^\w\- ]/g, "").replaceAll(" ", "-"),
    ),
  );
}

function markdownFiles(): string[] {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return walk(path);
      return path.endsWith(".md") ? [path] : [];
    });
  return [README, ...publicSkills().flatMap((skill) => walk(join(SKILLS_DIR, skill)).sort())];
}

function check(): string[] {
  const errors: string[] = [];
  const skills = publicSkills();

  for (const skill of skills) {
    const meta = frontmatter(skill);
    if (meta.name !== skill) errors.push(`${skill}: frontmatter name is ${JSON.stringify(meta.name)}, must match folder`);
    if (!meta.description) errors.push(`${skill}: missing description`);
    const inspiration = meta.metadata?.inspiration;
    if (Array.isArray(inspiration) && inspiration.length > MAX_INSPIRATION) {
      errors.push(`${skill}: ${inspiration.length} inspiration URLs, max ${MAX_INSPIRATION}`);
    }
  }

  // Claude Code tracks commits when no version is set; a pinned version hides every later push.
  // https://code.claude.com/docs/en/plugins/host-marketplace#release-a-new-version
  const marketplace = JSON.parse(readFileSync(MARKETPLACE, "utf8"));
  if (marketplace.version || marketplace.metadata?.version) {
    errors.push(`${relative(ROOT, MARKETPLACE)}: remove the marketplace version, it doesn't control plugin updates`);
  }
  for (const plugin of marketplace.plugins ?? []) {
    if (plugin.version) errors.push(`${relative(ROOT, MARKETPLACE)}: plugin ${plugin.name} sets version, which blocks updates`);
  }
  for (const skill of skills) {
    const manifest = join(SKILLS_DIR, skill, ".claude-plugin", "plugin.json");
    if (existsSync(manifest) && JSON.parse(readFileSync(manifest, "utf8")).version) {
      errors.push(`${relative(ROOT, manifest)}: sets version, which blocks updates`);
    }
  }

  if (readFileSync(MARKETPLACE, "utf8") !== renderMarketplace()) {
    errors.push(`${relative(ROOT, MARKETPLACE)} is stale: run \`npm run build\``);
  }

  const readme = readFileSync(README, "utf8");
  for (const skill of skills) {
    if (!readme.includes(`](skills/${skill}/SKILL.md)`)) errors.push(`README.md: skill ${skill} is not listed`);
  }

  for (const skill of skills) {
    const hooksDir = join(SKILLS_DIR, skill, "hooks");
    if (!existsSync(hooksDir)) continue;
    const hooksJsonPath = join(hooksDir, "hooks.json");
    if (!existsSync(hooksJsonPath)) {
      errors.push(`skills/${skill}/hooks: missing hooks.json`);
      continue;
    }
    let hooksJsonText = "";
    let parsedHooks: { hooks?: Record<string, Array<{ hooks?: Array<{ command?: string }> }>> };
    try {
      hooksJsonText = readFileSync(hooksJsonPath, "utf8");
      parsedHooks = JSON.parse(hooksJsonText);
    } catch (error) {
      errors.push(`skills/${skill}/hooks/hooks.json: invalid JSON (${(error as Error).message})`);
      continue;
    }
    if (!parsedHooks.hooks || typeof parsedHooks.hooks !== "object") {
      errors.push(`skills/${skill}/hooks/hooks.json: missing top-level "hooks" object`);
      continue;
    }

    const referencedScripts = new Set<string>();
    for (const matchers of Object.values(parsedHooks.hooks)) {
      for (const matcher of matchers) {
        for (const entry of matcher.hooks ?? []) {
          const cmd = entry.command ?? "";
          for (const [, relPath] of cmd.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([^\s"']+)/g)) {
            const target = join(SKILLS_DIR, skill, relPath);
            referencedScripts.add(target);
            if (!existsSync(target)) {
              errors.push(`skills/${skill}/hooks/hooks.json: missing hook script ${relPath}`);
            } else if (!relPath.endsWith(".sh") && (statSync(target).mode & 0o111) === 0) {
              errors.push(`skills/${skill}/${relPath}: hook script is not executable (run chmod +x)`);
            }
          }
        }
      }
    }

    for (const entry of readdirSync(hooksDir)) {
      if (!entry.endsWith(".sh")) continue;
      const scriptPath = join(hooksDir, entry);
      if ((statSync(scriptPath).mode & 0o111) === 0) {
        errors.push(`skills/${skill}/hooks/${entry}: script is not executable (run chmod +x)`);
      }
      const syntax = spawnSync("bash", ["-n", scriptPath], { encoding: "utf8" });
      if (syntax.status !== 0) {
        errors.push(`skills/${skill}/hooks/${entry}: bash syntax error (${(syntax.stderr || "").trim()})`);
      }
      if (!referencedScripts.has(scriptPath)) {
        errors.push(`skills/${skill}/hooks/${entry}: unreferenced by hooks.json`);
      }
    }
  }

  for (const md of markdownFiles()) {
    const rel = relative(ROOT, md);
    const text = readFileSync(md, "utf8");
    text.split("\n").forEach((line, i) => {
      if (line.includes("—")) errors.push(`${rel}:${i + 1}: em dash (see write-well)`);
    });
    for (const [, link] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^[a-z]+:/.test(link) || link.startsWith("{")) continue;
      const [path, anchor] = link.split("#", 2);
      const target = path ? resolve(dirname(md), path) : md;
      if (!existsSync(target)) errors.push(`${rel}: broken link ${link}`);
      else if (anchor && target.endsWith(".md") && !headingAnchors(target).has(anchor)) {
        errors.push(`${rel}: broken anchor ${link}`);
      }
    }
  }

  return errors;
}

/**
 * Run the eval suite against the working tree. `claude plugin eval` needs a plugin root,
 * so assemble one in the OS temp dir from the public skills and evals/.
 */
function runEvals(extraArgs: string[]): number {
  const plugin = join(tmpdir(), "juraj-skills-eval");
  rmSync(plugin, { recursive: true, force: true });
  mkdirSync(join(plugin, ".claude-plugin"), { recursive: true });
  writeFileSync(join(plugin, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "all" }));
  // Skip local secrets (gitignored .env.local, token files) so eval sessions never see them.
  const isSecret = (src: string) => /(^|\/)(\.env\.local|\.notion-token\.json)$/.test(src);
  for (const skill of publicSkills()) cpSync(join(SKILLS_DIR, skill), join(plugin, "skills", skill), { recursive: true, filter: (src) => !isSecret(src) });
  cpSync(join(ROOT, "evals"), join(plugin, "evals"), {
    recursive: true,
    filter: (src) => !src.startsWith(join(ROOT, "evals", "results")),
  });
  // Real sessions load setup/CLAUDE.md, and some skills only trigger through it, so give every case
  // the same rules. A case that sets its own append_system_prompt keeps it.
  const rules = readFileSync(join(ROOT, "setup", "CLAUDE.md"), "utf8");
  for (const name of readdirSync(join(plugin, "evals"))) {
    const prompt = join(plugin, "evals", name, "prompt.md");
    if (!existsSync(prompt)) continue;
    const text = readFileSync(prompt, "utf8");
    if (text.startsWith("---\n") && !/^append_system_prompt:/m.test(text)) {
      writeFileSync(prompt, `---\nappend_system_prompt: ${JSON.stringify(rules)}\n${text.slice(4)}`);
    }
  }
  const outputDir = join(ROOT, "evals", "results", new Date().toISOString().replaceAll(":", "-"));
  // Sonnet is the default to keep runs cheap; pass `--model opus` only for Opus-specific routing bugs.
  const args = ["plugin", "eval", plugin, "--model", "sonnet", "--ablation", "none", "--runs", "1", "--max-cost-usd", "3",
    "--no-publish", "--trust-plugin", "--output-dir", outputDir, ...extraArgs];
  return spawnSync("claude", args, { stdio: "inherit" }).status ?? 1;
}

function main(command: string | undefined): number {
  if (command === "eval") return runEvals(process.argv.slice(3));
  if (command === "build") {
    writeFileSync(MARKETPLACE, renderMarketplace());
    return 0;
  }
  if (command === "check") {
    const errors = check();
    for (const error of errors) console.log(error);
    console.log(errors.length ? `${errors.length} problem(s)` : "ok");
    return errors.length ? 1 : 0;
  }
  console.log("usage: node scripts/skills.ts <build|check|eval>");
  return 2;
}

try {
  process.exitCode = main(process.argv[2]);
} catch (error) {
  console.log((error as Error).message);
  process.exitCode = 1;
}
