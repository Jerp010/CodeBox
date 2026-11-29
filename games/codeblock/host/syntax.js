// Zero-dependency XSS-safe multi-language syntax highlighter matching Figma 25:2 colors
// Supports Python, JavaScript, and Java.

const LANG_RULES = {
    python: {
        keywords: new Set([
            "def", "return", "if", "elif", "else", "for", "in", "while",
            "and", "or", "not", "True", "False", "None", "try", "except",
            "finally", "lambda", "with", "as", "import", "from", "pass",
            "break", "continue", "class", "is",
        ]),
        builtins: new Set([
            "print", "len", "range", "set", "list", "dict", "tuple",
            "max", "min", "sum", "sorted", "zip", "all", "any",
            "enumerate", "next", "int", "str", "float", "bool",
        ]),
        funcDeclKeywords: new Set(["def"]),
    },
    javascript: {
        keywords: new Set([
            "function", "const", "let", "var", "return", "if", "else",
            "for", "of", "in", "while", "do", "switch", "case", "break",
            "continue", "true", "false", "null", "undefined", "new",
            "class", "async", "await", "try", "catch", "finally", "throw",
            "typeof", "instanceof", "this",
        ]),
        builtins: new Set([
            "console", "Math", "Array", "Object", "Map", "Set", "JSON",
            "Promise", "Number", "String", "Boolean", "parseInt", "parseFloat",
            "log", "map", "filter", "reduce", "push", "pop", "includes",
            "slice", "splice", "sort", "reverse", "find", "every", "some",
            "keys", "values", "split", "join", "trim", "toUpperCase", "toLowerCase",
        ]),
        funcDeclKeywords: new Set(["function"]),
    },
    java: {
        keywords: new Set([
            "public", "private", "protected", "static", "final", "void",
            "class", "new", "return", "if", "else", "for", "while", "do",
            "switch", "case", "break", "continue", "true", "false", "null",
            "try", "catch", "finally", "throw", "this", "super", "extends",
            "implements", "import", "int", "double", "boolean", "char",
            "long", "float", "var",
        ]),
        builtins: new Set([
            "String", "System", "Math", "Arrays", "List", "ArrayList",
            "Map", "HashMap", "Set", "HashSet", "Integer", "Character",
            "StringBuilder", "Collections", "NumberFormatException",
            "println", "out", "length", "size", "add", "get", "put",
            "getOrDefault", "equals", "substring", "charAt", "isEmpty",
            "toCharArray", "toUpperCase", "toLowerCase", "toString",
            "parseInt", "isDigit", "copyOf", "sort", "reverse", "max", "min", "abs",
        ]),
        funcDeclKeywords: new Set([]),
    },
};

function escapeHtml(text) {
    return String(text ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

const TOKEN_RE =
    /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

/**
 * Highlights a single line of code using Figma 25:2's exact palette:
 * - Keywords: #fd3fab
 * - Functions, types & builtins: #96e890
 * - Numbers: #f8923f
 * - Strings & template/char literals: #ffde20
 */
export function highlightCodeLine(line, language = "python") {
    const source = String(line ?? "");
    const rules = LANG_RULES[language] || LANG_RULES.python;
    let html = "";
    let lastIndex = 0;
    let expectFuncName = false;

    for (const match of source.matchAll(TOKEN_RE)) {
        const token = match[0];
        const index = match.index ?? 0;

        if (index > lastIndex) {
            html += escapeHtml(source.slice(lastIndex, index));
        }

        const afterChar = source[index + token.length];

        if (
            token.startsWith('"') ||
            token.startsWith("'") ||
            token.startsWith("`")
        ) {
            html += `<span class="cb-tok-str">${escapeHtml(token)}</span>`;
            expectFuncName = false;
        } else if (/^\d/.test(token)) {
            html += `<span class="cb-tok-num">${escapeHtml(token)}</span>`;
            expectFuncName = false;
        } else if (expectFuncName) {
            html += `<span class="cb-tok-fn">${escapeHtml(token)}</span>`;
            expectFuncName = false;
        } else if (rules.keywords.has(token)) {
            html += `<span class="cb-tok-kw">${escapeHtml(token)}</span>`;
            expectFuncName = rules.funcDeclKeywords.has(token);
        } else if (rules.builtins.has(token) || afterChar === "(") {
            html += `<span class="cb-tok-fn">${escapeHtml(token)}</span>`;
            expectFuncName = false;
        } else {
            html += escapeHtml(token);
            expectFuncName = false;
        }

        lastIndex = index + token.length;
    }

    if (lastIndex < source.length) {
        html += escapeHtml(source.slice(lastIndex));
    }

    return html;
}

export function highlightPythonLine(line) {
    return highlightCodeLine(line, "python");
}
