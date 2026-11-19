# Phase 3 in plain English

This is a learning companion to the [technical project guide](README.md#phase-3-specification).
That guide keeps the detailed rules and task status. Start here if the names and
code in `puzzles.ts` are unfamiliar.

The current Python data lives in `python-catalog.ts` and has 20 concepts with two
variants each. The combined-reading walkthrough below uses an **older teaching
example** that is no longer in the catalog; it explains templates and fixtures,
but its variable names and exact code do not describe the current P01.

## What are we building?

Phase 3 prepares the puzzles and the server code that checks players' edits.
It works toward **T6: Server-Side Checking**.

For example, a puzzle asks the team to repair code that combines two sensor
readings. The Spec Holder reads the instructions. The Programmer sees broken
code and changes its permitted part. The server checks the submitted edit and
reports whether it solves the authored puzzle.

The timer, losing chances, and defusing or detonating the bomb come in Phase 4.
Phase 3 supplies the checking result those rules will use.

## What does puzzles.ts do?

[`games/altc4/data/puzzles.ts`](../../games/altc4/data/puzzles.ts) collects the available
puzzles into one catalog. Their descriptions are organized by language:

- [`types.ts`](../../games/altc4/data/types.ts) describes the fields a puzzle needs.
- [`python-catalog.ts`](../../games/altc4/data/python-catalog.ts) contains the
  Python concepts and exports their A/B variants in `pythonPuzzles`.
- [`java.ts`](../../games/altc4/data/java.ts) and [`cpp.ts`](../../games/altc4/data/cpp.ts)
  are starting files for your language catalogs; they do not contain puzzles yet.
- `puzzles.ts` collects the available language arrays. At present, only the Python
  array is imported and included.

The **Combined sensor reading** walkthrough below is an older worked example.

The file answers questions such as:

- What is this puzzle called?
- What instructions should the Spec Holder receive?
- What code should the Programmer see and be allowed to edit?
- What is a known correct edit?
- What example inputs and results should the checker use?

It currently stores information only. It does not draw a screen, accept edits,
or judge answers. It is not connected to the running game yet. Later server code
will read these descriptions to select puzzles, send the appropriate information
to each player, and check submissions.

The file is written in TypeScript, even though this particular puzzle contains
Python code. The Python code is stored as text inside the TypeScript file.

## What is a template?

A template is the puzzle's starting code with a marked space for an editable part.
Our example stores this text:

```python
def combined_reading(values):
    total = [[expr]]
    return total
```

`[[expr]]` means “put the text for the edit slot named expr here.” We chose that
marker for this game; it is not Python syntax. `expr` is short for “expression,”
which means a piece of code that produces a value, such as `2 + 3`.

The surrounding function is intended to stay locked. The Programmer will edit
only the expression that replaces this marker.

The puzzle's `initialEdit` is `values[0] - values[1]`. When the future presentation
code fills the marker with that starting text, the player will see:

```python
def combined_reading(values):
    total = values[0] - values[1]
    return total
```

`values[0]` is the first reading; `values[1]` is the second. The bug is subtraction:
the instructions ask the team to combine the readings by adding them.
After a correct repair, the displayed code would be:

```python
def combined_reading(values):
    total = values[0] + values[1]
    return total
```

We keep one template and change the slot text. That gives the game a clear
boundary between locked code and the permitted edit. The future server must
enforce that boundary, even if a player sends a request without using the editor.
Filling the template for display does not mean the server will execute that Python
text. The planned checker interprets only the small set of permitted edits.

In the older example, the template was written as an array of three strings followed by
`.join("\n")`. Each string is one line. Joining them with `\n` inserts line breaks
and produces the multiline text shown above.

## What do the other names mean?

| Name in the file | Plain-English meaning |
| --- | --- |
| `PuzzleDefinition` | The list of information each puzzle description must contain |
| `pythonSumPanel` | The name of the older teaching example, no longer a current export |
| `puzzles` | The combined collection; currently 40 Python variants across 20 concepts |
| `panelId` | A stable name the server uses to identify a puzzle |
| `language` | The programming language shown in the puzzle |
| `title` | The puzzle's displayed name |
| `brief`, `checklist` | Instructions and reminders intended for the Spec Holder |
| `template` | The code text containing the marked editable space |
| `slots` | Descriptions of the editable spaces; this puzzle has one named `expr` |
| `initialEdit` | The broken text that initially fills a slot |
| `grammar`, `grammarSummary` | The edit rule's name and a readable description of permitted syntax |
| `allowedAtoms` | Exact named pieces the expression may use, currently `values[0]` and `values[1]` |
| `validationKind` | A label telling the future checker which authored behavior model this puzzle needs |
| `referenceEdits` | A known correct edit kept privately on the server |
| `fixtures` | Example inputs and their expected results, also kept on the server |
| `originalBugExplanation` | Text explaining the bug for the later results screen |

`interface` declares a TypeScript description of an object's required fields.
It helps catch mistakes such as leaving out the puzzle title. The objects in
`python-catalog.ts` supply the current values. `export` lets another file import
a name later. `readonly` asks TypeScript to prevent changes through that type;
it does not encrypt the data or decide who can receive it.

## What is a fixture?

A fixture is an example the future checker can use to test the player's edit.
This entry in our file says that readings 2 and 3 should produce 5:

```ts
{ input: { values: [2, 3] }, expected: 5 }
```

The broken subtraction produces `-1`, so it fails this example. Addition produces
`5`, so it passes this example. More inputs help catch edits that only work by
accident: the existing examples also include zero and a negative reading.

The future checker should accept `values[1] + values[0]` too, because reversing
the addition still gives the required result. Comparing text against a single
stored answer would miss that. Passing one example alone is also insufficient.

This puzzle permits only a small set of expression syntax: the two indexed
readings, non-negative decimal integers, addition, subtraction and parentheses.
`sum(values)` is outside those edit rules, even though it could be valid Python.
The allowed syntax and the required result are two separate things to check.

## Who receives which information?

The Spec Holder should receive the brief and checklist. The Programmer should
receive the code template and permitted slot information. The host should receive
shared panel information such as the title.

References and fixtures must stay on the server during play. Later we will write
functions that build each player's response from explicitly selected fields.
That step is called a role projection in the technical guide. Sending an entire puzzle definition would expose private answers and fixtures.

## What do I build, and in what order?

1. Understand and review this first puzzle description. Check that its instructions,
   broken expression, correct edit and expected results agree.
2. Write the functions that choose which fields each role receives, with tests
   proving private information stays private.
3. Write the checker for this first kind of expression. Test correct, equivalent,
   incorrect and unsupported edits.
4. Write the Java and C++ catalogs and checking models. The current content goal
   is 20 shared concepts per language, with two variants for each concept.
5. Connect checking to the existing room connection so a real Programmer can
   submit an edit and receive its result. Verify permissions and private delivery.

Phase 3 is complete only when actual submissions can be checked for all three
languages and the required content, privacy and error checks pass. One puzzle
description is the first step toward T6.

For your next small edit, use `P01` in `python-catalog.ts` as a reference for a
Java or C++ definition. Work out what each A/B variant should return for zero and
negative inputs, then check its broken edit and intended repair against those cases.
