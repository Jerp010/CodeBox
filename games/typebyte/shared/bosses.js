// @ts-check

/**
 * Browser-safe ESM map of TypeByte boss sprites, damaged hit-flash sprites,
 * full-bleed arena backgrounds, and Figma theme colors/opacities.
 *
 * @type {Record<string, {
 *   spriteUrl: string,
 *   damagedUrl: string,
 *   bgUrl: string,
 *   spriteScale: number,
 *   theme: {
 *     color: string,
 *     bgBaseColor: string,
 *     bgImageOpacity: number,
 *   },
 * }>}
 */
export const BOSS_ASSETS = {
    "syntax-slime": {
        spriteUrl:   new URL("../assets/syntax-slime.gif", import.meta.url).href,
        damagedUrl:  new URL("../assets/syntax-slime-damaged.gif", import.meta.url).href,
        bgUrl:       new URL("../assets/syntax-slime-bg.png", import.meta.url).href,
        spriteScale: 1.45,
        theme: {
            color:          "#14480D",
            bgBaseColor:    "#052C05",
            bgImageOpacity: 0.3,
        },
    },
    "bug-beast": {
        spriteUrl:   new URL("../assets/bug-beast.gif", import.meta.url).href,
        damagedUrl:  new URL("../assets/bug-beast-damaged.gif", import.meta.url).href,
        bgUrl:       new URL("../assets/bug-beast-bg.png", import.meta.url).href,
        spriteScale: 1.25,
        theme: {
            color:          "#4E1A6D",
            bgBaseColor:    "#3A2E46",
            bgImageOpacity: 0.7,
        },
    },
    "runtime-reaper": {
        spriteUrl:   new URL("../assets/runtime-reaper.gif", import.meta.url).href,
        damagedUrl:  new URL("../assets/runtime-reaper-damaged.gif", import.meta.url).href,
        bgUrl:       new URL("../assets/runtime-reaper-bg.png", import.meta.url).href,
        spriteScale: 1,
        theme: {
            color:          "#772529",
            bgBaseColor:    "#0A0101",
            bgImageOpacity: 0.3,
        },
    },
};

/**
 * Returns the asset URLs and theme metadata for a given boss id, or null if unknown.
 *
 * @param {string | null | undefined} bossId
 * @returns {{
 *   spriteUrl: string,
 *   damagedUrl: string,
 *   bgUrl: string,
 *   spriteScale: number,
 *   theme: {
 *     color: string,
 *     bgBaseColor: string,
 *     bgImageOpacity: number,
 *   },
 * } | null}
 */
export function getBossAssets(bossId) {
    if (typeof bossId !== "string") {
        return null;
    }
    const key = bossId.trim().toLowerCase();
    return BOSS_ASSETS[key] || null;
}
