// Cách hiển thị quy định để xe của phòng (cột rooms.max_vehicles / allow_electric_vehicle).
// NULL nghĩa là chủ trọ chưa quy định.
export const maxVehiclesText = (maxVehicles) =>
  maxVehicles === null || maxVehicles === undefined || maxVehicles === '' ? null : `${maxVehicles} phương tiện`;

export const electricVehicleText = (allow) =>
  allow === null || allow === undefined || allow === '' ? null : (Number(allow) ? 'Được để xe máy điện' : 'Không được để xe máy điện');
