# Alt+C4 puzzle draft

Status: **draft for review; not implemented**. This collection uses 20 shared concepts, adapted into Java, C++ and Python, each with two prewritten variants. The first 15 concepts are easy; the last five are moderate. Difficulty is a design estimate until players test it.

## How to read and use this draft

- Each panel shows its title, ID and broken code. Each variant has the same title and a unique suffix, for example `P01-A`; the Spec Holder finds the exact ID in the in-game manual.
- The manual receives the variant rule and examples. It does not receive the repair, bug explanation, this authoring document, or hints during play. The Programmer receives the broken code and the declared input names and types; **the manual rule and examples are private to the Spec Holder**.
- Each `[[slot]]` marks one editable expression or comparison. Initially it contains the stated broken edit. All other lines are locked. Snippets are function bodies: insert them inside a correctly typed function. Array, scalar and accumulator variables named under Inputs are available in that function. Java and C++ use the same displayed body unless noted; Python uses its own. `n` is an integer and is set to the array's length when an array is supplied; P15 instead receives `n` directly. Counters and totals named below are initialized before the snippet. Boolean results are shown in plain language as `true` or `false`.
- Integers and all intermediate arithmetic stay between -10,000 and 10,000. Arrays contain at most 100 elements. This draft proposes inputs and expected behavior; the eventual checker must reject unsupported edits and never run arbitrary player code.
- Show easy panels with a soft green border and “Easy”; show moderate panels with a yellow border and “Moderate”. Select puzzle concepts randomly; choose one variant for each selected concept. Do not select two variants of the same concept in one round. No difficulty mix is guaranteed.
- Examples teach the task; they are **not** a complete test suite. Add private cases, including boundaries and wrong-but-plausible edits, before implementation. Each variant needs its own verified fixtures and a plan for its allowed grammar and trusted behavior model.

**Design warning:** The current bounded checker grammar is provisional and covers only selected expressions and comparisons. Modulo, multiplication, general array indexing, arithmetic with `i` and `n`, and new behavior models are not automatically supported. Mark these as checker extensions during implementation planning; language snippets here are content designs, not evidence that they run in the existing checker. For an empty array in P14-B, the checker must model zero iterations when `n - 1` is negative; Java/C++ loops and Python `range(-1)` both do so.

## Catalog and manual entries

### P01 · Twin-cell junction · Easy

**Inputs and locked setup:** a, b: integers.

**Java and C++ panel:**

```java
return a [[*]] b;
```

**Python panel:**

```python
return a [[*]] b
```

**P01-A manual:** Combine both readings by addition. Examples: (2, 3) → 5; (-2, 5) → 3.

**P01-A repair:** `+`.

**P01-B manual:** Find the first reading minus the second. Examples: (2, 3) → -1; (-2, 5) → -7.

**P01-B repair:** `-`.

**Bug explanation:** The original multiplication does not perform the requested operation.


### P02 · Signal direction · Easy

**Inputs and locked setup:** x: integer.

**Java and C++ panel:**

```java
return x [[==]] 0;
```

**Python panel:**

```python
return x [[==]] 0
```

**P02-A manual:** Report whether the reading is above zero. Examples: 3 → true; 0 → false; -2 → false.

**P02-A repair:** `>`.

**P02-B manual:** Report whether the reading is below zero. Examples: -2 → true; 0 → false; 3 → false.

**P02-B repair:** `<`.

**Bug explanation:** Checking equality with zero misses the requested direction.


### P03 · Activation boundary · Easy

**Inputs and locked setup:** x: integer.

**Java and C++ panel:**

```java
return x [[==]] 10;
```

**Python panel:**

```python
return x [[==]] 10
```

**P03-A manual:** Activate at 10 or above. Examples: 9 → false; 10 → true; 11 → true.

**P03-A repair:** `>=`.

**P03-B manual:** Activate strictly above 10. Examples: 9 → false; 10 → false; 11 → true.

**P03-B repair:** `>`.

**Bug explanation:** The original condition only accepts the boundary.


### P04 · Voltage balance · Easy

**Inputs and locked setup:** a, b: integers.

**Java and C++ panel:**

```java
return a [[==]] b;
```

**Python panel:**

```python
return a [[==]] b
```

**P04-A manual:** Report whether the first reading is lower than the second. Examples: (2, 3) → true; (3, 3) → false.

**P04-A repair:** `<`.

**P04-B manual:** Report whether the first reading is higher than the second. Examples: (3, 2) → true; (3, 3) → false.

**P04-B repair:** `>`.

**Bug explanation:** Equality does not compare the readings in the requested direction.


### P05 · Twin-sensor link · Easy

**Inputs and locked setup:** a, b: integers.

**Java and C++ panel:**

```java
return a [[>]] b;
```

**Python panel:**

```python
return a [[>]] b
```

**P05-A manual:** Report whether the two readings match. Examples: (4, 4) → true; (4, 5) → false.

**P05-A repair:** `==`.

**P05-B manual:** Report whether the two readings differ. Examples: (4, 5) → true; (4, 4) → false.

**P05-B repair:** `!=`.

**Bug explanation:** The original comparison checks order instead of the requested relationship.


### P06 · Pair checksum · Easy

**Inputs and locked setup:** a, b, target: integers.

**Java and C++ panel:**

```java
return a + b [[>]] target;
```

**Python panel:**

```python
return a + b [[>]] target
```

**P06-A manual:** Report whether the two readings add up to the target. Examples: (2, 3, 5) → true; (2, 3, 6) → false.

**P06-A repair:** `==`.

**P06-B manual:** Report whether the sum differs from the target. Examples: (2, 3, 6) → true; (2, 3, 5) → false.

**P06-B repair:** `!=`.

**Bug explanation:** The original test checks whether the sum is larger, not the requested relationship.

**Learning connection:** This is a fixed-pair equality check, a small part of the idea in [Two Sum](https://leetcode.com/problems/two-sum/).


### P07 · Parity relay · Easy

**Inputs and locked setup:** x: non-negative integer.

**Java and C++ panel:**

```java
return x % 2 [[<]] 0;
```

**Python panel:**

```python
return x % 2 [[<]] 0
```

**P07-A manual:** Report whether the reading is even, including zero. Examples: 0 → true; 4 → true; 3 → false.

**P07-A repair:** `==`.

**P07-B manual:** Report whether the reading is odd. Examples: 3 → true; 4 → false; 0 → false.

**P07-B repair:** `!=`.

**Bug explanation:** The original remainder is never negative for the allowed inputs, so the condition never succeeds.


### P08 · First or last · Easy

**Inputs and locked setup:** values: a nonempty integer array; n is its length.

**Java and C++ panel:**

```java
return values[[[n]]];
```

**Python panel:**

```python
return values[[[n]]]
```

**P08-A manual:** Return the first reading. Examples: [4, 7, 9] → 4; [5] → 5.

**P08-A repair:** `0`.

**P08-B manual:** Return the last reading. Examples: [4, 7, 9] → 9; [5] → 5.

**P08-B repair:** `n - 1`.

**Bug explanation:** Index n is past the last valid array position.


### P09 · Sensor count · Easy

**Inputs and locked setup:** values: integer array; n is its length; count starts at 0.

**Java and C++ panel:**

```java
for (int i = 0; i < n; i++) { if (values[i] [[==]] 0) count++; }
return count;
```

**Python panel:**

```python
for i in range(n):
    if values[i] [[==]] 0:
        count += 1
return count
```

**P09-A manual:** Count readings above zero. Examples: [-1, 0, 2, 3] → 2; [0] → 0.

**P09-A repair:** `>`.

**P09-B manual:** Count readings below zero. Examples: [-1, 0, 2, 3] → 1; [0] → 0.

**P09-B repair:** `<`.

**Bug explanation:** The loop counts zero readings instead of the requested sign.


### P10 · Zero detector · Easy

**Inputs and locked setup:** values: integer array; n is its length; count starts at 0.

**Java and C++ panel:**

```java
for (int i = 0; i < n; i++) { if (values[i] [[>]] 0) count++; }
return count;
```

**Python panel:**

```python
for i in range(n):
    if values[i] [[>]] 0:
        count += 1
return count
```

**P10-A manual:** Count readings equal to zero. Examples: [0, -1, 0, 2] → 2; [] → 0.

**P10-A repair:** `==`.

**P10-B manual:** Count readings different from zero. Examples: [0, -1, 0, 2] → 2; [] → 0.

**P10-B repair:** `!=`.

**Bug explanation:** The loop only counts positive readings.


### P11 · Thermal scan · Easy

**Inputs and locked setup:** values: nonempty integer array; n is its length; best starts at values[0].

**Java and C++ panel:**

```java
for (int i = 1; i < n; i++) { if (values[i] [[==]] best) best = values[i]; }
return best;
```

**Python panel:**

```python
for i in range(1, n):
    if values[i] [[==]] best:
        best = values[i]
return best
```

**P11-A manual:** Find the highest reading. Examples: [4, -2, 7] → 7; [-5] → -5.

**P11-A repair:** `>`.

**P11-B manual:** Find the lowest reading. Examples: [4, -2, 7] → -2; [-5] → -5.

**P11-B repair:** `<`.

**Bug explanation:** The scan only updates when a reading equals the current best.


### P12 · Access check · Easy

**Inputs and locked setup:** values: integer array; n is its length; target is an integer.

**Java and C++ panel:**

```java
for (int i = 0; i < n; i++) { if (values[i] [[>]] target) return true; }
return false;
```

**Python panel:**

```python
for i in range(n):
    if values[i] [[>]] target:
        return True
return False
```

**P12-A manual:** Report whether at least one reading equals the target. Examples: [2, 5], target 5 → true; [], target 5 → false.

**P12-A repair:** `==`.

**P12-B manual:** Report whether at least one reading differs from the target. Examples: [5, 5], target 5 → false; [5, 2], target 5 → true.

**P12-B repair:** `!=`.

**Bug explanation:** The original test looks for a value greater than the target.


### P13 · Triple contact · Easy

**Inputs and locked setup:** a, b, c: integers.

**Java and C++ panel:**

```java
return a [[>]] b && b != c && a != c;
```

**Python panel:**

```python
return a [[>]] b and b != c and a != c
```

**P13-A manual:** Report whether all three readings are distinct. Examples: (1, 2, 3) → true; (1, 1, 3) → false.

**P13-A repair:** `!=`.

**P13-B manual:** Report whether the first two readings match and the third differs from both. Examples: (1, 1, 3) → true; (1, 2, 3) → false.

**P13-B repair:** `==`.

**Bug explanation:** The first comparison checks ordering instead of the requested relationship.


### P14 · Range sweep · Easy

**Inputs and locked setup:** values: integer array; n is its length; total starts at 0.

**Java and C++ panel:**

```java
for (int i = 0; i < [[0]]; i++) total += values[i];
return total;
```

**Python panel:**

```python
for i in range([[0]]):
    total += values[i]
return total
```

**P14-A manual:** Add every reading in the array. Examples: [3, 5, 7] → 15; [] → 0.

**P14-A repair:** `n`.

**P14-B manual:** Add every reading except the last; empty arrays total zero. Examples: [3, 5, 7] → 8; [] → 0.

**P14-B repair:** `n - 1`.

**Bug explanation:** The original loop never visits any readings.


### P15 · Counted sequence · Easy

**Inputs and locked setup:** n: integer from 0 to 100; total starts at 0.

**Java and C++ panel:**

```java
for (int i = 0; i < n; i++) total += [[0]];
return total;
```

**Python panel:**

```python
for i in range(n):
    total += [[0]]
return total
```

**P15-A manual:** Add the whole numbers from 0 up to but not including n. Examples: 4 → 6; 0 → 0.

**P15-A repair:** `i`.

**P15-B manual:** Add the whole numbers from 1 through n. Examples: 4 → 10; 0 → 0.

**P15-B repair:** `i + 1`.

**Bug explanation:** The original loop repeatedly adds zero.


### P16 · Mirror contacts · Moderate

**Inputs and locked setup:** values: integer array; n is its length; i runs from 0 to n / 2, excluding that limit; division is integer division.

**Java and C++ panel:**

```java
for (int i = 0; i < n / 2; i++) { if (values[i] [[>]] values[n - 1 - i]) return false; }
return true;
```

**Python panel:**

```python
for i in range(n // 2):
    if values[i] [[>]] values[n - 1 - i]:
        return False
return True
```

**P16-A manual:** Report whether the sequence reads the same from either end. Examples: [1, 2, 1] → true; [1, 2] → false; [] → true.

**P16-A repair:** `!=`.

**P16-B manual:** Report whether every mirrored pair is different. A sequence of length zero or one passes. Examples: [1, 2] → true; [1, 2, 1] → false; [] → true.

**P16-B repair:** `==`.

**Bug explanation:** The original condition rejects only one ordering of unequal pairs.

**Learning connection:** This checks mirrored array elements; it is a simplified relative of [Valid Palindrome](https://leetcode.com/problems/valid-palindrome/).


### P17 · Adjacent contact · Moderate

**Inputs and locked setup:** values: integer array; n is its length.

**Java and C++ panel:**

```java
for (int i = 1; i < n; i++) { if (values[i] [[>]] values[i - 1]) return true; }
return false;
```

**Python panel:**

```python
for i in range(1, n):
    if values[i] [[>]] values[i - 1]:
        return True
return False
```

**P17-A manual:** Report whether any neighboring readings match. Examples: [2, 2, 4] → true; [2, 4] → false; [] → false.

**P17-A repair:** `==`.

**P17-B manual:** Report whether any neighboring readings differ. Examples: [2, 4] → true; [4, 2] → true; [2, 2] → false; [] → false.

**P17-B repair:** `!=`.

**Bug explanation:** The original scan checks only for an increase.

**Learning connection:** This only checks neighboring duplicates, unlike the general task in [Contains Duplicate](https://leetcode.com/problems/contains-duplicate/).


### P18 · Rising circuit · Moderate

**Inputs and locked setup:** values: integer array; n is its length.

**Java and C++ panel:**

```java
for (int i = 1; i < n; i++) { if (values[i] [[==]] values[i - 1]) return false; }
return true;
```

**Python panel:**

```python
for i in range(1, n):
    if values[i] [[==]] values[i - 1]:
        return False
return True
```

**P18-A manual:** Check that readings never decrease. Equal neighbors are allowed. Examples: [1, 1, 3] → true; [2, 1] → false; [] → true.

**P18-A repair:** `<`.

**P18-B manual:** Check that readings strictly increase. Equal neighbors fail. Examples: [1, 1, 3] → false; [1, 2] → true; [2, 1] → false; [] → true.

**P18-B repair:** `<=`.

**Bug explanation:** The original check rejects equal neighbors but misses decreases.


### P19 · Streak counter · Moderate

**Inputs and locked setup:** values: integer array; n is its length; run and best start at 0.

**Java and C++ panel:**

```java
for (int i = 0; i < n; i++) { if (values[i] [[<]] 0) { run++; if (run > best) best = run; } else { run = 0; } }
return best;
```

**Python panel:**

```python
for i in range(n):
    if values[i] [[<]] 0:
        run += 1
        if run > best:
            best = run
    else:
        run = 0
return best
```

**P19-A manual:** Find the longest consecutive run of positive readings. Examples: [1, 2, 0, 3] → 2; [-1] → 0.

**P19-A repair:** `>`.

**P19-B manual:** Find the longest consecutive run of non-negative readings. Examples: [1, 0, -1, 2] → 2; [-1] → 0.

**P19-B repair:** `>=`.

**Bug explanation:** The original loop measures negative readings instead.

**Learning connection:** This adapts the consecutive-run idea in [Max Consecutive Ones](https://leetcode.com/problems/max-consecutive-ones/).


### P20 · Paired contacts · Moderate

**Inputs and locked setup:** values: integer array; n is its length; target is an integer.

**Java and C++ panel:**

```java
for (int i = 0; i < n; i++) { for (int j = i + 1; j < n; j++) { if (values[i] + values[j] [[>]] target) return true; } }
return false;
```

**Python panel:**

```python
for i in range(n):
    for j in range(i + 1, n):
        if values[i] + values[j] [[>]] target:
            return True
return False
```

**P20-A manual:** Report whether two different positions contain readings that sum to the target. Examples: [2, 3, 8], target 5 → true; [2, 3], target 5 → true; [2], target 4 → false.

**P20-A repair:** `==`.

**P20-B manual:** Report whether two different positions contain readings whose sum differs from the target. Examples: [2, 3], target 5 → false; [2, 4], target 5 → true; [1, 1], target 5 → true.

**P20-B repair:** `!=`.

**Bug explanation:** The original comparison tests whether the pair sum exceeds the target.

**Learning connection:** This checks whether a pair exists, rather than returning indices as in [Two Sum](https://leetcode.com/problems/two-sum/).

## Review checklist before implementation

1. Verify each example against the specified rule, then add private fixtures for empty or single-element inputs where allowed, boundary values, negative numbers, equality, and incorrect edits.
2. Confirm the broken edit fails at least one private fixture for each variant, and the proposed repair passes all of that variant’s fixtures in Java, C++, and Python. Accept documented equivalent edits where the checker supports them.
3. Review every panel with two players: hide the manual from the Programmer and hide the code repair from the Spec Holder. Check whether solving still requires communication. Revise leaks or overly obvious repairs before adopting a puzzle.
4. Decide which grammar productions and trusted behavior models to add. Do not assume snippets can be run by the current checker. Confirm integer bounds and language semantics, including loop bounds and indexing.
5. Check whether two variants per concept provide enough variety. Both variants belong to one concept for the 20-concept count; they are not 40 independent puzzle ideas.

The familiar-problem links describe related learning ideas, not claims that these simplified panels reproduce the full source problems. Several original game puzzles have no specific source connection.
