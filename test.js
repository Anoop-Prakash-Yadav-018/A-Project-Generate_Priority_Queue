"use strict";

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

const PersistentPriorityQueue = require("./module");

function tempFile(name) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "ppq-"));
    return {
        directory,
        filePath: path.join(directory, name || "queue-data.json"),
    };
}

function cleanup(directory) {
    fs.rmSync(directory, { recursive: true, force: true });
}

function assertItem(item, expected) {
    assert.strictEqual(item.id, expected.id);
    assert.strictEqual(item.priority, expected.priority);
    assert.deepStrictEqual(item.value, expected.value);
}

function expectedMin(items) {
    let best = null;
    for (const item of items.values()) {
        if (
            best === null
            || item.priority < best.priority
            || (item.priority === best.priority && item.sequence < best.sequence)
        ) {
            best = item;
        }
    }
    return best;
}

function expectedMax(items) {
    let best = null;
    for (const item of items.values()) {
        if (
            best === null
            || item.priority > best.priority
            || (item.priority === best.priority && item.sequence < best.sequence)
        ) {
            best = item;
        }
    }
    return best;
}

function publicShape(item) {
    return {
        id: item.id,
        priority: item.priority,
        value: item.value,
        sequence: item.sequence,
    };
}

function runTest(name, fn) {
    try {
        fn();
        console.log(`PASS ${name}`);
    } catch (error) {
        console.error(`FAIL ${name}`);
        throw error;
    }
}

runTest("empty queue", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        assert.strictEqual(queue.is_empty(), true);
        assert.strictEqual(queue.size(), 0);
        assert.strictEqual(queue.peek(), null);
        assert.strictEqual(queue.extract_min(), null);
        assert.strictEqual(queue.extract_max(), null);
        queue.validateInvariants();
    } finally {
        cleanup(directory);
    }
});

runTest("insert one item", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        const id = queue.insert(10, "single");
        assert.strictEqual(id, "item-1");
        assert.strictEqual(queue.is_empty(), false);
        assertItem(queue.peek(), { id, priority: 10, value: "single" });
        queue.validateInvariants();
    } finally {
        cleanup(directory);
    }
});

runTest("insert multiple and peek minimum", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        queue.insert(9, "low", "low");
        queue.insert(1, "urgent", "urgent");
        queue.insert(5, "normal", "normal");
        assertItem(queue.peek(), { id: "urgent", priority: 1, value: "urgent" });
        queue.validateInvariants();
    } finally {
        cleanup(directory);
    }
});

runTest("extract minimum", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        queue.insert(3, "three", "three");
        queue.insert(1, "one", "one");
        queue.insert(2, "two", "two");
        assertItem(queue.extract_min(), { id: "one", priority: 1, value: "one" });
        assertItem(queue.peek(), { id: "two", priority: 2, value: "two" });
        queue.validateInvariants();
    } finally {
        cleanup(directory);
    }
});

runTest("extract maximum", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        queue.insert(3, "three", "three");
        queue.insert(1, "one", "one");
        queue.insert(2, "two", "two");
        assertItem(queue.extract_max(), { id: "three", priority: 3, value: "three" });
        assert.strictEqual(queue.size(), 2);
        queue.validateInvariants();
    } finally {
        cleanup(directory);
    }
});

runTest("multiple min extractions", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        queue.insert(4, "four", "four");
        queue.insert(2, "two", "two");
        queue.insert(3, "three", "three");
        queue.insert(1, "one", "one");
        assert.strictEqual(queue.extract_min().id, "one");
        assert.strictEqual(queue.extract_min().id, "two");
        assert.strictEqual(queue.extract_min().id, "three");
        assert.strictEqual(queue.extract_min().id, "four");
        assert.strictEqual(queue.extract_min(), null);
        queue.validateInvariants();
    } finally {
        cleanup(directory);
    }
});

runTest("multiple max extractions", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        queue.insert(4, "four", "four");
        queue.insert(2, "two", "two");
        queue.insert(3, "three", "three");
        queue.insert(1, "one", "one");
        assert.strictEqual(queue.extract_max().id, "four");
        assert.strictEqual(queue.extract_max().id, "three");
        assert.strictEqual(queue.extract_max().id, "two");
        assert.strictEqual(queue.extract_max().id, "one");
        assert.strictEqual(queue.extract_max(), null);
        queue.validateInvariants();
    } finally {
        cleanup(directory);
    }
});

runTest("update priority downward", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        queue.insert(10, "later", "later");
        queue.insert(5, "current", "current");
        queue.update("later", 1);
        assert.strictEqual(queue.extract_min().id, "later");
        queue.validateInvariants();
    } finally {
        cleanup(directory);
    }
});

runTest("update priority upward", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        queue.insert(1, "first", "first");
        queue.insert(5, "second", "second");
        queue.update("first", 20);
        assert.strictEqual(queue.extract_max().id, "first");
        assert.strictEqual(queue.peek().id, "second");
        queue.validateInvariants();
    } finally {
        cleanup(directory);
    }
});

runTest("update value", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        queue.insert(7, { state: "old" }, "task");
        const updated = queue.update("task", 7, { state: "new" });
        assert.deepStrictEqual(updated.value, { state: "new" });
        assert.deepStrictEqual(queue.peek().value, { state: "new" });
        queue.validateInvariants();
    } finally {
        cleanup(directory);
    }
});

runTest("delete existing item", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        queue.insert(1, "one", "one");
        queue.insert(2, "two", "two");
        assert.strictEqual(queue.delete("one"), true);
        assert.strictEqual(queue.peek().id, "two");
        queue.validateInvariants();
    } finally {
        cleanup(directory);
    }
});

runTest("delete missing item", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        assert.strictEqual(queue.delete("missing"), false);
        queue.validateInvariants();
    } finally {
        cleanup(directory);
    }
});

runTest("duplicate id", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        queue.insert(1, "one", "same");
        assert.throws(() => queue.insert(2, "two", "same"), /Duplicate item id/);
    } finally {
        cleanup(directory);
    }
});

runTest("invalid priority", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        assert.throws(() => queue.insert(NaN, "bad"), /finite number/);
        assert.throws(() => queue.insert(Infinity, "bad"), /finite number/);
        assert.throws(() => queue.insert("1", "bad"), /finite number/);
    } finally {
        cleanup(directory);
    }
});

runTest("negative, zero, and very large priorities", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        queue.insert(0, "zero", "zero");
        queue.insert(-10, "negative", "negative");
        queue.insert(Number.MAX_VALUE, "huge", "huge");
        queue.validateInvariants();
        assert.strictEqual(queue.extract_min().id, "negative");
        assert.strictEqual(queue.extract_min().id, "zero");
        assert.strictEqual(queue.extract_max().id, "huge");
        assert.strictEqual(queue.is_empty(), true);
    } finally {
        cleanup(directory);
    }
});

runTest("equal-priority FIFO behavior", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        queue.insert(5, "A", "A");
        queue.insert(5, "B", "B");
        queue.insert(5, "C", "C");
        assert.strictEqual(queue.extract_min().id, "A");
        assert.strictEqual(queue.extract_max().id, "B");
        assert.strictEqual(queue.extract_min().id, "C");
        queue.validateInvariants();
    } finally {
        cleanup(directory);
    }
});

runTest("one and two element extraction edges", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        queue.insert(2, "two", "two");
        assert.strictEqual(queue.extract_max().id, "two");
        assert.strictEqual(queue.extract_min(), null);

        queue.insert(1, "one", "one");
        queue.insert(2, "two", "two");
        assert.strictEqual(queue.extract_max().id, "two");
        assert.strictEqual(queue.extract_min().id, "one");
        assert.strictEqual(queue.is_empty(), true);
        queue.validateInvariants();
    } finally {
        cleanup(directory);
    }
});

runTest("update from minimum to maximum and maximum to minimum", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        queue.insert(1, "min", "min");
        queue.insert(5, "middle", "middle");
        queue.insert(10, "max", "max");

        queue.update("min", 20);
        queue.validateInvariants();
        assert.strictEqual(queue.extract_max().id, "min");

        queue.update("max", -5);
        queue.validateInvariants();
        assert.strictEqual(queue.extract_min().id, "max");
        assert.strictEqual(queue.extract_min().id, "middle");
    } finally {
        cleanup(directory);
    }
});

runTest("delete root, leaf, and middle element", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        for (let i = 0; i < 15; i += 1) {
            queue.insert(i, i, `id-${i}`);
        }

        assert.strictEqual(queue.delete("id-0"), true);
        queue.validateInvariants();
        assert.strictEqual(queue.peek().id, "id-1");

        assert.strictEqual(queue.delete("id-14"), true);
        queue.validateInvariants();
        assert.strictEqual(queue.extract_max().id, "id-13");

        assert.strictEqual(queue.delete("id-7"), true);
        queue.validateInvariants();
        assert.strictEqual(queue.delete("id-7"), false);
    } finally {
        cleanup(directory);
    }
});

runTest("alternating min and max extraction", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        for (let i = 1; i <= 10; i += 1) {
            queue.insert(i, i, `id-${i}`);
        }

        assert.strictEqual(queue.extract_min().id, "id-1");
        queue.validateInvariants();
        assert.strictEqual(queue.extract_max().id, "id-10");
        queue.validateInvariants();
        assert.strictEqual(queue.extract_min().id, "id-2");
        queue.validateInvariants();
        assert.strictEqual(queue.extract_max().id, "id-9");
        queue.validateInvariants();
        assert.strictEqual(queue.extract_min().id, "id-3");
        assert.strictEqual(queue.extract_max().id, "id-8");
    } finally {
        cleanup(directory);
    }
});

runTest("persistence after creating a new queue instance", () => {
    const { directory, filePath } = tempFile();
    try {
        let queue = new PersistentPriorityQueue({ filePath });
        queue.insert(2, "two", "two");
        queue.insert(1, "one", "one");

        queue = new PersistentPriorityQueue({ filePath });
        assert.strictEqual(queue.size(), 2);
        assert.strictEqual(queue.peek().id, "one");
        assert.strictEqual(queue.extract_max().id, "two");
        queue.validateInvariants();
    } finally {
        cleanup(directory);
    }
});

runTest("persistence after several mutations", () => {
    const { directory, filePath } = tempFile();
    try {
        let queue = new PersistentPriorityQueue({ filePath });
        queue.insert(10, "ten", "ten");
        queue.insert(1, "one", "one");
        queue.insert(5, "five", "five");
        queue.update("ten", 0, "zero");
        queue.delete("one");
        queue.extract_max();

        queue = new PersistentPriorityQueue({ filePath });
        assert.strictEqual(queue.size(), 1);
        assertItem(queue.peek(), { id: "ten", priority: 0, value: "zero" });
        queue.validateInvariants();
    } finally {
        cleanup(directory);
    }
});

runTest("invalid persistence file", () => {
    const { directory, filePath } = tempFile();
    try {
        fs.writeFileSync(filePath, "{ bad json", "utf8");
        assert.throws(() => new PersistentPriorityQueue({ filePath }), /Invalid persistence file/);
    } finally {
        cleanup(directory);
    }
});

runTest("duplicate id in persistence file is rejected", () => {
    const { directory, filePath } = tempFile();
    try {
        fs.writeFileSync(
            filePath,
            JSON.stringify({
                version: 1,
                nextSequence: 3,
                items: [
                    { id: "same", priority: 1, value: "a", sequence: 1 },
                    { id: "same", priority: 2, value: "b", sequence: 2 },
                ],
            }),
            "utf8"
        );
        assert.throws(() => new PersistentPriorityQueue({ filePath }), /duplicate item id/);
    } finally {
        cleanup(directory);
    }
});

runTest("large number of elements", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        for (let i = 0; i < 1000; i += 1) {
            queue.insert((i * 37) % 1000, { index: i }, `id-${i}`);
        }
        queue.validateInvariants();
        let previousPriority = -Infinity;
        for (let i = 0; i < 1000; i += 1) {
            const item = queue.extract_min();
            assert(item.priority >= previousPriority);
            previousPriority = item.priority;
            queue.validateInvariants();
        }
        assert.strictEqual(queue.is_empty(), true);
    } finally {
        cleanup(directory);
    }
});

runTest("mutations roll back when persistence fails", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        queue.insert(5, "five", "five");
        queue.insert(10, "ten", "ten");

        const originalPersist = queue.persist.bind(queue);
        let shouldFail = true;
        queue.persist = () => {
            if (shouldFail) {
                throw new Error("simulated disk failure");
            }
            originalPersist();
        };

        assert.throws(() => queue.insert(1, "one", "one"), /simulated disk failure/);
        assert.strictEqual(queue.size(), 2);
        assert.strictEqual(queue.peek().id, "five");
        queue.validateInvariants();

        assert.throws(() => queue.update("five", 0), /simulated disk failure/);
        assert.strictEqual(queue.peek().id, "five");
        assert.strictEqual(queue.peek().priority, 5);
        queue.validateInvariants();

        assert.throws(() => queue.delete("five"), /simulated disk failure/);
        assert.strictEqual(queue.size(), 2);
        assert.strictEqual(queue.peek().id, "five");
        queue.validateInvariants();

        assert.throws(() => queue.extract_min(), /simulated disk failure/);
        assert.strictEqual(queue.size(), 2);
        assert.strictEqual(queue.peek().id, "five");
        queue.validateInvariants();

        shouldFail = false;
        assert.strictEqual(queue.extract_min().id, "five");
        queue.validateInvariants();
    } finally {
        cleanup(directory);
    }
});

runTest("mixed operations against reference model", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        const reference = new Map();
        let sequence = 1;

        for (let i = 0; i < 200; i += 1) {
            const id = `id-${i}`;
            const priority = (i * 17) % 43;
            queue.insert(priority, { i }, id);
            reference.set(id, { id, priority, value: { i }, sequence });
            sequence += 1;
        }

        for (let i = 0; i < 50; i += 1) {
            const id = `id-${i * 2}`;
            const priority = 100 - i;
            queue.update(id, priority, { updated: i });
            const item = reference.get(id);
            item.priority = priority;
            item.value = { updated: i };
        }

        for (let i = 0; i < 40; i += 1) {
            const id = `id-${i * 3}`;
            assert.strictEqual(queue.delete(id), reference.delete(id));
        }

        queue.validateInvariants();

        while (reference.size > 0) {
            const shouldTakeMin = reference.size % 2 === 0;
            const expected = shouldTakeMin ? expectedMin(reference) : expectedMax(reference);
            const actual = shouldTakeMin ? queue.extract_min() : queue.extract_max();
            assert.deepStrictEqual(actual, publicShape(expected));
            reference.delete(expected.id);
            queue.validateInvariants();
        }

        assert.strictEqual(queue.extract_min(), null);
        assert.strictEqual(queue.extract_max(), null);
    } finally {
        cleanup(directory);
    }
});

runTest("index-map consistency after many deletes and updates", () => {
    const { directory, filePath } = tempFile();
    try {
        const queue = new PersistentPriorityQueue({ filePath });
        for (let i = 0; i < 100; i += 1) {
            queue.insert(i, i, `id-${i}`);
        }
        for (let i = 99; i >= 0; i -= 3) {
            queue.update(`id-${i}`, 100 - i);
            queue.validateInvariants();
        }
        for (let i = 1; i < 100; i += 4) {
            queue.delete(`id-${i}`);
            queue.validateInvariants();
        }
    } finally {
        cleanup(directory);
    }
});

console.log("All tests passed.");
