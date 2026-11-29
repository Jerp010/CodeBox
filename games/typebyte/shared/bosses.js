// @ts-check

/**
 * Browser-safe ESM map of TypeByte boss sprites, damaged hit-flash sprites,
 * and full-bleed arena backgrounds 
 *
 * @type {Record<string, { spriteUrl: string, damagedUrl: string, bgUrl: string }>}
 */
export const BOSS_ASSETS = {
    "syntax-slime": {
        spriteUrl:  new URL("../assets/syntax-slime.gif", import.meta.url).href,
        damagedUrl: new URL("../assets/syntax-slime-damaged.gif", import.meta.url).href,
        bgUrl:      new URL("../assets/syntax-slime-bg.png", import.meta.url).href,
    },
    "bug-beast": {
        spriteUrl:  new URL("../assets/bug-beast.gif", import.meta.url).href,
        damagedUrl: new URL("../assets/bug-beast-damaged.gif", import.meta.url).href,
        bgUrl:      new URL("../assets/bug-beast-bg.png", import.meta.url).href,
    },
    "runtime-reaper": {
        spriteUrl:  new URL("../assets/runtime-reaper.gif", import.meta.url).href,
        damagedUrl: new URL("../assets/runtime-reaper-damaged.gif", import.meta.url).href,
        bgUrl:      new URL("../assets/runtime-reaper-bg.png", import.meta.url).href,
    },
};

/**
 * Returns the asset URLs for a given boss id, or null if unknown.
 *
 * @param {string | null | undefined} bossId
 * @returns {{ spriteUrl: string, damagedUrl: string, bgUrl: string } | null}
 */
export function getBossAssets(bossId) {
    if (typeof bossId !== "string") {
        return null;
    }
    const key = bossId.trim().toLowerCase();
    return BOSS_ASSETS[key] || null;
}
