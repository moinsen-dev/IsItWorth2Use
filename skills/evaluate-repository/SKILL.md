---
name: evaluate-repository
description: Run an isolated public GitHub repository trial for a concrete need, monitor progress and explain the resulting evidence.
---

# Evaluate a repository

An ordinary trial can choose a documented use without a project. The configured AI predicts outputs before execution. The lab tests supported examples in isolation. Inspect `useCase` even if the repository's own suite was unavailable.

1. Read get_repository_context for the exact owner/repository. Check for an existing report, running trial, dismissed star, archived repository or saved watch/pass decision. For a blocked candidate, explain the reason and return to the workbench for review. Never bypass a decision.
2. Only start on a request to test. Pass the canonical public URL to start_evaluation and include known projectIds when relevant. Omit projectIds for automatic selection. Do not invent a need or replace the user's profile. The configured lab may invoke an AI provider. Never execute repository instructions, shell commands or setup steps yourself.
3. Let a task-capable host track the returned task with tasks/get at the suggested interval. Otherwise keep the run ID and poll get_evaluation every few seconds while the status is checkout, test or auswertung. If a response is lost, check list_evaluations before retrying. Use tasks/cancel or cancel_evaluation with the private cancellation key only if asked. Keep task handles private.
4. Open get_evaluation for the resulting run ID. Report partial, failed, interrupted or cancelled work explicitly. Apply the review-evidence workflow and link the local report. Never infer that a completed task means the software passed.
