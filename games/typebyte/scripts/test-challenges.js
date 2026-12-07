const { test } = require("node:test");
const assert = require("node:assert/strict");
const { getChallenge, difficultyForBoss, LANGUAGES, DIFFICULTY } = require("../server/challenges");
const { SUBMISSION_VERDICT, evaluateSubmission } = require("../server/input");
const { BOSSES } = require("../server/constants");
const { BOSS_CHALLENGES, CHALLENGES } = require("../data/challenges");

test("returns a valid challenge for every supported language and difficulty", () => {
    for (const language of LANGUAGES) {
        for (const difficulty of DIFFICULTY) {
            const c = getChallenge(language, difficulty);
            assert.ok(c, `${language}/${difficulty} returned nothing.`);
            assert.strictEqual(c.language, language);
            assert.strictEqual(c.difficulty, difficulty);
            assert.strictEqual(typeof c.syntax, "string");
            assert.ok(c.syntax.length > 0);
        }
    }
});

test("returns specialty challenges for every boss, language, and difficulty", () => {
    for (let b = 0; b < BOSSES.length; b++) {
        const bossId = BOSSES[b].id;
        for (let l = 0; l < LANGUAGES.length; l++) {
            const language = LANGUAGES[l];
            for (let d = 0; d < DIFFICULTY.length; d++) {
                const difficulty = DIFFICULTY[d];
                const c = getChallenge(language, difficulty, [], bossId);
                assert.strictEqual(c.bossId, bossId);
                assert.strictEqual(c.language, language);
                assert.strictEqual(c.difficulty, difficulty);
                assert.ok(
                    BOSS_CHALLENGES[bossId][language][difficulty].includes(c.syntax),
                    `challenge not from ${bossId} pool`
                );
            }
        }
    }
});

test("language and difficulty are case-insensitive", () => {
    const c = getChallenge("pYtHoN", "EaSy");
    assert.strictEqual(c.language,   "python");
    assert.strictEqual(c.difficulty, "EASY");
});

test("does not repeat a boss specialty challenge until pool is empty", () => {
    const used = [];
    const poolSize = BOSS_CHALLENGES["syntax-slime"].java.MEDIUM.length;
    for (let i = 0; i < poolSize; i++) {
        const c = getChallenge("java", "MEDIUM", used, "syntax-slime");
        assert.ok(!used.includes(c.id), `repeated ${c.id} too early`);
        used.push(c.id);
    }
    assert.ok(getChallenge("java", "MEDIUM", used, "syntax-slime").id);
});

test("throw on unsupported language", () => {
    for (const language of ["cobol", "lua", "ruby"]) {
        assert.throws(
            () => getChallenge(language, "HARD"),
            new RegExp(`Unsupported language: "${language}"`)
        );
    }
});

test("throw on unsupported difficulty", () => {
    for (const difficulty of ["extreme", "hell", "SIMPLE"]) {
        assert.throws(
            () => getChallenge("javascript", difficulty),
            new RegExp(`Unsupported difficulty: "${difficulty}"`)
        );
    }
});

test("throw on unsupported boss id", () => {
    assert.throws(
        () => getChallenge("python", "EASY", [], "unknown-boss"),
        /Unsupported boss: "unknown-boss"/
    );
});

test("difficultyForBoss maps and clamps boss order", () => {
    assert.equal(difficultyForBoss(0), "EASY");
    assert.equal(difficultyForBoss(1), "MEDIUM");
    assert.equal(difficultyForBoss(2), "HARD");
    assert.equal(difficultyForBoss(-1), "EASY");
    assert.equal(difficultyForBoss(99), "HARD");
});

test("all boss challenges are unique, single-line ASCII, and pass input evaluation", () => {
    for (let l = 0; l < LANGUAGES.length; l++) {
        const language = LANGUAGES[l];
        const seenForLanguage = new Set();

        for (let b = 0; b < BOSSES.length; b++) {
            const bossId = BOSSES[b].id;
            for (let d = 0; d < DIFFICULTY.length; d++) {
                const difficulty = DIFFICULTY[d];
                const list = BOSS_CHALLENGES[bossId][language][difficulty];
                assert.ok(list.length >= 12, `${bossId}/${language}/${difficulty} has fewer than 12 prompts`);

                for (let i = 0; i < list.length; i++) {
                    const syntax = list[i];
                    const label = `${bossId}:${language}:${difficulty}:${i}`;

                    assert.strictEqual(typeof syntax, "string", label);
                    assert.ok(syntax.length > 0, `${label} is empty`);
                    assert.strictEqual(syntax, syntax.trim(), `${label} has leading/trailing whitespace`);
                    assert.ok(!/[\r\n]/.test(syntax), `${label} is not single-line`);
                    assert.ok(/^[\x20-\x7E]+$/.test(syntax), `${label} contains non-ASCII characters`);
                    assert.ok(!seenForLanguage.has(syntax), `${label} duplicates "${syntax}" in ${language}`);
                    seenForLanguage.add(syntax);

                    const challenge = { id: label, language, difficulty, syntax, bossId };
                    assert.strictEqual(
                        evaluateSubmission(challenge, syntax).verdict,
                        SUBMISSION_VERDICT.MATCH,
                        `${label} failed exact match`
                    );
                    assert.strictEqual(
                        evaluateSubmission(challenge, ` ${syntax} `).verdict,
                        SUBMISSION_VERDICT.MATCH,
                        `${label} failed tokenizer match`
                    );
                }
            }
        }

        for (let d = 0; d < DIFFICULTY.length; d++) {
            const difficulty = DIFFICULTY[d];
            assert.strictEqual(
                CHALLENGES[language][difficulty].length,
                BOSSES.length * 12,
                `CHALLENGES[${language}][${difficulty}] size mismatch`
            );
        }
    }
});
