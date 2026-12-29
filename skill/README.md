# DataBook LLM Skill

This directory contains a **skill file** for large language models — specifically Claude — that enables any LLM with access to a skill-loading mechanism to work correctly and efficiently with the DataBook format.

## What Is a Skill File?

A skill file is a structured Markdown document that gives an LLM authoritative, compact guidance on a specific domain or format. Rather than relying on training data that may be incomplete or outdated, the skill file is loaded at runtime into the model's context, providing:

- The canonical spec summary (structure, conventions, vocabulary)
- Worked examples of correct and incorrect patterns
- Decision tables for common authoring choices
- Validation checklists
- Integration notes (HGA layer mapping, pipeline semantics)

Skill files follow a lightweight convention: YAML frontmatter identifying the skill, followed by structured Markdown sections the model uses as a reference. They are human-readable and version-controlled alongside the spec they describe.

## File

[skill/SKILL.md](SKILL.md)

## How to Use It

### With Claude (claude.ai or API)

Upload `SKILL.md` as a document attachment before asking Claude to work with DataBooks. Claude will use it as a live reference for the session.

Alternatively, if you are building on the Anthropic API, you can inject the skill file as a `document` block in the system prompt or first user turn:

```javascript
{
  role: "user",
  content: [
    {
      type: "document",
      source: {
        type: "text",
        media_type: "text/plain",
        data: skillFileContents
      },
      title: "DataBook Skill",
      context: "Use this as your authoritative reference for all DataBook operations in this session."
    },
    {
      type: "text",
      text: "Your prompt here."
    }
  ]
}
```

### With Other LLMs

The skill file is plain Markdown and works as a context injection with any model that supports document or system-prompt injection. Prepend the contents to your system prompt, or include it as a retrieved document in a RAG pipeline.

## Install it in Claude

Put `SKILL.md` in a folder called `databook`, zip the folder, and upload the zip under Skills in Claude's settings. In Claude Code, put the folder in `~/.claude/skills/` instead.

If you installed an earlier version, upload this one over it. A new version of this repository does not update your copy.

## What the Skill Covers

The rules that matter most, a DataBook to start from, the command-line tools, a small reader for when they are not there, block labels, annotations and directives, the header, the RDF description, parameterised queries, manifests, libraries and registries, profiles, the older forms, and a checklist.

## Versioning

The skill is at version 2.0, for version 2 of the specification. Its version is in the first lines of `SKILL.md`. Changes to the specification that affect how a DataBook is written come with a change to the skill.

## Contributing

If you find the skill file gives incorrect guidance, produces invalid DataBooks, or misses a common authoring pattern, please open an issue or PR. The goal is for any LLM using this skill to produce spec-compliant DataBooks on the first attempt without needing correction.

## Relationship to the Spec

The skill file is *derived from* the spec, not authoritative over it. In any conflict between the skill file and the [formal spec documents](../spec/), the spec takes precedence. The skill file is optimised for LLM consumption — compact, example-heavy, decision-table-oriented — rather than for human reference, where the full spec is more appropriate.
