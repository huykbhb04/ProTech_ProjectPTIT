import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categoryIdsUnder, resolveQuickCategoryTabs } from './quickCategories.js';

const tree = [
    { category_id: 1, children: [{ category_id: 7 }, { category_id: 15 }] },
    { category_id: 2, children: [{ category_id: 8 }] },
    { category_id: 3 },
];

test('a parent category covers its sub-categories', () => {
    assert.deepEqual([...categoryIdsUnder(tree, '1')], [1, 7, 15]);
});

test('a sub-category covers only itself', () => {
    assert.deepEqual([...categoryIdsUnder(tree, '8')], [8]);
});

test('an id missing from the tree still matches itself', () => {
    assert.deepEqual([...categoryIdsUnder([], '3')], [3]);
});

test('a sub-category with its own tab is left out of its parent', () => {
    const apartments = [{ category_id: 2, slug: 'can-ho', children: [{ category_id: 8, slug: 'chung-cu-mini' }, { category_id: 12, slug: 'can-ho-dich-vu' }] }];
    assert.deepEqual([...categoryIdsUnder(apartments, '2')], [2, 12]);
    assert.deepEqual([...categoryIdsUnder(apartments, '8')], [8]);
});

test('shared rooms has no quick tab', () => {
    const names = resolveQuickCategoryTabs([
        { category_id: 1, slug: 'phong-tro', name: 'Phòng trọ' },
        { category_id: 5, slug: 'o-ghep', name: 'Ở ghép' },
    ]).map(tab => tab.name);
    assert.deepEqual(names, ['Phòng trọ']);
});
