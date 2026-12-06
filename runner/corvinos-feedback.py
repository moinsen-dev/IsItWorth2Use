"""Run only in the offline trial container, with a fresh directory per round."""
import json
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

writer = """
import asyncio, json, sys
from pathlib import Path
from core.feedback.phase9_feedback_portal import FeedbackPortal
from core.feedback.feedback_models import FeedbackSeverity

async def submit(root):
    portal = FeedbackPortal(Path(root), tenant_id='playtest')
    ids = {}
    for title, severity, component, email in json.loads(sys.argv[2]):
        key = await portal.submit_bug_report(
            title=title, description='Playtest report: '+title, component=component,
            severity=FeedbackSeverity(severity), user_email=email,
            reproduction_steps='Play a match, then reopen the results.',
            environment='staging', version='lab')
        ids[title] = key
    for _ in range(250):
        if len(portal.get_triaged_feedback()) == len(ids):
            break
        await asyncio.sleep(0.02)
    Path(root,'submitted.json').write_text(json.dumps(ids))

asyncio.run(submit(sys.argv[1]))
"""

cases = [
    ("Save game lost after match", "critical", "gameplay", "a@example.invalid"),
    ("Cannot reconnect to match", "high", "network", "b@example.invalid"),
    ("Typo on results screen", "low", "settings", "c@example.invalid"),
]
print("Local FeedbackPortal only. Synthetic playtest data. No live game, Discord, dashboard or delivery.")
for iteration in range(2):
    with TemporaryDirectory() as root:
        subprocess.run([sys.executable, "-c", writer, root, json.dumps(cases)], check=True)
        from core.feedback.phase9_feedback_portal import FeedbackPortal
        portal = FeedbackPortal(Path(root), tenant_id="playtest")
        ids = json.loads(Path(root, "submitted.json").read_text())
        assert len(set(ids.values())) == 3, "Duplicate or missing IDs"
        records = portal.get_triaged_feedback()
        assert len(records) == 3, "Expected exactly three persisted reports"
        priorities = []
        for title, severity, component, email in cases:
            entry, = [r for r in records if r["feedback_report"]["feedback_id"] == ids[title]]
            item = entry["feedback_report"]
            assert (item["title"], item["user_email"], item["severity"]) == (title, email, severity)
            priorities.append(entry["priority"])
        counts = portal.get_feedback_by_priority()
        assert sum(counts.values()) == 3 and all(counts[p] == priorities.count(p) for p in counts)
        print(f"Round {iteration+1}: 3/3 IDs, titles, authors and severities intact after writer exit. "
              f"Critical/high/low mapped to {priorities}. Counts {counts}")
        assert priorities[0] < priorities[2], "Critical issue did not outrank typo"
        if iteration:
            assert previous == priorities, "Inconsistent priorities between rounds"
        previous = priorities
