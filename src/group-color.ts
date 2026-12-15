export const GROUP_COLORS = [
  'yellow', 'cyan', 'green', 'blue', 'magenta', 'red', 'white', 'gray', 'black', 'terminal',
] as const;

export type GroupColor = typeof GROUP_COLORS[number];
export const DEFAULT_GROUP_COLOR: GroupColor = 'yellow';

export function parseGroupColor(value: unknown): GroupColor | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const normalized = value.trim().toLowerCase();
  return GROUP_COLORS.find(color => color === normalized);
}

export function groupTitleStyle(value: string) {
  const color = parseGroupColor(value) ?? DEFAULT_GROUP_COLOR;
  return color === 'terminal' ? {} : {color};
}
