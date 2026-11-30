"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.pythonPuzzles = void 0;
// This is TypeScript data: each template is Python text, not code run by this file.
// In templates, \n creates a new line and [[edit]] is replaced for display/checking.
/*
P01 reference: this copy is commented out and is not a second playable puzzle.
Use its structure as a starting point when writing a Java or C++ concept.

{
  conceptId: "P01", // Shared ID; the exported variants receive A and B suffixes.
  title: "Twin-cell junction", // Panel name shown to players.
  difficulty: "easy", // Used to identify the panel's difficulty.
  template: "def solve(a, b):\n    return a [[edit]] b", // Locked code with an editable marker.
  inputConstraints: "a, b: whole-number cell readings (negative allowed).", // Inputs this puzzle is designed to support.
  slot: {
    slotId: "edit", // Matches [[edit]] in the template.
    grammar: "arithmeticOperator", // The player edits an arithmetic operator.
    grammarSummary: "Choose +, -, or *.", // Describes the permitted edits.
    allowedAtoms: [], // No variable names are needed inside this operator slot.
    initialEdit: "*", // Starting bug: multiplies the readings.
  },
  originalBugExplanation: "The original multiplication does not perform the requested operation.",
  variants: [
    {
      brief: "Combine both readings by addition.", // Spec Holder's goal for P01-A.
      examples: "Examples: (a = 2, b = 3) → 5; (a = -2, b = 5) → 3.", // Visible to the Spec Holder.
      referenceEdit: "+", // One correct edit; keep it private.
      fixtures: [ // Private input/output cases used to check the edit.
        { input: { a: 2, b: 3 }, expected: 5 },
        { input: { a: -2, b: 5 }, expected: 3 },
      ],
    },
    {
      brief: "Find the first reading minus the second.", // Spec Holder's goal for P01-B.
      examples: "Examples: (a = 2, b = 3) → -1; (a = -2, b = 5) → -7.",
      referenceEdit: "-",
      fixtures: [
        { input: { a: 2, b: 3 }, expected: -1 },
        { input: { a: -2, b: 5 }, expected: -7 },
      ],
    },
  ],
},
*/
const concepts = [
    // a and b are sensor readings; the editable operator decides how to combine them.
    {
        conceptId: "P01",
        title: "Twin-cell junction",
        difficulty: "easy",
        template: "def solve(a, b):\n    return a [[edit]] b",
        inputConstraints: "a, b: whole-number cell readings (negative allowed).",
        slot: {
            slotId: "edit",
            grammar: "arithmeticOperator",
            grammarSummary: "Choose +, -, or *.",
            allowedAtoms: [],
            initialEdit: "*",
        },
        originalBugExplanation: "The original multiplication does not perform the requested operation.",
        variants: [
            {
                brief: "Combine both readings by addition.",
                examples: "Examples: (a = 2, b = 3) → 5; (a = -2, b = 5) → 3.",
                referenceEdit: "+",
                fixtures: [
                    { input: { a: 2, b: 3 }, expected: 5 },
                    { input: { a: -2, b: 5 }, expected: 3 },
                ],
            },
            {
                brief: "Find the first reading minus the second.",
                examples: "Examples: (a = 2, b = 3) → -1; (a = -2, b = 5) → -7.",
                referenceEdit: "-",
                fixtures: [
                    { input: { a: 2, b: 3 }, expected: -1 },
                    { input: { a: -2, b: 5 }, expected: -7 },
                ],
            },
        ],
    },
    // x is one reading; compare it with zero to identify its direction.
    {
        conceptId: "P02",
        title: "Signal direction",
        difficulty: "easy",
        template: "def solve(x):\n    return x [[edit]] 0",
        inputConstraints: "x: one whole-number reading (negative allowed).",
        slot: {
            slotId: "edit",
            grammar: "comparison",
            grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
            allowedAtoms: [],
            initialEdit: "==",
        },
        originalBugExplanation: "Checking equality with zero misses the requested direction.",
        variants: [
            {
                brief: "Report whether the reading is above zero.",
                examples: "Examples: x = 3 → true; x = 0 → false.",
                referenceEdit: ">",
                fixtures: [
                    { input: { x: 3 }, expected: true },
                    { input: { x: 0 }, expected: false },
                    { input: { x: -3 }, expected: false },
                ],
            },
            {
                brief: "Report whether the reading is below zero.",
                examples: "Examples: x = -2 → true; x = 0 → false.",
                referenceEdit: "<",
                fixtures: [
                    { input: { x: -2 }, expected: true },
                    { input: { x: 0 }, expected: false },
                    { input: { x: 12 }, expected: false },
                ],
            },
        ],
    },
    // The comparison with 10 controls whether the boundary itself is included.
    {
        conceptId: "P03",
        title: "Activation boundary",
        difficulty: "easy",
        template: "def solve(x):\n    return x [[edit]] 10",
        inputConstraints: "x: one whole-number reading.",
        slot: {
            slotId: "edit",
            grammar: "comparison",
            grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
            allowedAtoms: [],
            initialEdit: "==",
        },
        originalBugExplanation: "The original condition only accepts the boundary.",
        variants: [
            {
                brief: "Activate at 10 or above.",
                examples: "Examples: x = 10 → true; x = 9 → false.",
                referenceEdit: ">=",
                fixtures: [
                    { input: { x: 10 }, expected: true },
                    { input: { x: 9 }, expected: false },
                    { input: { x: 11 }, expected: true },
                ],
            },
            {
                brief: "Activate above 10, but not at 10.",
                examples: "Examples: x = 10 → false; x = 11 → true.",
                referenceEdit: ">",
                fixtures: [
                    { input: { x: 10 }, expected: false },
                    { input: { x: 11 }, expected: true },
                    { input: { x: 0 }, expected: false },
                ],
            },
        ],
    },
    // a and b are compared to determine which reading is larger.
    {
        conceptId: "P04",
        title: "Voltage balance",
        difficulty: "easy",
        template: "def solve(a, b):\n    return a [[edit]] b",
        inputConstraints: "a, b: whole-number readings to compare (negative allowed).",
        slot: {
            slotId: "edit",
            grammar: "comparison",
            grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
            allowedAtoms: [],
            initialEdit: "==",
        },
        originalBugExplanation: "Equality does not compare the readings in the requested direction.",
        variants: [
            {
                brief: "Report whether the first reading is lower than the second.",
                examples: "Examples: (a = 2, b = 3) → true; (a = 3, b = 3) → false.",
                referenceEdit: "<",
                fixtures: [
                    { input: { a: 2, b: 3 }, expected: true },
                    { input: { a: 3, b: 3 }, expected: false },
                    { input: { a: 1, b: -1 }, expected: false },
                ],
            },
            {
                brief: "Report whether the first reading is higher than the second.",
                examples: "Examples: (a = 3, b = 2) → true; (a = 3, b = 3) → false.",
                referenceEdit: ">",
                fixtures: [
                    { input: { a: 3, b: 2 }, expected: true },
                    { input: { a: 3, b: 3 }, expected: false },
                    { input: { a: -3, b: 0 }, expected: false },
                ],
            },
        ],
    },
    // The editable comparison determines whether two readings match or differ.
    {
        conceptId: "P05",
        title: "Twin-sensor link",
        difficulty: "easy",
        template: "def solve(a, b):\n    return a [[edit]] b",
        inputConstraints: "a, b: whole-number readings to compare (negative allowed).",
        slot: {
            slotId: "edit",
            grammar: "comparison",
            grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
            allowedAtoms: [],
            initialEdit: ">",
        },
        originalBugExplanation: "The original comparison checks order instead of the requested relationship.",
        variants: [
            {
                brief: "Report whether the two readings match.",
                examples: "Examples: (a = 4, b = 4) → true; (a = 4, b = 5) → false.",
                referenceEdit: "==",
                fixtures: [
                    { input: { a: 4, b: 4 }, expected: true },
                    { input: { a: 4, b: 5 }, expected: false },
                    { input: { a: 3, b: 1 }, expected: false },
                ],
            },
            {
                brief: "Report whether the two readings differ.",
                examples: "Examples: (a = 4, b = 5) → true; (a = 4, b = 4) → false.",
                referenceEdit: "!=",
                fixtures: [
                    { input: { a: 4, b: 5 }, expected: true },
                    { input: { a: 4, b: 4 }, expected: false },
                    { input: { a: 3, b: 2 }, expected: true },
                ],
            },
        ],
    },
    // a and b are added first, then their sum is compared with target.
    {
        conceptId: "P06",
        title: "Pair checksum",
        difficulty: "easy",
        template: "def solve(a, b, target):\n    return a + b [[edit]] target",
        inputConstraints: "a, b: whole-number readings; target: the total to test. All may be negative.",
        slot: {
            slotId: "edit",
            grammar: "comparison",
            grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
            allowedAtoms: [],
            initialEdit: ">",
        },
        originalBugExplanation: "The original test checks whether the sum is larger, not the requested relationship.",
        variants: [
            {
                brief: "Report whether the two readings add up to the target.",
                examples: "Examples: (a = 2, b = 3, target = 5) → sum 5 → true; (a = 2, b = 3, target = 6) → sum 5 → false.",
                referenceEdit: "==",
                fixtures: [
                    { input: { a: 2, b: 3, target: 5 }, expected: true },
                    { input: { a: 2, b: 3, target: 6 }, expected: false },
                    { input: { a: 2, b: -1, target: -2 }, expected: false },
                ],
            },
            {
                brief: "Report whether the sum differs from the target.",
                examples: "Examples: (a = 2, b = 3, target = 6) → sum 5 → true; (a = 2, b = 3, target = 5) → sum 5 → false.",
                referenceEdit: "!=",
                fixtures: [
                    { input: { a: 2, b: 3, target: 6 }, expected: true },
                    { input: { a: 2, b: 3, target: 5 }, expected: false },
                    { input: { a: 2, b: 1, target: -3 }, expected: true },
                ],
            },
        ],
    },
    // x % 2 gives the remainder after division by 2; the puzzle uses non-negative x.
    {
        conceptId: "P07",
        title: "Parity relay",
        difficulty: "easy",
        template: "def solve(x):\n    return x % 2 [[edit]] 0",
        inputConstraints: "x: whole-number reading, zero or positive.",
        slot: {
            slotId: "edit",
            grammar: "comparison",
            grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
            allowedAtoms: [],
            initialEdit: "<",
        },
        originalBugExplanation: "The original remainder is never negative for the allowed inputs, so the condition never succeeds.",
        variants: [
            {
                brief: "Report whether the reading is even, including zero.",
                examples: "Examples: x = 0 → remainder 0 → true; x = 3 → remainder 1 → false.",
                referenceEdit: "==",
                fixtures: [
                    { input: { x: 0 }, expected: true },
                    { input: { x: 3 }, expected: false },
                ],
            },
            {
                brief: "Report whether the reading is odd.",
                examples: "Examples: x = 3 → remainder 1 → true; x = 4 → remainder 0 → false.",
                referenceEdit: "!=",
                fixtures: [
                    { input: { x: 3 }, expected: true },
                    { input: { x: 4 }, expected: false },
                ],
            },
        ],
    },
    // n is the list length, not a pointer; valid indexes run from 0 to n - 1.
    {
        conceptId: "P08",
        title: "First or last",
        difficulty: "easy",
        template: "def solve(values):\n    n = len(values)\n    return values[[[edit]]]",
        inputConstraints: "values: array of whole-number readings (at least one; negative allowed).",
        slot: {
            slotId: "edit",
            grammar: "expression",
            grammarSummary: "Use n, non-negative decimal integers, +, -, and parentheses.",
            allowedAtoms: ["n"],
            initialEdit: "n",
        },
        originalBugExplanation: "Index n is past the last valid array position.",
        variants: [
            {
                brief: "Return the first reading.",
                examples: "Examples: values = [4, 7, 9] → 4; values = [5] → 5.",
                referenceEdit: "0",
                fixtures: [
                    { input: { values: [4, 7, 9] }, expected: 4 },
                    { input: { values: [5] }, expected: 5 },
                ],
            },
            {
                brief: "Return the last reading.",
                examples: "Examples: values = [4, 7, 9] → 9; values = [5] → 5.",
                referenceEdit: "n - 1",
                fixtures: [
                    { input: { values: [4, 7, 9] }, expected: 9 },
                    { input: { values: [5] }, expected: 5 },
                ],
            },
        ],
    },
    // i is a list index, and count tracks how many readings meet the condition.
    {
        conceptId: "P09",
        title: "Sensor count",
        difficulty: "easy",
        template: "def solve(values):\n    n = len(values)\n    count = 0\n    for i in range(n):\n        if values[i] [[edit]] 0:\n            count += 1\n    return count",
        inputConstraints: "values: array of whole-number readings (may be empty; negative allowed).",
        slot: {
            slotId: "edit",
            grammar: "comparison",
            grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
            allowedAtoms: [],
            initialEdit: "==",
        },
        originalBugExplanation: "The loop counts zero readings instead of the requested sign.",
        variants: [
            {
                brief: "Count readings above zero.",
                examples: "Examples: values = [-1, 0, 2, 3] → 2 above zero → count 2; values = [0] → 0 above zero → count 0.",
                referenceEdit: ">",
                fixtures: [
                    { input: { values: [-1, 0, 2, 3] }, expected: 2 },
                    { input: { values: [0] }, expected: 0 },
                ],
            },
            {
                brief: "Count readings below zero.",
                examples: "Examples: values = [-1, 0, 2, 3] → 1 below zero → count 1; values = [0] → 0 below zero → count 0.",
                referenceEdit: "<",
                fixtures: [
                    { input: { values: [-1, 0, 2, 3] }, expected: 1 },
                    { input: { values: [0] }, expected: 0 },
                ],
            },
        ],
    },
    // i visits each reading; count increases when the chosen comparison is true.
    {
        conceptId: "P10",
        title: "Zero detector",
        difficulty: "easy",
        template: "def solve(values):\n    n = len(values)\n    count = 0\n    for i in range(n):\n        if values[i] [[edit]] 0:\n            count += 1\n    return count",
        inputConstraints: "values: array of whole-number readings (may be empty; negative allowed).",
        slot: {
            slotId: "edit",
            grammar: "comparison",
            grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
            allowedAtoms: [],
            initialEdit: ">",
        },
        originalBugExplanation: "The loop only counts positive readings.",
        variants: [
            {
                brief: "Count readings equal to zero.",
                examples: "Examples: values = [0, -1, 0, 2] → two zeros → count 2; values = [] → no readings → count 0.",
                referenceEdit: "==",
                fixtures: [
                    { input: { values: [0, -1, 0, 2] }, expected: 2 },
                    { input: { values: [] }, expected: 0 },
                    { input: { values: [-1, -3, 0, -2, 1, 0] }, expected: 2 },
                ],
            },
            {
                brief: "Count readings different from zero.",
                examples: "Examples: values = [0, -1, 0, 2] → two nonzeros → count 2; values = [] → no readings → count 0.",
                referenceEdit: "!=",
                fixtures: [
                    { input: { values: [0, -1, 0, 2] }, expected: 2 },
                    { input: { values: [] }, expected: 0 },
                    { input: { values: [-3, 1, 0, 3, -2, 0] }, expected: 4 },
                ],
            },
        ],
    },
    // best starts at the first reading and stores the highest or lowest value found.
    {
        conceptId: "P11",
        title: "Thermal scan",
        difficulty: "easy",
        template: "def solve(values):\n    n = len(values)\n    best = values[0]\n    for i in range(1, n):\n        if values[i] [[edit]] best:\n            best = values[i]\n    return best",
        inputConstraints: "values: array of whole-number readings (at least one; negative allowed).",
        slot: {
            slotId: "edit",
            grammar: "comparison",
            grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
            allowedAtoms: [],
            initialEdit: "==",
        },
        originalBugExplanation: "The scan only updates when a reading equals the current best.",
        variants: [
            {
                brief: "Find the highest reading.",
                examples: "Examples: values = [4, -2, 7] → highest 7; values = [-5] → highest -5.",
                referenceEdit: ">",
                fixtures: [
                    { input: { values: [4, -2, 7] }, expected: 7 },
                    { input: { values: [-5] }, expected: -5 },
                    { input: { values: [-2, 0, 3, 1] }, expected: 3 },
                ],
            },
            {
                brief: "Find the lowest reading.",
                examples: "Examples: values = [4, -2, 7] → lowest -2; values = [-5] → lowest -5.",
                referenceEdit: "<",
                fixtures: [
                    { input: { values: [4, -2, 7] }, expected: -2 },
                    { input: { values: [-5] }, expected: -5 },
                ],
            },
        ],
    },
    // Each reading is compared with target; return ends the search at the first match.
    {
        conceptId: "P12",
        title: "Access check",
        difficulty: "easy",
        template: "def solve(values, target):\n    n = len(values)\n    for i in range(n):\n        if values[i] [[edit]] target:\n            return True\n    return False",
        inputConstraints: "values: array of whole-number readings (may be empty); target: the reading to look for.",
        slot: {
            slotId: "edit",
            grammar: "comparison",
            grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
            allowedAtoms: [],
            initialEdit: ">",
        },
        originalBugExplanation: "The original test looks for a value greater than the target.",
        variants: [
            {
                brief: "Report whether at least one reading equals the target.",
                examples: "Examples: values = [2, 5], target = 5 → match → true; values = [], target = 5 → no readings → false.",
                referenceEdit: "==",
                fixtures: [
                    { input: { values: [2, 5], target: 5 }, expected: true },
                    { input: { values: [], target: 5 }, expected: false },
                    { input: { values: [2, -1], target: -2 }, expected: false },
                    { input: { values: [-3, 0, 2, -2], target: 3 }, expected: false },
                ],
            },
            {
                brief: "Report whether at least one reading differs from the target.",
                examples: "Examples: values = [5, 2], target = 5 → 2 differs → true; values = [5, 5], target = 5 → all match → false.",
                referenceEdit: "!=",
                fixtures: [
                    { input: { values: [5, 5], target: 5 }, expected: false },
                    { input: { values: [5, 2], target: 5 }, expected: true },
                    { input: { values: [2, -1], target: -2 }, expected: true },
                ],
            },
        ],
    },
    // The three comparisons together check the relationship between a, b, and c.
    {
        conceptId: "P13",
        title: "Triple contact",
        difficulty: "easy",
        template: "def solve(a, b, c):\n    return a [[edit]] b and b != c and a != c",
        inputConstraints: "a, b, c: three whole-number readings to compare (negative allowed).",
        slot: {
            slotId: "edit",
            grammar: "comparison",
            grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
            allowedAtoms: [],
            initialEdit: ">",
        },
        originalBugExplanation: "The first comparison checks ordering instead of the requested relationship.",
        variants: [
            {
                brief: "Report whether all three readings are distinct.",
                examples: "Examples: (a = 1, b = 2, c = 3) → all different → true; (a = 1, b = 1, c = 3) → repeat → false.",
                referenceEdit: "!=",
                fixtures: [
                    { input: { a: 1, b: 2, c: 3 }, expected: true },
                    { input: { a: 1, b: 1, c: 3 }, expected: false },
                    { input: { a: 1, b: -1, c: -3 }, expected: true },
                ],
            },
            {
                brief: "Report whether the first two readings match and the third differs from both.",
                examples: "Examples: (a = 1, b = 1, c = 3) → first two match, third differs → true; (a = 1, b = 2, c = 3) → all different → false.",
                referenceEdit: "==",
                fixtures: [
                    { input: { a: 1, b: 1, c: 3 }, expected: true },
                    { input: { a: 1, b: 2, c: 3 }, expected: false },
                    { input: { a: 3, b: -3, c: 0 }, expected: false },
                ],
            },
        ],
    },
    // n is the list length; the edited range limit controls how many items are added.
    {
        conceptId: "P14",
        title: "Range sweep",
        difficulty: "easy",
        template: "def solve(values):\n    n = len(values)\n    total = 0\n    for i in range([[edit]]):\n        total += values[i]\n    return total",
        inputConstraints: "values: array of whole-number readings (may be empty).",
        slot: {
            slotId: "edit",
            grammar: "expression",
            grammarSummary: "Use n, non-negative decimal integers, +, -, and parentheses.",
            allowedAtoms: ["n"],
            initialEdit: "0",
        },
        originalBugExplanation: "The original loop never visits any readings.",
        variants: [
            {
                brief: "Add every reading in the array.",
                examples: "Examples: values = [3, 5, 7] → 3 + 5 + 7 = 15; values = [] → 0.",
                referenceEdit: "n",
                fixtures: [
                    { input: { values: [3, 5, 7] }, expected: 15 },
                    { input: { values: [] }, expected: 0 },
                ],
            },
            {
                brief: "Add every reading except the last; empty arrays total zero.",
                examples: "Examples: values = [3, 5, 7] → skip last → 3 + 5 = 8; values = [] → 0.",
                referenceEdit: "n - 1",
                fixtures: [
                    { input: { values: [3, 5, 7] }, expected: 8 },
                    { input: { values: [] }, expected: 0 },
                ],
            },
        ],
    },
    // i counts from 0 up to, but not including, n; total accumulates the chosen values.
    {
        conceptId: "P15",
        title: "Counted sequence",
        difficulty: "easy",
        template: "def solve(n):\n    total = 0\n    for i in range(n):\n        total += [[edit]]\n    return total",
        inputConstraints: "n: whole number 0–100; how many loop steps run.",
        slot: {
            slotId: "edit",
            grammar: "expression",
            grammarSummary: "Use i, non-negative decimal integers, +, -, and parentheses.",
            allowedAtoms: ["i"],
            initialEdit: "0",
        },
        originalBugExplanation: "The original loop repeatedly adds zero.",
        variants: [
            {
                brief: "Add the whole numbers from 0 up to but not including n.",
                examples: "Examples: n = 4 → 0 + 1 + 2 + 3 = 6; n = 0 → no steps → 0.",
                referenceEdit: "i",
                fixtures: [
                    { input: { n: 4 }, expected: 6 },
                    { input: { n: 1 }, expected: 0 },
                    { input: { n: 2 }, expected: 1 },
                    { input: { n: 100 }, expected: 4950 },
                    { input: { n: 0 }, expected: 0 },
                ],
            },
            {
                brief: "Add the whole numbers from 1 through n.",
                examples: "Examples: n = 4 → 1 + 2 + 3 + 4 = 10; n = 0 → no steps → 0.",
                referenceEdit: "i + 1",
                fixtures: [
                    { input: { n: 4 }, expected: 10 },
                    { input: { n: 1 }, expected: 1 },
                    { input: { n: 2 }, expected: 3 },
                    { input: { n: 100 }, expected: 5050 },
                    { input: { n: 0 }, expected: 0 },
                ],
            },
        ],
    },
    // i is an index; n - 1 - i locates the matching position from the other end.
    {
        conceptId: "P16",
        title: "Mirror contacts",
        difficulty: "moderate",
        template: "def solve(values):\n    n = len(values)\n    for i in range(n // 2):\n        if values[i] [[edit]] values[n - 1 - i]:\n            return False\n    return True",
        inputConstraints: "values: array of whole-number readings (may be empty or have one reading).",
        slot: {
            slotId: "edit",
            grammar: "comparison",
            grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
            allowedAtoms: [],
            initialEdit: ">",
        },
        originalBugExplanation: "The original condition rejects only one ordering of unequal pairs.",
        variants: [
            {
                brief: "Report whether the sequence reads the same from either end.",
                examples: "Examples: values = [1, 2, 1] → mirrored pairs match → true; values = [1, 2] → 1 vs 2 differ → false.",
                referenceEdit: "!=",
                fixtures: [
                    { input: { values: [1, 2, 1] }, expected: true },
                    { input: { values: [1, 2] }, expected: false },
                    { input: { values: [3, 1, -1] }, expected: false },
                ],
            },
            {
                brief: "Report whether every mirrored pair is different. A sequence of length zero or one counts as true.",
                examples: "Examples: values = [1, 2] → 1 vs 2 differ → true; values = [1, 2, 1] → outer pair matches → false.",
                referenceEdit: "==",
                fixtures: [
                    { input: { values: [1, 2] }, expected: true },
                    { input: { values: [1, 2, 1] }, expected: false },
                    { input: { values: [1, 3, -2] }, expected: true },
                ],
            },
        ],
    },
    // i starts at 1 so values[i - 1] refers to the previous reading safely.
    {
        conceptId: "P17",
        title: "Adjacent contact",
        difficulty: "moderate",
        template: "def solve(values):\n    n = len(values)\n    for i in range(1, n):\n        if values[i] [[edit]] values[i - 1]:\n            return True\n    return False",
        inputConstraints: "values: array of whole-number readings (may be empty).",
        slot: {
            slotId: "edit",
            grammar: "comparison",
            grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
            allowedAtoms: [],
            initialEdit: ">",
        },
        originalBugExplanation: "The original scan checks only for an increase.",
        variants: [
            {
                brief: "Report whether any neighboring readings match.",
                examples: "Examples: values = [2, 2, 4] → 2 and 2 match → true; values = [2, 4] → no matching neighbors → false.",
                referenceEdit: "==",
                fixtures: [
                    { input: { values: [2, 2, 4] }, expected: true },
                    { input: { values: [2, 4] }, expected: false },
                    { input: { values: [-1, -3] }, expected: false },
                ],
            },
            {
                brief: "Report whether any neighboring readings differ.",
                examples: "Examples: values = [2, 4] → 2 and 4 differ → true; values = [2, 2] → all neighbors match → false.",
                referenceEdit: "!=",
                fixtures: [
                    { input: { values: [2, 4] }, expected: true },
                    { input: { values: [2, 2] }, expected: false },
                    { input: { values: [4, 2] }, expected: true },
                ],
            },
        ],
    },
    // Each reading is compared with its neighbor; equality matters at the boundary.
    {
        conceptId: "P18",
        title: "Rising circuit",
        difficulty: "moderate",
        template: "def solve(values):\n    n = len(values)\n    for i in range(1, n):\n        if values[i] [[edit]] values[i - 1]:\n            return False\n    return True",
        inputConstraints: "values: array of whole-number readings (may be empty).",
        slot: {
            slotId: "edit",
            grammar: "comparison",
            grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
            allowedAtoms: [],
            initialEdit: "==",
        },
        originalBugExplanation: "The original check rejects equal neighbors but misses decreases.",
        variants: [
            {
                brief: "Check that readings never decrease. Equal neighbors are allowed.",
                examples: "Examples: values = [1, 1, 3] → no drop → true; values = [2, 1] → drop → false.",
                referenceEdit: "<",
                fixtures: [
                    { input: { values: [1, 1, 3] }, expected: true },
                    { input: { values: [2, 1] }, expected: false },
                ],
            },
            {
                brief: "Check that readings strictly increase. Equal neighbors fail.",
                examples: "Examples: values = [1, 2] → rises → true; values = [1, 1, 3] → repeat, not a rise → false.",
                referenceEdit: "<=",
                fixtures: [
                    { input: { values: [1, 1, 3] }, expected: false },
                    { input: { values: [1, 2] }, expected: true },
                    { input: { values: [2, 1] }, expected: false },
                ],
            },
        ],
    },
    // run counts the current streak, while best keeps the longest streak found.
    {
        conceptId: "P19",
        title: "Streak counter",
        difficulty: "moderate",
        template: "def solve(values):\n    n = len(values)\n    run = 0\n    best = 0\n    for i in range(n):\n        if values[i] [[edit]] 0:\n            run += 1\n            if run > best:\n                best = run\n        else:\n            run = 0\n    return best",
        inputConstraints: "values: array of whole-number readings (may be empty).",
        slot: {
            slotId: "edit",
            grammar: "comparison",
            grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
            allowedAtoms: [],
            initialEdit: "<",
        },
        originalBugExplanation: "The original loop measures negative readings instead.",
        variants: [
            {
                brief: "Find the longest consecutive run of positive readings.",
                examples: "Examples: values = [1, 2, 0, 3] → run 1, 2 → length 2; values = [-1] → no positive reading → 0.",
                referenceEdit: ">",
                fixtures: [
                    { input: { values: [1, 2, 0, 3] }, expected: 2 },
                    { input: { values: [-1] }, expected: 0 },
                ],
            },
            {
                brief: "Find the longest consecutive run of non-negative readings.",
                examples: "Examples: values = [1, 0, -1, 2] → run 1, 0 → length 2; values = [-1] → no non-negative reading → 0.",
                referenceEdit: ">=",
                fixtures: [
                    { input: { values: [1, 0, -1, 2] }, expected: 2 },
                    { input: { values: [-1] }, expected: 0 },
                ],
            },
        ],
    },
    // i and j are indexes into the list; j starts after i so positions are distinct.
    {
        conceptId: "P20",
        title: "Paired contacts",
        difficulty: "moderate",
        template: "def solve(values, target):\n    n = len(values)\n    for i in range(n):\n        for j in range(i + 1, n):\n            if values[i] + values[j] [[edit]] target:\n                return True\n    return False",
        inputConstraints: "values: array of whole-number readings (may be empty); target: the pair sum to test.",
        slot: {
            slotId: "edit",
            grammar: "comparison",
            grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
            allowedAtoms: [],
            initialEdit: ">",
        },
        originalBugExplanation: "The original comparison tests whether the pair sum exceeds the target.",
        variants: [
            {
                brief: "Report whether two different positions contain readings that sum to the target.",
                examples: "Examples: values = [2, 3, 8], target = 5 → 2 + 3 = 5 → true; values = [2], target = 4 → no pair → false.",
                referenceEdit: "==",
                fixtures: [
                    { input: { values: [2, 3, 8], target: 5 }, expected: true },
                    { input: { values: [2], target: 4 }, expected: false },
                    { input: { values: [2, 3], target: 5 }, expected: true },
                    { input: { values: [3, -2, 1], target: 2 }, expected: false },
                ],
            },
            {
                brief: "Report whether two different positions contain readings whose sum differs from the target.",
                examples: "Examples: values = [2, 4], target = 5 → 2 + 4 = 6 differs → true; values = [2, 3], target = 5 → 2 + 3 = 5 matches → false.",
                referenceEdit: "!=",
                fixtures: [
                    { input: { values: [2, 3], target: 5 }, expected: false },
                    { input: { values: [2, 4], target: 5 }, expected: true },
                    { input: { values: [1, 1], target: 5 }, expected: true },
                ],
            },
        ],
    },
];
// flatMap creates two complete PuzzleDefinitions per concept and combines them.
// index 0 becomes A and index 1 becomes B; the panel ID lets the manual match it.
// The server must explicitly choose which fields each role receives.
exports.pythonPuzzles = concepts.flatMap((concept) => concept.variants.map((variant, index) => {
    const variantId = index === 0 ? "A" : "B";
    return {
        panelId: `python-${concept.conceptId.toLowerCase()}-${variantId.toLowerCase()}`,
        language: "python",
        conceptId: concept.conceptId,
        variant: variantId,
        difficulty: concept.difficulty,
        title: concept.title,
        brief: variant.brief,
        checklist: [
            `Inputs: ${concept.inputConstraints}`,
            variant.examples,
        ],
        template: concept.template,
        slots: [concept.slot],
        // This identifies a future trusted behavior model; it does not run a checker.
        validationKind: `python:${concept.conceptId}`,
        // The "edit" key matches [[edit]] in the template; these fields stay private.
        referenceEdits: { edit: variant.referenceEdit },
        fixtures: variant.fixtures,
        originalBugExplanation: concept.originalBugExplanation,
    };
}));
