// @ts-check

/**
 * Curated single-line typing challenges grouped by boss specialty,
 * programming language, and difficulty (EASY / MEDIUM / HARD).
 *
 * Boss specialties:
 * - syntax-slime:   Loops & Iteration
 * - bug-beast:      Functions, Conditionals & Lambdas
 * - runtime-reaper: Data Structures, I/O & Runtime Ops
 *
 * @type {Record<string, Record<string, Record<string, string[]>>>}
 */
const BOSS_CHALLENGES = {
    "syntax-slime": {
        python: {
            EASY: [
                "for i in range(5):",
                "while x < 5: x += 1",
                "for n in nums: print(n)",
                "for c in text: print(c)",
            ],
            MEDIUM: [
                "for i in range(1, 10): print(i)",
                "for i, v in enumerate(nums): print(i, v)",
                "while count > 0: count -= 1",
                "for i in range(0, 10, 2): total += i",
            ],
            HARD: [
                "squares = [n * n for n in range(10)]",
                "evens = [n for n in nums if n % 2 == 0]",
                "pairs = [(i, j) for i in range(3) for j in range(3)]",
                "total = sum(n for n in nums if n > 0)",
            ],
        },
        javascript: {
            EASY: [
                "for (let i = 0; i < 5; i++) {}",
                "while (x < 5) x++;",
                "for (const n of nums) console.log(n);",
                "do { x++; } while (x < 5);",
            ],
            MEDIUM: [
                "for (let i = 0; i < nums.length; i++) sum += nums[i];",
                "nums.forEach((n) => console.log(n));",
                "while (items.length > 0) items.pop();",
                "for (const key in user) console.log(key);",
            ],
            HARD: [
                "for (let i = 10; i > 0; i -= 2) out.push(i);",
                "nums.forEach((n, i) => { total += n * i; });",
                "for (const [k, v] of Object.entries(obj)) log(k, v);",
                "for (let i = 0; i < n; i++) if (arr[i] > max) max = arr[i];",
            ],
        },
        java: {
            EASY: [
                "for (int i = 0; i < 5; i++) {}",
                "while (x < 5) x++;",
                "for (int n : nums) sum += n;",
                "do { x++; } while (x < 5);",
            ],
            MEDIUM: [
                "for (int i = 0; i < 5; i++) System.out.println(i);",
                "for (int i = 1; i <= 10; i++) total += i;",
                "while (count > 0) { count--; }",
                "for (String s : names) System.out.println(s);",
            ],
            HARD: [
                "for (int i = 0; i < nums.length; i++) sum += nums[i];",
                "for (int i = 10; i >= 0; i -= 2) list.add(i);",
                "for (int n : nums) if (n % 2 == 0) count++;",
                "while (it.hasNext()) System.out.println(it.next());",
            ],
        },
        cpp: {
            EASY: [
                "for (int i = 0; i < 5; i++) {}",
                "while (x < 5) x++;",
                "for (int n : nums) sum += n;",
                "do { x++; } while (x < 5);",
            ],
            MEDIUM: [
                "for (int i = 0; i < 5; i++) std::cout << i;",
                "for (size_t i = 0; i < nums.size(); i++) sum += nums[i];",
                "while (count > 0) { count--; }",
                "for (const auto& item : items) std::cout << item;",
            ],
            HARD: [
                "for (int i = 10; i >= 0; i -= 2) out.push_back(i);",
                "for (int n : nums) if (n % 2 == 0) count++;",
                "for (auto it = v.begin(); it != v.end(); ++it) sum += *it;",
                "for (const auto& [k, v] : ages) std::cout << k << v;",
            ],
        },
    },

    "bug-beast": {
        python: {
            EASY: [
                "if x > 0: print(x)",
                "def greet(): return \"hi\"",
                "sq = lambda x: x * x",
                "flag = x == 10",
            ],
            MEDIUM: [
                "def add(a, b): return a + b",
                "if x > 0 and y > 0: print(\"positive\")",
                "double = lambda n: n * 2",
                "value = x if x > 0 else 0",
            ],
            HARD: [
                "evens = list(filter(lambda n: n % 2 == 0, nums))",
                "doubled = list(map(lambda n: n * 2, nums))",
                "value = int(text) if text.isdigit() else 0",
                "def clamp(x, lo, hi): return max(lo, min(x, hi))",
            ],
        },
        javascript: {
            EASY: [
                "if (x > 0) return x;",
                "const sq = (x) => x * x;",
                "let ok = score >= 50;",
                "function ping() { return true; }",
            ],
            MEDIUM: [
                "const add = (a, b) => a + b;",
                "const doubled = nums.map((n) => n * 2);",
                "if (score >= 50) { console.log(\"Pass\"); }",
                "const label = hp > 0 ? \"alive\" : \"ko\";",
            ],
            HARD: [
                "const evens = nums.filter((n) => n % 2 === 0);",
                "const total = prices.reduce((sum, p) => sum + p, 0);",
                "const valid = users.every((u) => u.active);",
                "const first = items.find((item) => item.id === target);",
            ],
        },
        java: {
            EASY: [
                "if (x > 0) return x;",
                "boolean ok = score >= 50;",
                "int max = a > b ? a : b;",
                "void ping() { return; }",
            ],
            MEDIUM: [
                "public static int add(int a, int b) { return a + b; }",
                "if (x > 0 && y > 0) System.out.println(\"ok\");",
                "String tag = hp > 0 ? \"alive\" : \"ko\";",
                "Predicate<Integer> isPos = n -> n > 0;",
            ],
            HARD: [
                "long count = nums.stream().filter(n -> n > 0).count();",
                "int sum = nums.stream().mapToInt(n -> n * 2).sum();",
                "names.removeIf(s -> s.isEmpty());",
                "nums.sort((a, b) -> Integer.compare(a, b));",
            ],
        },
        cpp: {
            EASY: [
                "if (x > 0) return x;",
                "bool ok = score >= 50;",
                "int top = a > b ? a : b;",
                "auto id = [](int x) { return x; };",
            ],
            MEDIUM: [
                "int add(int a, int b) { return a + b; }",
                "if (x > 0 && y > 0) std::cout << \"ok\";",
                "auto sq = [](int x) { return x * x; };",
                "bool even(int n) { return n % 2 == 0; }",
            ],
            HARD: [
                "auto sum = [](int a, int b) { return a + b; };",
                "auto it = std::find_if(v.begin(), v.end(), [](int n) { return n > 0; });",
                "std::sort(v.begin(), v.end(), [](int a, int b) { return a > b; });",
                "int pos = std::count_if(v.begin(), v.end(), [](int n) { return n > 0; });",
            ],
        },
    },

    "runtime-reaper": {
        python: {
            EASY: [
                "print(\"Hello, World!\")",
                "x = 10",
                "name = input(\"Name: \")",
                "nums = [1, 2, 3]",
            ],
            MEDIUM: [
                "user = {\"name\": \"Ana\", \"hp\": 20}",
                "nums.append(4)",
                "words = text.strip().split()",
                "total = sum(nums)",
            ],
            HARD: [
                "with open(\"file.txt\") as f: lines = f.readlines()",
                "print(sum(len(w) for w in words if w.isalpha()))",
                "unique = sorted(set(nums))",
                "joined = \", \".join(names)",
            ],
        },
        javascript: {
            EASY: [
                "console.log(\"Hello, World!\");",
                "let count = 0;",
                "const items = [1, 2, 3];",
                "let name = \"Ana\";",
            ],
            MEDIUM: [
                "const user = { name: \"Ana\", hp: 20 };",
                "items.push(4);",
                "const words = text.trim().split(\" \");",
                "const text = JSON.stringify(user);",
            ],
            HARD: [
                "const unique = [...new Set(items)];",
                "fetch(url).then((res) => res.json());",
                "setTimeout(() => console.log(\"done\"), 1000);",
                "const copy = Object.assign({}, user, { hp: 20 });",
            ],
        },
        java: {
            EASY: [
                "int x = 10;",
                "String name = \"Ana\";",
                "System.out.println(\"Hello, World!\");",
                "boolean done = false;",
            ],
            MEDIUM: [
                "int[] nums = {1, 2, 3};",
                "List<String> names = new ArrayList<>();",
                "names.add(\"Ana\");",
                "int len = name.trim().length();",
            ],
            HARD: [
                "Map<String, Integer> ages = new HashMap<>();",
                "public static void main(String[] args) { System.out.println(\"Hi\"); }",
                "int total = Arrays.stream(nums).sum();",
                "String joined = String.join(\", \", names);",
            ],
        },
        cpp: {
            EASY: [
                "std::cout << \"Hello, World!\";",
                "int x = 10;",
                "bool done = false;",
                "std::string name = \"Ana\";",
            ],
            MEDIUM: [
                "std::vector<int> nums = {1, 2, 3};",
                "nums.push_back(4);",
                "std::sort(nums.begin(), nums.end());",
                "size_t len = name.size();",
            ],
            HARD: [
                "std::map<std::string, int> ages = {{\"Ana\", 20}};",
                "auto sum = std::accumulate(v.begin(), v.end(), 0);",
                "std::reverse(nums.begin(), nums.end());",
                "auto found = ages.find(\"Ana\");",
            ],
        },
    },
};

/**
 * Combined pool across all bosses so general callers (without a bossId)
 * still have access to every language and difficulty.
 *
 * @type {Record<string, Record<string, string[]>>}
 */
const CHALLENGES = {};

const bossIds = Object.keys(BOSS_CHALLENGES);
for (let b = 0; b < bossIds.length; b++) {
    const bossPool = BOSS_CHALLENGES[bossIds[b]];
    const langKeys = Object.keys(bossPool);
    for (let l = 0; l < langKeys.length; l++) {
        const lang = langKeys[l];
        if (!CHALLENGES[lang]) {
            CHALLENGES[lang] = {};
        }
        const diffKeys = Object.keys(bossPool[lang]);
        for (let d = 0; d < diffKeys.length; d++) {
            const diff = diffKeys[d];
            if (!CHALLENGES[lang][diff]) {
                CHALLENGES[lang][diff] = [];
            }
            const list = bossPool[lang][diff];
            for (let i = 0; i < list.length; i++) {
                CHALLENGES[lang][diff].push(list[i]);
            }
        }
    }
}

const LANGUAGES  = Object.keys(CHALLENGES);
const DIFFICULTY = Object.keys(CHALLENGES.python);

module.exports = { BOSS_CHALLENGES, CHALLENGES, LANGUAGES, DIFFICULTY };
