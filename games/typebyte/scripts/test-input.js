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
    assert.equal(isCorrectSubmission(printChallenge, '  print("Hello, World!")  '), true);
});

test("preserves whitespace and escaped quotes inside string literals", () => {
    const cppPrint = {
        id: "runtime-reaper:cpp:EASY:0",
        language: "cpp",
        difficulty: "EASY",
        syntax: 'std::cout << "Hello, World!";',
    };
    // Harmless spacing outside the literal is accepted
    assert.equal(evaluateSubmission(cppPrint, 'std::cout<<"Hello, World!";').verdict, SUBMISSION_VERDICT.MATCH);
    assert.equal(evaluateSubmission(cppPrint, 'std::cout << "Hello, World!" ;').verdict, SUBMISSION_VERDICT.MATCH);

    // Missing or extra space inside the literal changes its value -> rejected (INCORRECT_INPUT)
    assert.equal(isCorrectSubmission(cppPrint, 'std::cout << "Hello,World!";'), false);
    assert.equal(evaluateSubmission(cppPrint, 'std::cout << "Hello,World!";').verdict, SUBMISSION_VERDICT.INCORRECT_INPUT);
    assert.equal(evaluateSubmission(cppPrint, 'std::cout << "Hello,  World!";').verdict, SUBMISSION_VERDICT.INCORRECT_INPUT);

    // Space-only string literal must not collapse to empty string
    const jsSplit = {
        id: "runtime-reaper:javascript:MEDIUM:2",
        language: "javascript",
        difficulty: "MEDIUM",
        syntax: 'const words = text.trim().split(" ");',
    };
    assert.equal(evaluateSubmission(jsSplit, 'const words=text.trim().split(" ");').verdict, SUBMISSION_VERDICT.MATCH);
    assert.equal(evaluateSubmission(jsSplit, 'const words = text.trim().split("");').verdict, SUBMISSION_VERDICT.INCORRECT_INPUT);

    // Escaped quotes inside string literals preserve internal whitespace
    const escapedQuoteChallenge = {
        id: "python:EASY:escaped",
        language: "python",
        difficulty: "EASY",
        syntax: 'print("Say \\"Hi there\\"")',
    };
    assert.equal(
        evaluateSubmission(escapedQuoteChallenge, 'print( "Say \\"Hi there\\"" )').verdict,
        SUBMISSION_VERDICT.MATCH
    );
    assert.equal(
        evaluateSubmission(escapedQuoteChallenge, 'print("Say \\"Hithere\\"")').verdict,
        SUBMISSION_VERDICT.INCORRECT_INPUT
    );

    // normalizeSpacing itself preserves literal whitespace and escaped quotes
    assert.equal(normalizeSpacing('std::cout << "Hello, World!";'), 'std::cout<<"Hello, World!";');
    assert.notEqual(
        normalizeSpacing('std::cout << "Hello, World!";'),
        normalizeSpacing('std::cout << "Hello,World!";')
    );
    assert.equal(normalizeSpacing('print( "Say \\"Hi there\\"" )'), 'print("Say \\"Hi there\\"")');
});

test("rejects split multi-character operators while accepting valid operator spacing", () => {
    const cppLoop = {
        id: "syntax-slime:cpp:MEDIUM:0",
        language: "cpp",
        difficulty: "MEDIUM",
        syntax: "for (int i = 0; i < 5; i++) std::cout << i;",
    };

    // Valid spacing variations around intact operators -> MATCH
    assert.equal(
        evaluateSubmission(cppLoop, "for (int i = 0; i < 5; i ++) std::cout << i;").verdict,
        SUBMISSION_VERDICT.MATCH
    );
    assert.equal(
        evaluateSubmission(cppLoop, "for(int i=0;i<5;i++)std::cout<<i;").verdict,
        SUBMISSION_VERDICT.MATCH
    );

    // Split operators must fail as SYNTAX_ERROR (never merged into ++, <<, or ::)
    assert.equal(isCorrectSubmission(cppLoop, "for (int i = 0; i < 5; i+ +) std::cout << i;"), false);
    assert.equal(
        evaluateSubmission(cppLoop, "for (int i = 0; i < 5; i+ +) std::cout << i;").verdict,
        SUBMISSION_VERDICT.SYNTAX_ERROR
    );
    assert.equal(
        evaluateSubmission(cppLoop, "for (int i = 0; i < 5; i++) std::cout < < i;").verdict,
        SUBMISSION_VERDICT.SYNTAX_ERROR
    );
    assert.equal(
        evaluateSubmission(cppLoop, "for (int i = 0; i < 5; i++) std: :cout << i;").verdict,
        SUBMISSION_VERDICT.SYNTAX_ERROR
    );

    // Additional split multi-char operators across languages
    const jsFilter = {
        id: "bug-beast:javascript:HARD:0",
        language: "javascript",
        difficulty: "HARD",
        syntax: "const evens = nums.filter((n) => n % 2 === 0);",
    };
    assert.equal(
        evaluateSubmission(jsFilter, "const evens=nums.filter((n)=>n%2===0);").verdict,
        SUBMISSION_VERDICT.MATCH
    );
    assert.equal(
        evaluateSubmission(jsFilter, "const evens = nums.filter((n) = > n % 2 === 0);").verdict,
        SUBMISSION_VERDICT.SYNTAX_ERROR
    );
    assert.equal(
        evaluateSubmission(jsFilter, "const evens = nums.filter((n) => n % 2 == = 0);").verdict,
        SUBMISSION_VERDICT.SYNTAX_ERROR
    );

    const pyWhile = {
        id: "syntax-slime:python:EASY:1",
        language: "python",
        difficulty: "EASY",
        syntax: "while x < 5: x += 1",
    };
    assert.equal(
        evaluateSubmission(pyWhile, "while x < 5: x + = 1").verdict,
        SUBMISSION_VERDICT.SYNTAX_ERROR
    );

    // normalizeSpacing also does not fuse split operators
    assert.notEqual(
        normalizeSpacing("for (int i = 0; i < 5; i++) std::cout << i;"),
        normalizeSpacing("for (int i = 0; i < 5; i+ +) std::cout << i;")
    );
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
