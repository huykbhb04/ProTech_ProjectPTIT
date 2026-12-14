// Quick category tabs (used in the tenant site header/nav) are matched by
// `slug`, not by `category_id`. Category IDs are auto-increment and depend
// on insert order/DB state — hardcoding them meant these tabs could silently
// filter to 0 results (or the wrong category) on any database that wasn't
// seeded in the exact same order. Slugs are stable business keys set
// deliberately when a category is created.
export const QUICK_CATEGORY_SLUGS = [
    { slug: 'phong-tro', fallbackName: 'Phòng trọ' },
    { slug: 'nha-nguyen-can', fallbackName: 'Nhà nguyên căn' },
    { slug: 'can-ho', fallbackName: 'Căn hộ chung cư' },
    { slug: 'chung-cu-mini', fallbackName: 'Căn hộ mini' },
];

export const findCategoryBySlug = (cats, slug) => {
    for (const cat of cats || []) {
        if (cat.slug === slug) return cat;
        if (cat.children?.length) {
            const found = findCategoryBySlug(cat.children, slug);
            if (found) return found;
        }
    }
    return null;
};

// Resolves QUICK_CATEGORY_SLUGS against the real categories loaded from the
// API. A slug with no match in the current database is dropped instead of
// rendering a tab that would silently filter to an empty/wrong result set.
export const resolveQuickCategoryTabs = (categories) => {
    return QUICK_CATEGORY_SLUGS
        .map(({ slug, fallbackName }) => {
            const match = findCategoryBySlug(categories, slug);
            if (!match) return null;
            return { id: String(match.category_id), name: match.name || fallbackName };
        })
        .filter(Boolean);
};

const findCategoryById = (cats, id) => {
    for (const cat of cats || []) {
        const found = String(cat.category_id) === String(id) ? cat : findCategoryById(cat.children, id);
        if (found) return found;
    }
    return null;
};

const hasOwnTab = cat => QUICK_CATEGORY_SLUGS.some(tab => tab.slug === cat.slug);

// The ids a category filter should accept: the category and what is under it,
// except sub-categories that have a tab of their own.
export const categoryIdsUnder = (categories, id) => {
    const collect = cat => [cat.category_id, ...(cat.children || []).filter(child => !hasOwnTab(child)).flatMap(collect)];
    const root = findCategoryById(categories, id);
    return new Set(root ? collect(root) : [Number(id)]);
};
