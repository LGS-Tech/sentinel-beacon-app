export const CASE_MAP_LEGEND = [
  { label: 'IT Support', colour: '#2563EB' },
  { label: 'Facilities', colour: '#DC2626' },
  { label: 'Engineering', colour: '#A04B0A' },
  { label: 'Injury', colour: '#16A34A' },
] as const;

export function caseMarkerColour(item: { category?: string | null; title?: string | null }) {
  const category = item.category?.trim().toLowerCase();
  const title = item.title?.trim().toLowerCase() ?? '';
  return CASE_MAP_LEGEND.find(({ label }) => {
    const key = label.toLowerCase();
    return category ? category === key : title === key || title.startsWith(key + ' ');
  })?.colour ?? '#6B7280';
}
