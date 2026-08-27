# Persistent Priority Queue

A dependency-free JavaScript/Node.js implementation of a persistent priority queue that supports both minimum and maximum extraction efficiently.

## Assignment Overview

The required reusable module is implemented in `module.js` and exposes:

- `insert`
- `extract_min`
- `extract_max`
- `peek`
- `update`
- `delete`
- `is_empty`

The implementation uses file-based JSON persistence and manually implemented binary heaps.

## Architecture

```text
                    Persistent Priority Queue
                              |
                +-------------+-------------+
                |                           |
             Min Heap                   Max Heap
                |                           |
        extract_min()                extract_max()
             O(log n)                    O(log n)
                |                           |
                +-------------+-------------+
                              |
                         Shared Items
                              |
                      id -> logical item

                   Index Maps
              id -> min heap index
              id -> max heap index
```

Each logical item has this shape:

```js
{
  id: "task-123",
  priority: 5,
  value: "Process payment",
  sequence: 10
}
```

Lower numeric priority is treated as more urgent for `extract_min`. Higher numeric priority is returned by `extract_max`.

## Why Two Heaps?

A single min heap makes the minimum item available at index `0`, but the maximum item can be anywhere in the heap, usually among the leaves. Finding it requires `O(n)`.

A single max heap has the opposite problem.

This implementation keeps both:

- a min heap for `peek` and `extract_min`
- a max heap for `extract_max`

Both heaps store references to the same logical item objects. This avoids duplicating item state while allowing each heap to maintain its own ordering.

## Index Maps

Arbitrary `update` and `delete` operations need to find an item inside each heap. Searching the heap array would be `O(n)`, so the queue maintains:

```text
minIndex: id -> index in minHeap
maxIndex: id -> index in maxHeap
```

Every heap swap updates the relevant index map immediately. This makes arbitrary removal and repair `O(log n)`.

## Stable Priority

Equal priorities are handled with FIFO behavior using a monotonically increasing `sequence`.

Min heap ordering:

```text
priority ASC, sequence ASC
```

Max heap ordering:

```text
priority DESC, sequence ASC
```

So equal-priority items are extracted in insertion order from both ends.

## Persistence Strategy

The queue persists logical state to JSON:

```json
{
  "version": 1,
  "nextSequence": 2,
  "nextGeneratedId": 2,
  "items": [
    {
      "id": "item-1",
      "priority": 1,
      "value": "Critical task",
      "sequence": 1
    }
  ]
}
```

On startup, the module:

1. Loads the JSON file if it exists.
2. Validates the persisted data.
3. Reconstructs the logical item map.
4. Rebuilds the min heap.
5. Rebuilds the max heap.
6. Rebuilds the index maps.

Heap arrays and index maps are not persisted because they are derived implementation details. Persisting only logical items makes the file easier to validate and less fragile across implementation changes.

Writes use a temporary file followed by rename:

```text
queue-data.json.tmp -> queue-data.json
```

This helps avoid partially written JSON files if a process crashes during a write. It is not a full transactional system and does not make concurrent writers safe.

## API

```js
const PersistentPriorityQueue = require("./module");

const queue = new PersistentPriorityQueue({
  filePath: "./queue-data.json"
});

const id = queue.insert(10, "some task");

queue.peek();
queue.extract_min();
queue.extract_max();
queue.update(id, 5);
queue.delete(id);
queue.is_empty();
```

### `new PersistentPriorityQueue(options)`

Options:

- `filePath`: path to the JSON persistence file. Defaults to `./queue-data.json`.

### `insert(priority, value, id?)`

Inserts an item and persists the queue. Returns the item ID.

- `priority` must be a finite number.
- `value` must be JSON-serializable.
- `id` must be unique if provided.
- If `id` is omitted, the queue generates one.

### `extract_min()`

Removes and returns the minimum-priority item. Returns `null` if empty.

### `extract_max()`

Removes and returns the maximum-priority item. Returns `null` if empty.

### `peek()`

Returns the next minimum-priority item without removing it. Returns `null` if empty.

### `update(id, newPriority, newValue?)`

Updates an existing item's priority and optionally its value. Returns the updated item.

Throws if the item does not exist.

### `delete(id)`

Deletes an item by ID.

Returns:

```text
true  item existed and was deleted
false item did not exist
```

### `is_empty()`

Returns `true` when the queue has no items.

## Complexity

The in-memory data structure complexity is:

| Operation | Time | Notes |
| --- | ---: | --- |
| `insert` | `O(log n)` | Insert into both heaps |
| `extract_min` | `O(log n)` | Remove root from min heap and same ID from max heap |
| `extract_max` | `O(log n)` | Remove root from max heap and same ID from min heap |
| `peek` | `O(1)` | Read `minHeap[0]` |
| `update` | `O(log n)` | Locate by map, repair both heaps |
| `delete` | `O(log n)` | Locate by map, remove from both heaps |
| `is_empty` | `O(1)` | Check item count |

Space complexity is `O(n)`.

Because this implementation persists the full JSON file after each mutation, durable mutating operations also include `O(n)` file serialization/write cost.

## Edge Cases

Handled cases include:

- Empty queue extraction
- Empty queue peek
- Invalid priority
- `NaN`
- `Infinity`
- Duplicate IDs
- Missing item during update
- Missing item during delete
- Equal-priority FIFO behavior
- Invalid persistence file
- Missing persistence file
- Circular or non-JSON-serializable values
- Index-map consistency after updates and deletes

## Setup

Requires Node.js. No third-party dependencies are needed.

From this project directory, run:

```bash
node test.js
```

Or run the npm test script:

```bash
npm test
```

On Windows PowerShell, if `npm test` is blocked by script execution policy, use:

```bash
npm.cmd test
```

## Example

```js
const PersistentPriorityQueue = require("./module");

const queue = new PersistentPriorityQueue({
  filePath: "./queue-data.json"
});

const backupId = queue.insert(10, "Nightly backup");
queue.insert(1, "Payment failure alert");
queue.insert(5, "Generate report");

console.log(queue.peek());

queue.update(backupId, 2);

console.log(queue.extract_min());
console.log(queue.extract_max());
```

## Design Trade-Offs

This design favors predictable heap operations and interview clarity. The main cost is maintaining two heaps and two index maps, which makes swaps and removals more delicate.

File persistence is simple and dependency-free, but it is not suitable for high-concurrency distributed systems. Rewriting the whole JSON file also becomes expensive for very large queues.

## PostgreSQL Redesign

For a real distributed queue, PostgreSQL may be preferable.

Conceptual table:

```text
priority_queue_items
--------------------
id          primary key
priority    numeric not null
value       jsonb
sequence    bigint not null
created_at  timestamp
updated_at  timestamp
```

Useful indexes:

```sql
CREATE INDEX ON priority_queue_items (priority ASC, sequence ASC);
CREATE INDEX ON priority_queue_items (priority DESC, sequence ASC);
```

Workers could claim jobs safely with transactions and row locks:

```sql
SELECT *
FROM priority_queue_items
ORDER BY priority ASC, sequence ASC
FOR UPDATE SKIP LOCKED
LIMIT 1;
```

PostgreSQL gives stronger durability, better concurrency, crash recovery, indexing, and multi-process safety.

## Limitations

- Values must be JSON-serializable.
- Multiple processes writing the same file are not safe.
- Full-file persistence is not ideal for millions of items.
- This is a local embedded queue, not a distributed job system.

## Real-World Uses

Priority queues are useful for:

- CPU and job scheduling
- Background workers
- Customer support ticket prioritization
- Hospital triage
- Network packet scheduling
- Event processing
- Dijkstra's algorithm
- A* search
- Prim's algorithm

## Interview Notes

A priority queue removes items by priority instead of insertion order. A binary heap is useful because it keeps the highest-priority item at the root while allowing insertion and extraction in `O(log n)`.

This implementation uses two heaps because the assignment requires efficient access to both ends: minimum and maximum. Index maps are necessary because update and delete need to locate arbitrary heap positions in `O(1)` before repairing the heap in `O(log n)`.
