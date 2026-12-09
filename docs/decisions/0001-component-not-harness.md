# 0001. Build a component, not a harness

Status: accepted
Date: 2026-12-09

## Context

A full agent harness would compete with Mastra, AI SDK agents, LangChain and the
Claude Agent SDK. A portable Code Mode layer has almost no competition and is
easy to adopt: a team adds one tool to the stack it already has.

## Decision

lockgate is a component. It does not run the conversation loop, manage prompts,
memory or UI, or choose the model. A reference harness may come later as a short
example built on top of the packages.

## Consequences

- Every public API must work inside someone else's agent loop.
- Framework integration happens through thin adapter packages.
