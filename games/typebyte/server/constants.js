// @ts-check
const BOSSES = [
    { id: "syntax-slime",   name: "Syntax Slime"   },
    { id: "bug-beast",      name: "Bug Beast"      },
    { id: "runtime-reaper", name: "Runtime Reaper" },
];

const SUPPORTED_LANGUAGES = ["python", "javascript", "java", "cpp"];

// boss health grows with team size
const BOSS_HEALTH_PER_PLAYER = 10;

// TODO: tune once playable
const MIN_PLAYER_COUNT = 1;
const MAX_PLAYER_COUNT = 8;
const PLAYER_MAX_HEALTH = 3; // each player's starting health

const BOSS_ATTACK_DAMAGE = 1;
const PLAYER_ATTACK_DAMAGE = 1;
const ROUND_DURATION_SECONDS = 60;

// Visual handoff delays (ms) to synchronize animations between Phone and Host TV:
// - PLAYER_TO_HOST_HANDOFF_MS: time for player text to exit the top of the phone screen.
// - HOST_BOSS_TRAVEL_MS: time for boss text to travel down a Host lane and hit the player icon.
const PLAYER_TO_HOST_HANDOFF_MS = 1150;
const HOST_BOSS_TRAVEL_MS = 950;

const BOSS_ATTACK_MESSAGES = [
    "SYNTAX_ERROR!",
    'print("aray mo")',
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
    BOSS_ATTACK_DAMAGE,
    PLAYER_ATTACK_DAMAGE,
    ROUND_DURATION_SECONDS,
    PLAYER_TO_HOST_HANDOFF_MS,
    HOST_BOSS_TRAVEL_MS,
    BOSS_ATTACK_MESSAGES,
};
