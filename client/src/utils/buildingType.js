// 4 loại hình tòa nhà chính thức. `value` là mã lưu trong cột buildings.type,
// `label` là tên hiển thị cho chủ nhà.
export const BUILDING_TYPES = [
    { value: 'room', label: 'Phòng trọ' },
    { value: 'mini_apartment', label: 'Chung cư mini' },
    { value: 'apartment', label: 'Căn hộ chung cư' },
    { value: 'house', label: 'Nhà nguyên căn' },
];

const LABEL_BY_VALUE = Object.fromEntries(BUILDING_TYPES.map((t) => [t.value, t.label]));

export const getBuildingTypeLabel = (type) => LABEL_BY_VALUE[type] || 'Phòng trọ';
