import type { EditSlot, PuzzleDefinition, PuzzleFixture } from "./types";

// C++ shares the same 20 concepts as Python and Java, but the locked template
// uses C++ declarations, vectors and boolean spelling.
// Fixtures and reference edits stay server-side; do not send them to players.
interface CppVariant {
  brief: string; // The goal shown to the Spec Holder.
  examples: string; // Examples shown to the Spec Holder, not the secret answer.
  referenceEdit: string; // One known correct edit; keep this on the server.
  fixtures: readonly PuzzleFixture[]; // Private input/output cases for checking edits.
}

// A concept holds the code and metadata shared by its two variants.
interface CppConcept {
  conceptId: string; // The shared ID, such as P01; the variant adds A or B.
  title: string;
  difficulty: "easy" | "moderate";
  template: string; // C++ code stored as text; [[edit]] marks the editable slot.
  inputConstraints: string; // States which inputs the puzzle supports.
  slot: EditSlot; // Describes the starting edit and the permitted syntax.
  originalBugExplanation: string; // Explain the starting bug after the round.
  variants: readonly [CppVariant, CppVariant]; // A and B, in that order.
}

// This is TypeScript data: each template is C++ text, not code run by this file.
// In templates, \n creates a new line and [[edit]] is replaced for display/checking.
// Templates are complete free functions so the Programmer sees realistic context.
// The checker never compiles this text; it interprets the edited slot with a
// small behavior model (see games/altc4/server/checker.ts).
// std::vector::size() returns size_t, so the locked line converts it to int
// once; the editable expressions then work with ordinary non-negative ints.
const concepts: readonly CppConcept[] = [
  // a and b are sensor readings; the editable operator decides how to combine them.
  {
    conceptId: "P01",
    title: "Twin-cell junction",
    difficulty: "easy",
    template: "int solve(int a, int b) {\n    return a [[edit]] b;\n}",
    inputConstraints: "One reading from each cell. The readings can be negative, but they don't have decimals.",
    slot: {
      slotId: "edit",
      grammar: "arithmeticOperator",
      grammarSummary: "Choose +, -, or *.",
      allowedAtoms: [],
      initialEdit: "*",
    },
    originalBugExplanation:
      "The original multiplication does not perform the requested operation.",
    variants: [
      {
        brief: "Combine both readings by addition.",
        examples: "Examples: Add 2 and 3 to get 5. Add -2 and 5 to get 3.",
        referenceEdit: "+",
        fixtures: [
          { input: { a: 2, b: 3 }, expected: 5 },
          { input: { a: -2, b: 5 }, expected: 3 },
        ],
      },
      {
        brief: "Find the first reading minus the second.",
        examples: "Examples: Take 3 away from 2 to get -1. Take 5 away from -2 to get -7.",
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
    template: "bool solve(int x) {\n    return x [[edit]] 0;\n}",
    inputConstraints: "One reading. It can be negative, but it doesn't have decimals.",
    slot: {
      slotId: "edit",
      grammar: "comparison",
      grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
      allowedAtoms: [],
      initialEdit: "==",
    },
    originalBugExplanation:
      "Checking equality with zero misses the requested direction.",
    variants: [
      {
        brief: "Report whether the reading is above zero.",
        examples: "Examples: A reading of 3 is above zero, so the answer is true. A reading of 0 is not above zero, so the answer is false.",
        referenceEdit: ">",
        fixtures: [
          { input: { x: 3 }, expected: true },
          { input: { x: 0 }, expected: false },
          { input: { x: -3 }, expected: false },
        ],
      },
      {
        brief: "Report whether the reading is below zero.",
        examples: "Examples: A reading of -2 is below zero, so the answer is true. A reading of 0 is not below zero, so the answer is false.",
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
    template: "bool solve(int x) {\n    return x [[edit]] 10;\n}",
    inputConstraints: "One reading. It can be any whole number.",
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
        examples: "Examples: A reading of 9 is below 10, so the answer is false. A reading of 10 is at the cutoff, so the answer is true.",
        referenceEdit: ">=",
        fixtures: [
          { input: { x: 10 }, expected: true },
          { input: { x: 9 }, expected: false },
          { input: { x: 11 }, expected: true },
        ],
      },
      {
        brief: "Activate above 10, but not at 10.",
        examples: "Examples: A reading of 10 is not above 10, so the answer is false. A reading of 11 is above 10, so the answer is true.",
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
    template: "bool solve(int a, int b) {\n    return a [[edit]] b;\n}",
    inputConstraints: "Two readings to compare. They can be negative, but they don't have decimals.",
    slot: {
      slotId: "edit",
      grammar: "comparison",
      grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
      allowedAtoms: [],
      initialEdit: "==",
    },
    originalBugExplanation:
      "Equality does not compare the readings in the requested direction.",
    variants: [
      {
        brief: "Report whether the first reading is lower than the second.",
        examples: "Examples: With readings 2 and 3, the first is lower, so the answer is true. With readings 3 and 3, they are equal, so the answer is false.",
        referenceEdit: "<",
        fixtures: [
          { input: { a: 2, b: 3 }, expected: true },
          { input: { a: 3, b: 3 }, expected: false },
          { input: { a: 1, b: -1 }, expected: false },
        ],
      },
      {
        brief: "Report whether the first reading is higher than the second.",
        examples: "Examples: With readings 3 and 2, the first is higher, so the answer is true. With readings 3 and 3, they are equal, so the answer is false.",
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
    template: "bool solve(int a, int b) {\n    return a [[edit]] b;\n}",
    inputConstraints: "Two readings to compare. They can be negative, but they don't have decimals.",
    slot: {
      slotId: "edit",
      grammar: "comparison",
      grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
      allowedAtoms: [],
      initialEdit: ">",
    },
    originalBugExplanation:
      "The original comparison checks order instead of the requested relationship.",
    variants: [
      {
        brief: "Report whether the two readings match.",
        examples: "Examples: Readings 4 and 4 match, so the answer is true. Readings 4 and 5 do not match, so the answer is false.",
        referenceEdit: "==",
        fixtures: [
          { input: { a: 4, b: 4 }, expected: true },
          { input: { a: 4, b: 5 }, expected: false },
          { input: { a: 3, b: 1 }, expected: false },
        ],
      },
      {
        brief: "Report whether the two readings differ.",
        examples: "Examples: Readings 4 and 5 differ, so the answer is true. Readings 4 and 4 do not differ, so the answer is false.",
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
    template: "bool solve(int a, int b, int target) {\n    return a + b [[edit]] target;\n}",
    inputConstraints: "Two readings and a target total. All three can be negative, but none have decimals.",
    slot: {
      slotId: "edit",
      grammar: "comparison",
      grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
      allowedAtoms: [],
      initialEdit: ">",
    },
    originalBugExplanation:
      "The original test checks whether the sum is larger, not the requested relationship.",
    variants: [
      {
        brief: "Report whether the two readings add up to the target.",
        examples: "Examples: Readings 2 and 3 add up to the target 5, so the answer is true. The same readings add up to 5, not target 6, so the answer is false.",
        referenceEdit: "==",
        fixtures: [
          { input: { a: 2, b: 3, target: 5 }, expected: true },
          { input: { a: 2, b: 3, target: 6 }, expected: false },
          { input: { a: 2, b: -1, target: -2 }, expected: false },
        ],
      },
      {
        brief: "Report whether the sum differs from the target.",
        examples: "Examples: Readings 2 and 3 make 5, which differs from target 6, so the answer is true. Target 5 matches their sum, so the answer is false.",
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
    template: "bool solve(int x) {\n    return x % 2 [[edit]] 0;\n}",
    inputConstraints: "One reading. It is zero or positive, never negative, and has no decimals.",
    slot: {
      slotId: "edit",
      grammar: "comparison",
      grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
      allowedAtoms: [],
      initialEdit: "<",
    },
    originalBugExplanation:
      "The original remainder is never negative for the allowed inputs, so the condition never succeeds.",
    variants: [
      {
        brief: "Report whether the reading is even, including zero.",
        examples: "Examples: A reading of 0 counts as even, so the answer is true. A reading of 3 is odd, so the answer is false.",
        referenceEdit: "==",
        fixtures: [
          { input: { x: 0 }, expected: true },
          { input: { x: 3 }, expected: false },
        ],
      },
      {
        brief: "Report whether the reading is odd.",
        examples: "Examples: A reading of 3 is odd, so the answer is true. A reading of 4 is even, so the answer is false.",
        referenceEdit: "!=",
        fixtures: [
          { input: { x: 3 }, expected: true },
          { input: { x: 4 }, expected: false },
        ],
      },
    ],
  },
  // n is the vector length, not a pointer; valid indexes run from 0 to n - 1.
  {
    conceptId: "P08",
    title: "First or last",
    difficulty: "easy",
    template:
      "int solve(const std::vector<int>& values) {\n    int n = static_cast<int>(values.size());\n    return values[[[edit]]];\n}",
    inputConstraints: "An array with at least one reading. Readings can be negative.",
    slot: {
      slotId: "edit",
      grammar: "expression",
      grammarSummary:
        "Use n, non-negative decimal integers, +, -, and parentheses.",
      allowedAtoms: ["n"],
      initialEdit: "n",
    },
    originalBugExplanation: "Index n is past the last valid vector position.",
    variants: [
      {
        brief: "Return the first reading.",
        examples: "Examples: For readings 4, 7, 9, the first reading is 4. For a single reading 5, the first reading is 5.",
        referenceEdit: "0",
        fixtures: [
          { input: { values: [4, 7, 9] }, expected: 4 },
          { input: { values: [5] }, expected: 5 },
        ],
      },
      {
        brief: "Return the last reading.",
        examples: "Examples: For readings 4, 7, 9, the last reading is 9. For a single reading 5, the last reading is 5.",
        referenceEdit: "n - 1",
        fixtures: [
          { input: { values: [4, 7, 9] }, expected: 9 },
          { input: { values: [5] }, expected: 5 },
        ],
      },
    ],
  },
  // i visits each vector position; count increases when the comparison is true.
  {
    conceptId: "P09",
    title: "Sensor count",
    difficulty: "easy",
    template:
      "int solve(const std::vector<int>& values) {\n    int n = static_cast<int>(values.size());\n    int count = 0;\n    for (int i = 0; i < n; i++) {\n        if (values[i] [[edit]] 0) count++;\n    }\n    return count;\n}",
    inputConstraints: "An array of readings. It can be empty, and readings can be negative.",
    slot: {
      slotId: "edit",
      grammar: "comparison",
      grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
      allowedAtoms: [],
      initialEdit: "==",
    },
    originalBugExplanation:
      "The loop counts zero readings instead of the requested sign.",
    variants: [
      {
        brief: "Count readings above zero.",
        examples: "Examples: Readings -1, 0, 2, 3 include two readings above zero, so the count is 2. A single reading of 0 is not above zero, so the count is 0.",
        referenceEdit: ">",
        fixtures: [
          { input: { values: [-1, 0, 2, 3] }, expected: 2 },
          { input: { values: [0] }, expected: 0 },
        ],
      },
      {
        brief: "Count readings below zero.",
        examples: "Examples: Readings -1, 0, 2, 3 include one reading below zero, so the count is 1. A single reading of 0 is not below zero, so the count is 0.",
        referenceEdit: "<",
        fixtures: [
          { input: { values: [-1, 0, 2, 3] }, expected: 1 },
          { input: { values: [0] }, expected: 0 },
        ],
      },
    ],
  },
  // i visits each vector position; count increases when the comparison is true.
  {
    conceptId: "P10",
    title: "Zero detector",
    difficulty: "easy",
    template:
      "int solve(const std::vector<int>& values) {\n    int n = static_cast<int>(values.size());\n    int count = 0;\n    for (int i = 0; i < n; i++) {\n        if (values[i] [[edit]] 0) count++;\n    }\n    return count;\n}",
    inputConstraints: "An array of readings. It can be empty, and readings can be negative.",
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
        examples: "Examples: Readings 0, -1, 0, 2 contain two zeros, so the count is 2. An empty array contains no zeros, so the count is 0.",
        referenceEdit: "==",
        fixtures: [
          { input: { values: [0, -1, 0, 2] }, expected: 2 },
          { input: { values: [] }, expected: 0 },
          { input: { values: [-1, -3, 0, -2, 1, 0] }, expected: 2 },
        ],
      },
      {
        brief: "Count readings different from zero.",
        examples: "Examples: Readings 0, -1, 0, 2 contain two values different from zero, so the count is 2. An empty array contains no such values, so the count is 0.",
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
    template:
      "int solve(const std::vector<int>& values) {\n    int n = static_cast<int>(values.size());\n    int best = values[0];\n    for (int i = 1; i < n; i++) {\n        if (values[i] [[edit]] best) best = values[i];\n    }\n    return best;\n}",
    inputConstraints: "An array with at least one reading. Readings can be negative.",
    slot: {
      slotId: "edit",
      grammar: "comparison",
      grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
      allowedAtoms: [],
      initialEdit: "==",
    },
    originalBugExplanation:
      "The scan only updates when a reading equals the current best.",
    variants: [
      {
        brief: "Find the highest reading.",
        examples: "Examples: Readings 4, -2, 7 have a highest reading of 7. With only the reading -5, the highest is -5.",
        referenceEdit: ">",
        fixtures: [
          { input: { values: [4, -2, 7] }, expected: 7 },
          { input: { values: [-5] }, expected: -5 },
          { input: { values: [-2, 0, 3, 1] }, expected: 3 },
        ],
      },
      {
        brief: "Find the lowest reading.",
        examples: "Examples: Readings 4, -2, 7 have a lowest reading of -2. With only the reading -5, the lowest is -5.",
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
    template:
      "bool solve(const std::vector<int>& values, int target) {\n    int n = static_cast<int>(values.size());\n    for (int i = 0; i < n; i++) {\n        if (values[i] [[edit]] target) return true;\n    }\n    return false;\n}",
    inputConstraints: "An array of readings and one target value. The array can be empty.",
    slot: {
      slotId: "edit",
      grammar: "comparison",
      grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
      allowedAtoms: [],
      initialEdit: ">",
    },
    originalBugExplanation:
      "The original test looks for a value greater than the target.",
    variants: [
      {
        brief: "Report whether at least one reading equals the target.",
        examples: "Examples: Readings 2, 5 with target 5 include the target, so the answer is true. An empty array with target 5 has no reading to match, so the answer is false.",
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
        examples: "Examples: Readings 5, 5 with target 5 all match the target, so the answer is false. Readings 5, 2 with target 5 include a different value, so the answer is true.",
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
    template:
      "bool solve(int a, int b, int c) {\n    return a [[edit]] b && b != c && a != c;\n}",
    inputConstraints: "Three readings to compare. They can be negative.",
    slot: {
      slotId: "edit",
      grammar: "comparison",
      grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
      allowedAtoms: [],
      initialEdit: ">",
    },
    originalBugExplanation:
      "The first comparison checks ordering instead of the requested relationship.",
    variants: [
      {
        brief: "Report whether all three readings are distinct.",
        examples: "Examples: Readings 1, 2, 3 are all different, so the answer is true. Readings 1, 1, 3 repeat a value, so the answer is false.",
        referenceEdit: "!=",
        fixtures: [
          { input: { a: 1, b: 2, c: 3 }, expected: true },
          { input: { a: 1, b: 1, c: 3 }, expected: false },
          { input: { a: 1, b: -1, c: -3 }, expected: true },
        ],
      },
      {
        brief:
          "Report whether the first two readings match and the third differs from both.",
        examples: "Examples: Readings 1, 1, 3 have the first two equal and the third different, so the answer is true. Readings 1, 2, 3 are all different, so the answer is false.",
        referenceEdit: "==",
        fixtures: [
          { input: { a: 1, b: 1, c: 3 }, expected: true },
          { input: { a: 1, b: 2, c: 3 }, expected: false },
          { input: { a: 3, b: -3, c: 0 }, expected: false },
        ],
      },
    ],
  },
  // n is the vector length; the edited loop limit controls how many items are added.
  {
    conceptId: "P14",
    title: "Range sweep",
    difficulty: "easy",
    template:
      "int solve(const std::vector<int>& values) {\n    int n = static_cast<int>(values.size());\n    int total = 0;\n    for (int i = 0; i < [[edit]]; i++) total += values[i];\n    return total;\n}",
    inputConstraints: "An array of readings. It can be empty.",
    slot: {
      slotId: "edit",
      grammar: "expression",
      grammarSummary:
        "Use n, non-negative decimal integers, +, -, and parentheses.",
      allowedAtoms: ["n"],
      initialEdit: "0",
    },
    originalBugExplanation: "The original loop never visits any readings.",
    variants: [
      {
        brief: "Add every reading in the vector.",
        examples: "Examples: Readings 3, 5, 7 add up to 15. An empty array adds up to 0.",
        referenceEdit: "n",
        fixtures: [
          { input: { values: [3, 5, 7] }, expected: 15 },
          { input: { values: [] }, expected: 0 },
        ],
      },
      {
        brief: "Add every reading except the last; empty vectors total zero.",
        examples: "Examples: Readings 3, 5, 7 without the last leave 3 and 5, which add up to 8. An empty array adds up to 0.",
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
    template:
      "int solve(int n) {\n    int total = 0;\n    for (int i = 0; i < n; i++) total += [[edit]];\n    return total;\n}",
    inputConstraints: "A whole number n from 0 to 100. It sets how many steps the loop takes.",
    slot: {
      slotId: "edit",
      grammar: "expression",
      grammarSummary:
        "Use i, non-negative decimal integers, +, -, and parentheses.",
      allowedAtoms: ["i"],
      initialEdit: "0",
    },
    originalBugExplanation: "The original loop repeatedly adds zero.",
    variants: [
      {
        brief: "Add the whole numbers from 0 up to but not including n.",
        examples: "Examples: For n = 4, add 0, 1, 2, and 3 to get 6. For n = 0, there is nothing to add, so the answer is 0.",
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
        examples: "Examples: For n = 4, add 1, 2, 3, and 4 to get 10. For n = 0, there is nothing to add, so the answer is 0.",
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
    template:
      "bool solve(const std::vector<int>& values) {\n    int n = static_cast<int>(values.size());\n    for (int i = 0; i < n / 2; i++) {\n        if (values[i] [[edit]] values[n - 1 - i]) return false;\n    }\n    return true;\n}",
    inputConstraints: "An array of readings. It can be empty or have just one reading.",
    slot: {
      slotId: "edit",
      grammar: "comparison",
      grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
      allowedAtoms: [],
      initialEdit: ">",
    },
    originalBugExplanation:
      "The original condition rejects only one ordering of unequal pairs.",
    variants: [
      {
        brief: "Report whether the sequence reads the same from either end.",
        examples: "Examples: Readings 1, 2, 1 read the same from both ends, so the answer is true. Readings 1, 2 do not read the same, so the answer is false.",
        referenceEdit: "!=",
        fixtures: [
          { input: { values: [1, 2, 1] }, expected: true },
          { input: { values: [1, 2] }, expected: false },
          { input: { values: [3, 1, -1] }, expected: false },
        ],
      },
      {
        brief:
          "Report whether every mirrored pair is different. A sequence of length zero or one counts as true.",
        examples: "Examples: Readings 1, 2 have a mirrored pair that differs, so the answer is true. Readings 1, 2, 1 have an outer pair that matches, so the answer is false.",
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
    template:
      "bool solve(const std::vector<int>& values) {\n    int n = static_cast<int>(values.size());\n    for (int i = 1; i < n; i++) {\n        if (values[i] [[edit]] values[i - 1]) return true;\n    }\n    return false;\n}",
    inputConstraints: "An array of readings. It can be empty.",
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
        examples: "Examples: Readings 2, 2, 4 have matching neighbors, so the answer is true. Readings 2, 4 have no matching neighbors, so the answer is false.",
        referenceEdit: "==",
        fixtures: [
          { input: { values: [2, 2, 4] }, expected: true },
          { input: { values: [2, 4] }, expected: false },
          { input: { values: [-1, -3] }, expected: false },
        ],
      },
      {
        brief: "Report whether any neighboring readings differ.",
        examples: "Examples: Readings 2, 4 have neighbors that differ, so the answer is true. Readings 2, 2 have no differing neighbors, so the answer is false.",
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
    template:
      "bool solve(const std::vector<int>& values) {\n    int n = static_cast<int>(values.size());\n    for (int i = 1; i < n; i++) {\n        if (values[i] [[edit]] values[i - 1]) return false;\n    }\n    return true;\n}",
    inputConstraints: "An array of readings. It can be empty.",
    slot: {
      slotId: "edit",
      grammar: "comparison",
      grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
      allowedAtoms: [],
      initialEdit: "==",
    },
    originalBugExplanation:
      "The original check rejects equal neighbors but misses decreases.",
    variants: [
      {
        brief:
          "Check that readings never decrease. Equal neighbors are allowed.",
        examples: "Examples: Readings 1, 1, 3 never decrease, so the answer is true. Readings 2, 1 decrease, so the answer is false.",
        referenceEdit: "<",
        fixtures: [
          { input: { values: [1, 1, 3] }, expected: true },
          { input: { values: [2, 1] }, expected: false },
        ],
      },
      {
        brief: "Check that readings strictly increase. Equal neighbors fail.",
        examples: "Examples: Readings 1, 2 strictly increase, so the answer is true. Readings 1, 1, 3 do not strictly increase because a neighboring pair is equal, so the answer is false.",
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
    template:
      "int solve(const std::vector<int>& values) {\n    int n = static_cast<int>(values.size());\n    int run = 0;\n    int best = 0;\n    for (int i = 0; i < n; i++) {\n        if (values[i] [[edit]] 0) {\n            run++;\n            if (run > best) best = run;\n        } else {\n            run = 0;\n        }\n    }\n    return best;\n}",
    inputConstraints: "An array of readings. It can be empty.",
    slot: {
      slotId: "edit",
      grammar: "comparison",
      grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
      allowedAtoms: [],
      initialEdit: "<",
    },
    originalBugExplanation:
      "The original loop measures negative readings instead.",
    variants: [
      {
        brief: "Find the longest consecutive run of positive readings.",
        examples: "Examples: Readings 1, 2, 0, 3 have a longest positive run of 2, so the answer is 2. A single reading of -1 has no positive run, so the answer is 0.",
        referenceEdit: ">",
        fixtures: [
          { input: { values: [1, 2, 0, 3] }, expected: 2 },
          { input: { values: [-1] }, expected: 0 },
        ],
      },
      {
        brief: "Find the longest consecutive run of non-negative readings.",
        examples: "Examples: Readings 1, 0, -1, 2 have a longest non-negative run of 2, so the answer is 2. A single reading of -1 has no non-negative run, so the answer is 0.",
        referenceEdit: ">=",
        fixtures: [
          { input: { values: [1, 0, -1, 2] }, expected: 2 },
          { input: { values: [-1] }, expected: 0 },
        ],
      },
    ],
  },
  // i and j are indexes into the vector; j starts after i so positions are distinct.
  {
    conceptId: "P20",
    title: "Paired contacts",
    difficulty: "moderate",
    template:
      "bool solve(const std::vector<int>& values, int target) {\n    int n = static_cast<int>(values.size());\n    for (int i = 0; i < n; i++) {\n        for (int j = i + 1; j < n; j++) {\n            if (values[i] + values[j] [[edit]] target) return true;\n        }\n    }\n    return false;\n}",
    inputConstraints: "An array of readings and a target sum. The array can be empty.",
    slot: {
      slotId: "edit",
      grammar: "comparison",
      grammarSummary: "Choose ==, !=, <, <=, >, or >=.",
      allowedAtoms: [],
      initialEdit: ">",
    },
    originalBugExplanation:
      "The original comparison tests whether the pair sum exceeds the target.",
    variants: [
      {
        brief:
          "Report whether two different positions contain readings that sum to the target.",
        examples: "Examples: Readings 2, 3, 8 contain 2 and 3, which add to target 5, so the answer is true. A single reading 2 with target 4 has no second reading to pair with, so the answer is false.",
        referenceEdit: "==",
        fixtures: [
          { input: { values: [2, 3, 8], target: 5 }, expected: true },
          { input: { values: [2], target: 4 }, expected: false },
          { input: { values: [2, 3], target: 5 }, expected: true },
          { input: { values: [3, -2, 1], target: 2 }, expected: false },
        ],
      },
      {
        brief:
          "Report whether two different positions contain readings whose sum differs from the target.",
        examples: "Examples: With readings 2 and 3 and target 5, the only pair matches, so the answer is false. With readings 2 and 4 and target 5, the only pair differs, so the answer is true.",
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

// Export the same A/B variant shape as the Python and Java catalogs.
// The panel ID prefix is the only language-specific part of the identifier.
export const cppPuzzles: readonly PuzzleDefinition[] = concepts.flatMap(
  (concept) =>
    concept.variants.map((variant, index) => {
      const variantId = index === 0 ? "A" : "B";
      return {
        panelId: `cpp-${concept.conceptId.toLowerCase()}-${variantId.toLowerCase()}`,
        language: "cpp" as const,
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
        // This identifies the trusted behavior model; it does not run C++ code.
        validationKind: `cpp:${concept.conceptId}` as `cpp:P${string}`,
        // The "edit" key matches [[edit]] in the template; these fields stay private.
        referenceEdits: { edit: variant.referenceEdit },
        fixtures: variant.fixtures,
        originalBugExplanation: concept.originalBugExplanation,
      };
    }),
);
