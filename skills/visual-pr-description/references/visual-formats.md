# Visual formats for PR change outlines

Compact GitHub-renderable examples for `### Change outline`. Omit unrelated nodes, files, and fields.

## Diff over an existing shape

Component tree:

```diff
 <SessionPage>
   useSessionEvents()
   <SessionToolbar>
+    <RunSkillButton />
   <SessionTimeline>
+    <SkillResultCard />
```

Shallow file tree:

```diff
 src/
 ├── commands/
+│   └── show-me.ts       # expands the slash command
 ├── sessions/
-└── transport.ts
+└── transport/
+    ├── client.ts
+    └── stream.ts
```

Call tree:

```diff
 submitForm
   createSession
     persistPrompt
+    expandSkillMention
     launchAgent
   navigateToSession
+    subscribeToEvents
```

Pseudocode or control flow:

```diff
 on(save)
-  write content
+  if content is unchanged
+    return cached result
+  write new content
+  invalidate cache
```

## Mermaid (protocols, flows, state machines, schemas)

GitHub renders Mermaid natively. Keep diagrams under ~8 nodes; use `sequenceDiagram`, `stateDiagram-v2`, `erDiagram`, or `flowchart`.

```mermaid
sequenceDiagram
    participant Client
    participant API
    participant Cache
    Client->>API: GET /profile
    API->>Cache: lookup(userId)
    Cache-->>API: miss
    API-->>Client: 200 (backfilled)
```

## Worked-example trace (data transforms)

Show one concrete input mutating stage by stage when a pipeline changes shape.

```text
raw:      { email: " Ada@Example.com ", role: "admin" }
parsed:   { email: "ada@example.com", role: "admin" }
enriched: { userId: "u_42", scopes: ["read", "write"] }
```

## Decision matrix or truth table (routing, permissions, branching)

Use a Markdown table to expose overlaps, defaults, and edge cases.

| Auth state | Role | Route `/admin` |
| --- | --- | --- |
| Signed out | any | 401 redirect to login |
| Signed in | member | 403 forbidden |
| Signed in | admin | 200 render dashboard |
