"use strict";

const fs = require("fs");
const path = require("path");

class BinaryHeap {
    constructor(compare, indexMap) {
        this.heap = [];
        this.compare = compare;
        this.indexMap = indexMap;
    }

    size() {
        return this.heap.length;
    }

    peek() {
        return this.heap.length === 0 ? null : this.heap[0];
    }

    insert(item) {
        this.heap.push(item);
        this.indexMap.set(item.id, this.heap.length - 1);
        this.bubbleUp(this.heap.length - 1);
    }

    removeById(id) {
        const index = this.indexMap.get(id);
        if (index === undefined) {
            return null;
        }
        return this.removeAt(index);
    }

    removeAt(index) {
        if (index < 0 || index >= this.heap.length) {
            return null;
        }

        const removed = this.heap[index];
        const last = this.heap.pop();
        this.indexMap.delete(removed.id);

        if (index < this.heap.length) {
            this.heap[index] = last;
            this.indexMap.set(last.id, index);
            this.repair(index);
        }

        return removed;
    }

    repair(index) {
        if (index < 0 || index >= this.heap.length) {
            return;
        }
        const afterUp = this.bubbleUp(index);
        this.bubbleDown(afterUp);
    }

    heapify(items) {
        this.heap = items.slice();
        this.indexMap.clear();
        for (let i = 0; i < this.heap.length; i += 1) {
            this.indexMap.set(this.heap[i].id, i);
        }
        for (let i = Math.floor(this.heap.length / 2) - 1; i >= 0; i -= 1) {
            this.bubbleDown(i);
        }
    }

    bubbleUp(index) {
        let current = index;
        while (current > 0) {
            const parent = Math.floor((current - 1) / 2);
            if (this.compare(this.heap[current], this.heap[parent]) >= 0) {
                break;
            }
            this.swap(current, parent);
            current = parent;
        }
        return current;
    }

    bubbleDown(index) {
        let current = index;

        while (true) {
            const left = current * 2 + 1;
            const right = current * 2 + 2;
            let best = current;

            if (left < this.heap.length && this.compare(this.heap[left], this.heap[best]) < 0) {
                best = left;
            }

            if (right < this.heap.length && this.compare(this.heap[right], this.heap[best]) < 0) {
                best = right;
            }

            if (best === current) {
                break;
            }

            this.swap(current, best);
            current = best;
        }

        return current;
    }

    swap(a, b) {
        const temp = this.heap[a];
        this.heap[a] = this.heap[b];
        this.heap[b] = temp;
        this.indexMap.set(this.heap[a].id, a);
        this.indexMap.set(this.heap[b].id, b);
    }
}

class PersistentPriorityQueue {
    constructor(options = {}) {
        this.filePath = path.resolve(options.filePath || "./queue-data.json");
        this.items = new Map();
        this.minIndex = new Map();
        this.maxIndex = new Map();
        this.nextSequence = 1;
        this.nextGeneratedId = 1;

        this.minHeap = new BinaryHeap(PersistentPriorityQueue.compareMin, this.minIndex);
        this.maxHeap = new BinaryHeap(PersistentPriorityQueue.compareMax, this.maxIndex);

        this.load();
    }

    static compareMin(a, b) {
        if (a.priority !== b.priority) {
            return a.priority - b.priority;
        }
        return a.sequence - b.sequence;
    }

    static compareMax(a, b) {
        if (a.priority !== b.priority) {
            return b.priority - a.priority;
        }
        return a.sequence - b.sequence;
    }

    insert(priority, value, id) {
        this.validatePriority(priority);
        this.validateSerializableValue(value);

        const itemId = id === undefined ? this.generateId() : this.normalizeProvidedId(id);
        if (this.items.has(itemId)) {
            throw new Error(`Duplicate item id: ${itemId}`);
        }

        const previousNextSequence = this.nextSequence;
        const previousNextGeneratedId = this.nextGeneratedId;
        const item = {
            id: itemId,
            priority,
            value: this.cloneValue(value),
            sequence: this.nextSequence,
        };

        this.nextSequence += 1;
        this.items.set(item.id, item);
        this.minHeap.insert(item);
        this.maxHeap.insert(item);

        try {
            this.persist();
        } catch (error) {
            this.minHeap.removeById(item.id);
            this.maxHeap.removeById(item.id);
            this.items.delete(item.id);
            this.nextSequence = previousNextSequence;
            this.nextGeneratedId = previousNextGeneratedId;
            throw error;
        }

        return item.id;
    }

    extract_min() {
        if (this.is_empty()) {
            return null;
        }

        const removed = this.minHeap.removeAt(0);
        this.maxHeap.removeById(removed.id);
        this.items.delete(removed.id);

        try {
            this.persist();
        } catch (error) {
            this.items.set(removed.id, removed);
            this.minHeap.insert(removed);
            this.maxHeap.insert(removed);
            throw error;
        }

        return this.toPublicItem(removed);
    }

    extract_max() {
        if (this.is_empty()) {
            return null;
        }

        const removed = this.maxHeap.removeAt(0);
        this.minHeap.removeById(removed.id);
        this.items.delete(removed.id);

        try {
            this.persist();
        } catch (error) {
            this.items.set(removed.id, removed);
            this.minHeap.insert(removed);
            this.maxHeap.insert(removed);
            throw error;
        }

        return this.toPublicItem(removed);
    }

    peek() {
        const item = this.minHeap.peek();
        return item === null ? null : this.toPublicItem(item);
    }

    update(id, newPriority, newValue) {
        const itemId = this.normalizeProvidedId(id);
        const item = this.items.get(itemId);
        if (!item) {
            throw new Error(`Cannot update missing item id: ${itemId}`);
        }

        this.validatePriority(newPriority);
        const oldPriority = item.priority;
        const oldValue = this.cloneValue(item.value);
        item.priority = newPriority;

        if (arguments.length >= 3) {
            this.validateSerializableValue(newValue);
            item.value = this.cloneValue(newValue);
        }

        this.minHeap.repair(this.minIndex.get(itemId));
        this.maxHeap.repair(this.maxIndex.get(itemId));

        try {
            this.persist();
        } catch (error) {
            item.priority = oldPriority;
            item.value = oldValue;
            this.minHeap.repair(this.minIndex.get(itemId));
            this.maxHeap.repair(this.maxIndex.get(itemId));
            throw error;
        }

        return this.toPublicItem(item);
    }

    delete(id) {
        const itemId = this.normalizeProvidedId(id);
        if (!this.items.has(itemId)) {
            return false;
        }

        const item = this.items.get(itemId);
        this.minHeap.removeById(itemId);
        this.maxHeap.removeById(itemId);
        this.items.delete(itemId);

        try {
            this.persist();
        } catch (error) {
            this.items.set(itemId, item);
            this.minHeap.insert(item);
            this.maxHeap.insert(item);
            throw error;
        }

        return true;
    }

    is_empty() {
        return this.items.size === 0;
    }

    size() {
        return this.items.size;
    }

    toArray() {
        return Array.from(this.items.values()).map((item) => this.toPublicItem(item));
    }

    clear() {
        const snapshot = this.createSnapshot();
        this.items.clear();
        this.minIndex.clear();
        this.maxIndex.clear();
        this.minHeap.heap = [];
        this.maxHeap.heap = [];
        try {
            this.persist();
        } catch (error) {
            this.restoreSnapshot(snapshot);
            throw error;
        }
    }

    generateId() {
        let id;
        do {
            id = `item-${this.nextGeneratedId}`;
            this.nextGeneratedId += 1;
        } while (this.items.has(id));
        return id;
    }

    normalizeProvidedId(id) {
        if (typeof id !== "string" || id.trim() === "") {
            throw new TypeError("Item id must be a non-empty string");
        }
        return id;
    }

    validatePriority(priority) {
        if (typeof priority !== "number" || !Number.isFinite(priority)) {
            throw new TypeError("Priority must be a finite number");
        }
    }

    validateSerializableValue(value) {
        let serialized;
        try {
            serialized = JSON.stringify(value);
        } catch (error) {
            throw new TypeError(`Value must be JSON-serializable: ${error.message}`);
        }

        if (serialized === undefined) {
            throw new TypeError("Value must be JSON-serializable");
        }
    }

    cloneValue(value) {
        return JSON.parse(JSON.stringify(value));
    }

    toPublicItem(item) {
        return {
            id: item.id,
            priority: item.priority,
            value: this.cloneValue(item.value),
            sequence: item.sequence,
        };
    }

    createSnapshot() {
        return {
            nextSequence: this.nextSequence,
            nextGeneratedId: this.nextGeneratedId,
            items: Array.from(this.items.values()).map((item) => ({
                id: item.id,
                priority: item.priority,
                value: this.cloneValue(item.value),
                sequence: item.sequence,
            })),
        };
    }

    restoreSnapshot(snapshot) {
        this.items.clear();
        this.minIndex.clear();
        this.maxIndex.clear();

        this.nextSequence = snapshot.nextSequence;
        this.nextGeneratedId = snapshot.nextGeneratedId;

        const restoredItems = snapshot.items.map((item) => ({
            id: item.id,
            priority: item.priority,
            value: this.cloneValue(item.value),
            sequence: item.sequence,
        }));

        for (const item of restoredItems) {
            this.items.set(item.id, item);
        }

        this.minHeap.heapify(restoredItems);
        this.maxHeap.heapify(restoredItems);
    }

    load() {
        if (!fs.existsSync(this.filePath)) {
            return;
        }

        let parsed;
        try {
            parsed = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
        } catch (error) {
            throw new Error(`Invalid persistence file: ${error.message}`);
        }

        this.validatePersistedData(parsed);

        this.nextSequence = parsed.nextSequence;
        this.nextGeneratedId = parsed.nextGeneratedId || 1;
        const loadedItems = [];

        for (const persistedItem of parsed.items) {
            const item = {
                id: persistedItem.id,
                priority: persistedItem.priority,
                value: this.cloneValue(persistedItem.value),
                sequence: persistedItem.sequence,
            };
            this.items.set(item.id, item);
            loadedItems.push(item);
        }

        this.minHeap.heapify(loadedItems);
        this.maxHeap.heapify(loadedItems);
    }

    validatePersistedData(data) {
        if (data === null || typeof data !== "object" || Array.isArray(data)) {
            throw new Error("Invalid persistence file: root must be an object");
        }

        if (data.version !== 1) {
            throw new Error("Invalid persistence file: unsupported version");
        }

        if (!Number.isSafeInteger(data.nextSequence) || data.nextSequence < 1) {
            throw new Error("Invalid persistence file: nextSequence must be a positive safe integer");
        }

        if (
            data.nextGeneratedId !== undefined
            && (!Number.isSafeInteger(data.nextGeneratedId) || data.nextGeneratedId < 1)
        ) {
            throw new Error("Invalid persistence file: nextGeneratedId must be a positive safe integer");
        }

        if (!Array.isArray(data.items)) {
            throw new Error("Invalid persistence file: items must be an array");
        }

        const seenIds = new Set();
        let maxSequence = 0;

        for (const item of data.items) {
            if (item === null || typeof item !== "object" || Array.isArray(item)) {
                throw new Error("Invalid persistence file: each item must be an object");
            }

            if (typeof item.id !== "string" || item.id.trim() === "") {
                throw new Error("Invalid persistence file: each item id must be a non-empty string");
            }

            if (seenIds.has(item.id)) {
                throw new Error(`Invalid persistence file: duplicate item id ${item.id}`);
            }
            seenIds.add(item.id);

            this.validatePriority(item.priority);

            if (!Number.isSafeInteger(item.sequence) || item.sequence < 1) {
                throw new Error("Invalid persistence file: item sequence must be a positive safe integer");
            }

            this.validateSerializableValue(item.value);
            maxSequence = Math.max(maxSequence, item.sequence);
        }

        if (data.nextSequence <= maxSequence) {
            throw new Error("Invalid persistence file: nextSequence must be greater than all item sequences");
        }
    }

    persist() {
        const directory = path.dirname(this.filePath);
        fs.mkdirSync(directory, { recursive: true });

        const payload = {
            version: 1,
            nextSequence: this.nextSequence,
            nextGeneratedId: this.nextGeneratedId,
            items: Array.from(this.items.values()).map((item) => ({
                id: item.id,
                priority: item.priority,
                value: this.cloneValue(item.value),
                sequence: item.sequence,
            })),
        };

        const tempPath = `${this.filePath}.tmp`;
        const json = `${JSON.stringify(payload, null, 2)}\n`;
        fs.writeFileSync(tempPath, json, "utf8");
        fs.renameSync(tempPath, this.filePath);
    }

    validateInvariants() {
        if (this.items.size !== this.minHeap.size() || this.items.size !== this.maxHeap.size()) {
            throw new Error("Invariant failed: item and heap sizes differ");
        }

        this.validateHeapInvariant(this.minHeap.heap, PersistentPriorityQueue.compareMin, this.minIndex, "min");
        this.validateHeapInvariant(this.maxHeap.heap, PersistentPriorityQueue.compareMax, this.maxIndex, "max");

        for (const [id, item] of this.items.entries()) {
            const minIndex = this.minIndex.get(id);
            const maxIndex = this.maxIndex.get(id);

            if (minIndex === undefined || this.minHeap.heap[minIndex] !== item) {
                throw new Error(`Invariant failed: bad min index for ${id}`);
            }

            if (maxIndex === undefined || this.maxHeap.heap[maxIndex] !== item) {
                throw new Error(`Invariant failed: bad max index for ${id}`);
            }
        }

        return true;
    }

    validateHeapInvariant(heap, compare, indexMap, name) {
        const seen = new Set();

        for (let i = 0; i < heap.length; i += 1) {
            const item = heap[i];
            if (!this.items.has(item.id)) {
                throw new Error(`Invariant failed: ${name} heap contains unknown id ${item.id}`);
            }

            if (seen.has(item.id)) {
                throw new Error(`Invariant failed: ${name} heap contains duplicate id ${item.id}`);
            }
            seen.add(item.id);

            if (indexMap.get(item.id) !== i) {
                throw new Error(`Invariant failed: ${name} heap index map mismatch for ${item.id}`);
            }

            const left = i * 2 + 1;
            const right = i * 2 + 2;

            if (left < heap.length && compare(heap[i], heap[left]) > 0) {
                throw new Error(`Invariant failed: ${name} heap parent is ordered after left child`);
            }

            if (right < heap.length && compare(heap[i], heap[right]) > 0) {
                throw new Error(`Invariant failed: ${name} heap parent is ordered after right child`);
            }
        }
    }
}

module.exports = PersistentPriorityQueue;
