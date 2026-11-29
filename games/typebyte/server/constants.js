// @ts-check
const BOSSES = [
    { id: "syntax-slime",   name: "Syntax Slime",   specialty: "Loops & Iteration"   },
    { id: "bug-beast",      name: "Bug Beast",      specialty: "Functions & Lambdas" },
    { id: "runtime-reaper", name: "Runtime Reaper", specialty: "Data & Runtime Ops"  },
];

const SUPPORTED_LANGUAGES = ["python", "javascript", "java", "cpp"];

// Boss health scales with team size (divisible by 4 for exact 75% / 50% / 25% phase thresholds)
const BOSS_HEALTH_PER_PLAYER = 12;

const MIN_PLAYER_COUNT = 1;
const MAX_PLAYER_COUNT = 8;
const PLAYER_MAX_HEALTH = 20;

// Boss damage starts at BOSS_BASE_DAMAGE and increments (+1) at 75%, 50%, and 25% HP.
const BOSS_BASE_DAMAGE = 3;
const BOSS_ATTACK_DAMAGE = BOSS_BASE_DAMAGE;
const PLAYER_ATTACK_DAMAGE = 1;

// Pre-match 3-second cooldown and repeating boss turn attack intervals by difficulty.
const MATCH_COOLDOWN_SECONDS = 3;
const BOSS_ATTACK_INTERVAL_SECONDS = {
    EASY:   10,
    MEDIUM: 15,
    HARD:   20,
};
const ROUND_DURATION_SECONDS = BOSS_ATTACK_INTERVAL_SECONDS.EASY;

// Performance scoring weights (floored at 0)
const SCORE_BY_DIFFICULTY = {
    EASY:   100,
    MEDIUM: 150,
    HARD:   200,
};
const SCORE_INCORRECT_INPUT_PENALTY = 15;
const SCORE_SYNTAX_ERROR_PENALTY    = 30;
const SCORE_PER_REMAINING_HP        = 10;
const SCORE_VICTORY_BONUS           = 200;

// Visual handoff delays (ms) to synchronize animations between Phone and Host TV:
// - PLAYER_TO_HOST_HANDOFF_MS: time for player text to exit the top of the phone screen.
// - HOST_BOSS_TRAVEL_MS: time for boss text to travel down a Host lane and hit the player icon.
// - HOST_BOSS_HANDOFF_FALLBACK_MS: safety timeout if Host cannot send handoff ack.
const PLAYER_TO_HOST_HANDOFF_MS     = 1150;
const HOST_BOSS_TRAVEL_MS           = 950;
const HOST_BOSS_HANDOFF_FALLBACK_MS = HOST_BOSS_TRAVEL_MS + 800;
const INTRO_FALLBACK_TIMEOUT_MS     = 28000;

const BOSS_ATTACK_MESSAGES = [
    "SYNTAX_ERROR!",
    "RUNTIME_ERROR!",
    "SEGFAULT_0x00!",
    "NULL_POINTER!",
];

module.exports = {
    BOSSES,
    SUPPORTED_LANGUAGES,
    BOSS_HEALTH_PER_PLAYER,
    MIN_PLAYER_COUNT,
    MAX_PLAYER_COUNT,
    PLAYER_MAX_HEALTH,
    BOSS_BASE_DAMAGE,
    BOSS_ATTACK_DAMAGE,
    PLAYER_ATTACK_DAMAGE,
    MATCH_COOLDOWN_SECONDS,
    BOSS_ATTACK_INTERVAL_SECONDS,
    ROUND_DURATION_SECONDS,
    SCORE_BY_DIFFICULTY,
    SCORE_INCORRECT_INPUT_PENALTY,
    SCORE_SYNTAX_ERROR_PENALTY,
    SCORE_PER_REMAINING_HP,
    SCORE_VICTORY_BONUS,
    PLAYER_TO_HOST_HANDOFF_MS,
    HOST_BOSS_TRAVEL_MS,
    HOST_BOSS_HANDOFF_FALLBACK_MS,
    INTRO_FALLBACK_TIMEOUT_MS,
    BOSS_ATTACK_MESSAGES,
};
