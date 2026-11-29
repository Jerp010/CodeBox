const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
    SUBMISSION_VERDICT,
    normalizeSpacing,
    getTypingProgress,
    evaluateSubmission,
    isCorrectSubmission,
} = require("../server/input");
const { getChallenge, LANGUAGES, DIFFICULTY } = require("../server/challenges");

const SYNTAX = "x = 10";
const challenge = {
    id:         "python:EASY:1",
    language:   "python",
    difficulty: "EASY",
    syntax:     SYNTAX,
};

test("getTypingProgress with nothing typed", () => {
    assert.deepEqual(getTypingProgress(SYNTAX, ""), {
        correctLength: 0,
        hasMistake:    false,
        complete:      false,
    });
});

test("getTypingProgress counts a correct partial input", () => {
    assert.deepEqual(getTypingProgress(SYNTAX, "x ="), {
        correctLength: 3,
        hasMistake:    false,
        complete:      false,
    });
});

test("getTypingProgress stops counting at the first wrong character", () => {
    assert.deepEqual(getTypingProgress(SYNTAX, "x = 9"), {
        correctLength: 4,
        hasMistake:    true,
        complete:      false,
    });
});

test("getTypingProgress is complete only for an exact match", () => {
    assert.deepEqual(getTypingProgress(SYNTAX, SYNTAX), {
        correctLength: SYNTAX.length,
        hasMistake:    false,
        complete:      true,
    });
});

test("getTypingProgress treats extra characters as a mistake", () => {
    assert.deepEqual(getTypingProgress(SYNTAX, "x = 100"), {
        correctLength: SYNTAX.length,
        hasMistake:    true,
        complete:      false,
    });
});

test("getTypingProgress is case-sensitive", () => {
    const progress = getTypingProgress(SYNTAX, "X = 10");
    assert.equal(progress.correctLength, 0);
    assert.equal(progress.hasMistake, true);
});

test("isCorrectSubmission accepts exact syntax and spacing-only differences", () => {
    assert.equal(isCorrectSubmission(challenge, SYNTAX), true);
    assert.equal(isCorrectSubmission(challenge, "x = 10  "), true);
    assert.equal(isCorrectSubmission(challenge, " x = 10"), true);
    assert.equal(isCorrectSubmission(challenge, "x=10"), true);
    assert.equal(isCorrectSubmission(challenge, "x   =   10"), true);

    const printChallenge = {
        id: "python:EASY:0",
        language: "python",
        difficulty: "EASY",
        syntax: 'print("Hello, World!")',
    };
    assert.equal(isCorrectSubmission(printChallenge, 'print( "Hello, World!" )'), true);
    assert.equal(isCorrectSubmission(printChallenge, 'print("Hello,World!")'), true);
});

test("normalizeSpacing preserves required spaces between adjacent keywords/identifiers", () => {
    const pyLoop = {
        id: "syntax-slime:python:EASY:0",
        language: "python",
        difficulty: "EASY",
        syntax: "for i in range(5):",
    };
    assert.equal(normalizeSpacing("for i in range(5):"), "for i in range(5):");
    assert.equal(isCorrectSubmission(pyLoop, "fori in range(5):"), false);
    assert.equal(evaluateSubmission(pyLoop, "fori in range(5):").verdict, SUBMISSION_VERDICT.SYNTAX_ERROR);
});

test("evaluateSubmission classifies syntactically valid wrong content as INCORRECT_INPUT", () => {
    const printChallenge = {
        id: "runtime-reaper:python:EASY:0",
        language: "python",
        difficulty: "EASY",
        syntax: 'print("Hello, World!")',
    };

    const res1 = evaluateSubmission(printChallenge, 'print("hello, world!")');
    assert.equal(res1.verdict, SUBMISSION_VERDICT.INCORRECT_INPUT);
    assert.equal(res1.errorCode, "INCORRECT_INPUT!");

    const res2 = evaluateSubmission(challenge, "x = 99");
    assert.equal(res2.verdict, SUBMISSION_VERDICT.INCORRECT_INPUT);

    const res3 = evaluateSubmission(challenge, "y = 10");
    assert.equal(res3.verdict, SUBMISSION_VERDICT.INCORRECT_INPUT);
});

test("evaluateSubmission classifies misspelled keywords/functions and broken delimiters as SYNTAX_ERROR", () => {
    const printChallenge = {
        id: "runtime-reaper:python:EASY:0",
        language: "python",
        difficulty: "EASY",
        syntax: 'print("Hello, World!")',
    };

    const typoFn = evaluateSubmission(printChallenge, 'prnt("Hello, World!")');
    assert.equal(typoFn.verdict, SUBMISSION_VERDICT.SYNTAX_ERROR);
    assert.equal(typoFn.errorCode, "SYNTAX_ERROR!");

    const unclosedParen = evaluateSubmission(printChallenge, 'print("Hello, World!"');
    assert.equal(unclosedParen.verdict, SUBMISSION_VERDICT.SYNTAX_ERROR);

    const unclosedQuote = evaluateSubmission(printChallenge, 'print("Hello, World!)');
    assert.equal(unclosedQuote.verdict, SUBMISSION_VERDICT.SYNTAX_ERROR);

    const unfinished = evaluateSubmission(challenge, "x =");
    assert.equal(unfinished.verdict, SUBMISSION_VERDICT.SYNTAX_ERROR);
});

test("evaluateSubmission enforces trailing semicolons in Java and C++ as SYNTAX_ERROR", () => {
    const javaChallenge = {
        id: "runtime-reaper:java:EASY:0",
        language: "java",
        difficulty: "EASY",
        syntax: "int x = 10;",
    };
    const cppChallenge = {
        id: "runtime-reaper:cpp:EASY:0",
        language: "cpp",
        difficulty: "EASY",
        syntax: 'std::cout << "Hello, World!";',
    };

    const missingJavaSemi = evaluateSubmission(javaChallenge, "int x = 10");
    assert.equal(missingJavaSemi.verdict, SUBMISSION_VERDICT.SYNTAX_ERROR);
    assert.equal(missingJavaSemi.errorCode, "MISSING_SEMICOLON!");

    const missingCppSemi = evaluateSubmission(cppChallenge, 'std::cout << "Hello, World!"');
    assert.equal(missingCppSemi.verdict, SUBMISSION_VERDICT.SYNTAX_ERROR);
    assert.equal(missingCppSemi.errorCode, "MISSING_SEMICOLON!");

    // With semicolon + wrong literal value -> INCORRECT_INPUT (less damage)
    const wrongJavaValue = evaluateSubmission(javaChallenge, "int x = 20;");
    assert.equal(wrongJavaValue.verdict, SUBMISSION_VERDICT.INCORRECT_INPUT);
});

test("input that is not a string throws instead of counting as a mistake", () => {
    assert.throws(() => isCorrectSubmission(challenge, undefined), /Invalid input/);
    assert.throws(() => isCorrectSubmission(challenge, 42), /Invalid input/);
    assert.throws(() => evaluateSubmission(challenge, null), /Invalid input/);
    assert.throws(() => getTypingProgress(SYNTAX, null), /Invalid input/);
});

test("every real challenge is correct when typed exactly", () => {
    for (const language of LANGUAGES) {
        for (const difficulty of DIFFICULTY) {
            const c = getChallenge(language, difficulty);
            assert.equal(isCorrectSubmission(c, c.syntax), true, c.id);
            assert.equal(getTypingProgress(c.syntax, c.syntax).complete, true, c.id);
        }
    }
});
