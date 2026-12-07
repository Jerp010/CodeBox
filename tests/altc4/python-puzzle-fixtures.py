"""Check trusted, locally authored puzzle snippets; never run player submissions."""

import json
import sys

panels = json.load(sys.stdin)
assert len(panels) == 40, f"expected 40 variants, got {len(panels)}"
checks = 0
for panel in panels:
    slot = panel["slots"][0]
    marker = f"[[{slot['slotId']}]]"

    # These templates and edits come from the checked-in catalog, not a game client.
    def run(edit, inputs):
        scope = {}
        exec(panel["template"].replace(marker, edit), scope)
        return scope["solve"](**inputs)

    broken = False
    for fixture in panel["fixtures"]:
        actual = run(panel["referenceEdits"][slot["slotId"]], fixture["input"])
        expected = fixture["expected"]
        assert type(actual) is type(expected) and actual == expected, (
            panel["panelId"], fixture, actual
        )
        try:
            broken |= run(slot["initialEdit"], fixture["input"]) != expected
        except IndexError:
            broken = True
        checks += 1
    assert broken, f"{panel['panelId']}: no fixture catches the original bug"

print(f"{checks} reference fixtures passed; all 40 starting edits were caught")
