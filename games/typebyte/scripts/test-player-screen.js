const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const playerScreenUrl = pathToFileURL(
    path.join(__dirname, "../player/player-screen.js")
).href;

function createMockClassList() {
    const classes = new Set();
    return {
        add(name) {
            classes.add(name);
        },
        remove(name) {
            classes.delete(name);
        },
        toggle(name, force) {
            if (typeof force === "boolean") {
                if (force) {
                    classes.add(name);
                } else {
                    classes.delete(name);
                }
                return force;
            }
            if (classes.has(name)) {
                classes.delete(name);
                return false;
            }
            classes.add(name);
            return true;
        },
        contains(name) {
            return classes.has(name);
        },
    };
}

function createMockElement(tagName) {
    const attributes = {};
    const listeners = {};
    const el = {
        tagName: tagName.toUpperCase(),
        id: "",
        className: "",
        textContent: "",
        value: "",
        placeholder: "",
        disabled: false,
        hidden: false,
        scrollTop: 0,
        scrollHeight: 0,
        offsetWidth: 0,
        style: {},
        dataset: {},
        children: [],
        parentNode: null,
        classList: createMockClassList(),
        setAttribute(name, value) {
            attributes[name] = String(value);
        },
        getAttribute(name) {
            return Object.prototype.hasOwnProperty.call(attributes, name)
                ? attributes[name]
                : null;
        },
        removeAttribute(name) {
            delete attributes[name];
        },
        appendChild(child) {
            child.parentNode = el;
            el.children.push(child);
            return child;
        },
        remove() {
            if (!el.parentNode) {
                return;
            }
            const siblings = el.parentNode.children;
            const index = siblings.indexOf(el);
            if (index >= 0) {
                siblings.splice(index, 1);
            }
            el.parentNode = null;
        },
        addEventListener(type, fn) {
            if (!listeners[type]) {
                listeners[type] = [];
            }
            listeners[type].push(fn);
        },
        focus() {},
        getTotalLength() {
            return 100;
        },
        getPointAtLength(d) {
            return { x: d, y: 0 };
        },
        querySelectorById(targetId) {
            if (el.id === targetId) {
                return el;
            }
            for (let i = 0; i < el.children.length; i++) {
                const child = el.children[i];
                if (child && typeof child.querySelectorById === "function") {
                    const found = child.querySelectorById(targetId);
                    if (found) {
                        return found;
                    }
                }
            }
            return null;
        },
    };

    Object.defineProperty(el, "innerHTML", {
        get() {
            return "";
        },
        set(val) {
            if (val === "") {
                el.children = [];
            }
        },
    });

    return el;
}

function collectText(node) {
    if (!node) {
        return "";
    }
    if (typeof node.nodeValue === "string") {
        return node.nodeValue;
    }
    let out = node.textContent || "";
    if (Array.isArray(node.children)) {
        for (let i = 0; i < node.children.length; i++) {
            out += collectText(node.children[i]);
        }
    }
    return out;
}

function installMockDom() {
    const prevDocument = global.document;
    const prevWindow = global.window;
    const prevPerformance = global.performance;

    let nowMs = 0;
    let nextRafId = 1;
    let nextTimerId = 1;
    const rafQueue = new Map();
    const timers = new Map();

    global.document = {
        createElement(tag) {
            return createMockElement(tag);
        },
        createElementNS(_ns, tag) {
            return createMockElement(tag);
        },
        createTextNode(text) {
            return { nodeValue: String(text), parentNode: null };
        },
    };

    global.window = {
        requestAnimationFrame(cb) {
            const id = nextRafId++;
            rafQueue.set(id, cb);
            return id;
        },
        cancelAnimationFrame(id) {
            rafQueue.delete(id);
        },
        setTimeout(cb, _ms) {
            const id = nextTimerId++;
            timers.set(id, cb);
            return id;
        },
        clearTimeout(id) {
            timers.delete(id);
        },
    };

    global.performance = {
        now() {
            return nowMs;
        },
    };

    return {
        advanceRaf(deltaMs) {
            nowMs += deltaMs;
            const pending = Array.from(rafQueue.entries());
            rafQueue.clear();
            for (let i = 0; i < pending.length; i++) {
                pending[i][1](nowMs);
            }
        },
        restore() {
            global.document = prevDocument;
            global.window = prevWindow;
            global.performance = prevPerformance;
        },
    };
}

test("initializing mountPlayerScreen with zero health applies defeated UI and disables input", async () => {
    const env = installMockDom();
    try {
        const { mountPlayerScreen } = await import(playerScreenUrl);
        const container = createMockElement("section");

        const controller = mountPlayerScreen(container, {
            playerName: "Lars",
            language: "python",
            health: 0,
            maxHealth: 3,
            hints: ["x = 1", "print(x)"],
        });

        const inputEl = container.querySelectorById("tb-play-input");
        const inputForm = container.querySelectorById("tb-play-input-form");
        const hpSection = container.querySelectorById("tb-play-hp");
        const hpShell = container.querySelectorById("tb-play-hp-shell");
        const terminal = container.querySelectorById("tb-play-terminal");

        assert.equal(inputEl.disabled, true);
        assert.equal(inputEl.placeholder, "DEFEATED");
        assert.equal(inputForm.classList.contains("is-defeated"), true);
        assert.equal(hpSection.classList.contains("is-defeated"), true);
        assert.equal(hpShell.getAttribute("aria-valuenow"), "0");
        assert.ok(collectText(terminal).includes("[DEFEATED] waiting for team..."));

        controller.destroy();
    } finally {
        env.restore();
    }
});

test("delayed boss attack impact does not overwrite newer explicit health while preserving hit animation", async () => {
    const env = installMockDom();
    try {
        const { mountPlayerScreen } = await import(playerScreenUrl);
        const container = createMockElement("section");

        const controller = mountPlayerScreen(container, {
            playerName: "Lars",
            language: "python",
            health: 3,
            maxHealth: 3,
            challenge: "x = 1",
        });

        const hpSection = container.querySelectorById("tb-play-hp");
        const hpShell = container.querySelectorById("tb-play-hp-shell");

        let arrived = false;
        controller.triggerBossAttack("SYNTAX_ERROR!", {
            health: 2,
            maxHealth: 3,
            onArrive() {
                arrived = true;
            },
        });

        // A newer explicit health update arrives before the boss attack animation completes
        controller.setHealth(1, 3);
        assert.equal(hpShell.getAttribute("aria-valuenow"), "33");

        // Complete the delayed boss attack animation
        env.advanceRaf(5000);

        assert.equal(arrived, true);
        assert.equal(hpSection.classList.contains("is-hit"), true);
        // Newer health (1/3 -> 33%) is preserved instead of reverting to stale 2/3 (67%)
        assert.equal(hpShell.getAttribute("aria-valuenow"), "33");

        controller.destroy();
    } finally {
        env.restore();
    }
});

test("consecutive boss attack impacts apply in order and ignore out-of-order stale impacts", async () => {
    const env = installMockDom();
    try {
        const { mountPlayerScreen } = await import(playerScreenUrl);
        const container = createMockElement("section");

        const controller = mountPlayerScreen(container, {
            playerName: "Lars",
            language: "python",
            health: 3,
            maxHealth: 3,
            challenge: "x = 1",
        });

        const hpShell = container.querySelectorById("tb-play-hp-shell");

        // Longer text finishes later than shorter text -> Attack 2 finishes before Attack 1
        controller.triggerBossAttack("VERY_LONG_BOSS_COUNTERATTACK_MESSAGE!", {
            health: 2,
            maxHealth: 3,
        });
        controller.triggerBossAttack("HIT!", {
            health: 1,
            maxHealth: 3,
        });

        // Step enough for short attack to arrive first, then long attack
        env.advanceRaf(1200);
        assert.equal(hpShell.getAttribute("aria-valuenow"), "33");

        env.advanceRaf(5000);
        // Stale older attack must not restore health from 1/3 back to 2/3
        assert.equal(hpShell.getAttribute("aria-valuenow"), "33");

        controller.destroy();
    } finally {
        env.restore();
    }
});

test("player terminal shows a dimmed startup instruction above the first challenge", async () => {
    const env = installMockDom();
    try {
        const { mountPlayerScreen } = await import(playerScreenUrl);
        const container = createMockElement("section");

        const controller = mountPlayerScreen(container, {
            playerName: "Lars",
            language: "python",
            health: 20,
            maxHealth: 20,
            challenge: "for i in range(5):",
        });

        const terminal = container.querySelectorById("tb-play-terminal");
        const linesContainer = terminal.children[0];
        assert.equal(linesContainer.children.length, 2);

        const instructionLine = linesContainer.children[0];
        const challengeLine = linesContainer.children[1];

        assert.equal(instructionLine.className, "tb-term-line tb-term-line--history");
        assert.equal(collectText(instructionLine), "> Type the code below and press Enter");
        assert.equal(challengeLine.className, "tb-term-line tb-term-line--active");
        assert.equal(collectText(challengeLine), "> for i in range(5):");

        controller.destroy();
    } finally {
        env.restore();
    }
});
