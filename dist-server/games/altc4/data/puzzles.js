"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.puzzles = exports.cppPuzzles = exports.javaPuzzles = exports.pythonPuzzles = void 0;
const python_catalog_1 = require("./python-catalog");
const java_catalog_1 = require("./java-catalog");
const cpp_catalog_1 = require("./cpp-catalog");
var python_catalog_2 = require("./python-catalog");
Object.defineProperty(exports, "pythonPuzzles", { enumerable: true, get: function () { return python_catalog_2.pythonPuzzles; } });
var java_catalog_2 = require("./java-catalog");
Object.defineProperty(exports, "javaPuzzles", { enumerable: true, get: function () { return java_catalog_2.javaPuzzles; } });
var cpp_catalog_2 = require("./cpp-catalog");
Object.defineProperty(exports, "cppPuzzles", { enumerable: true, get: function () { return cpp_catalog_2.cppPuzzles; } });
// Server-only catalog: one collection for selection and validation.
// Each language contributes 20 concepts with their A and B variants.
// Never import this module from the frontend; it contains private answers.
exports.puzzles = [
    ...python_catalog_1.pythonPuzzles,
    ...java_catalog_1.javaPuzzles,
    ...cpp_catalog_1.cppPuzzles,
];
