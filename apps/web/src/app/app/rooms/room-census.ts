export function roomCensus(rooms: { isActive: boolean; scheduleCount: number }[]): {
  total: number;
  active: number;
  inactive: number;
  scheduled: number;
} {
  return {
    total: rooms.length,
    active: rooms.filter((room) => room.isActive).length,
    inactive: rooms.filter((room) => !room.isActive).length,
    scheduled: rooms.filter((room) => room.scheduleCount > 0).length,
  };
}
