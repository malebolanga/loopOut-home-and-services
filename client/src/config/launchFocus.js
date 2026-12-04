/**
 * Focused launch geography and core marketplace categories.
 * Keeps discovery tight on Gauteng & Limpopo launch corridors and the 4 core verticals
 * (Stays & Rooms, Local Services, Transport, Food) before broadening further.
 */
export const LAUNCH_FOCUS = {
  regionLabel: 'Gauteng & Limpopo',
  corridors: ['Polokwane', 'Pretoria', 'Tembisa', 'Johannesburg', 'Mokopane'],
  heroTagline: 'Launch focus: Gauteng & Limpopo',
  heroDescription: 'Reliable stays, local services, shuttles, and food across Gauteng & Limpopo.',
};

export const CORE_CATEGORY_IDS = ['Property', 'Helper', 'Shuttle', 'Lunch'];

export const CORE_RECENT_SUBCATEGORIES = [
  { id: 'all', label: 'All Recent', emoji: '✨', desc: 'All recent core listings' },
  { id: 'property', label: 'Stays & Rooms', emoji: '🏡', desc: 'Rooms, flats & stays' },
  { id: 'service', label: 'Services', emoji: '🛠️', desc: 'Local services & pros' },
  { id: 'helper', label: 'Helpers', emoji: '🧹', desc: 'Domestic & care helpers' },
];
