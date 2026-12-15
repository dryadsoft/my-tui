import {filterProjects} from './search.js';
import type {Project} from './types.js';

export interface ProjectGroup {
  name: string | undefined;
  index: number;
  start: number;
  count: number;
}

interface ProjectItem {
  project: Project;
  index: number;
  group: ProjectGroup;
}

export interface ProjectList {
  items: ProjectItem[];
  groups: ProjectGroup[];
}

// The input is in visit order. Keep it for ties and for projects without a saved position.
export function orderProjects(projects: Project[]): Project[] {
  return projects.toSorted((left, right) => {
    if (left.group !== right.group) {
      if (left.group === undefined) {
        return 1;
      }
      if (right.group === undefined) {
        return -1;
      }
      return left.group.localeCompare(right.group, undefined, {numeric: true}) ||
        (left.group < right.group ? -1 : 1);
    }
    return left.order === right.order ? 0 : (left.order ?? Infinity) - (right.order ?? Infinity);
  });
}

export function projectList(ordered: Project[], query: string): ProjectList {
  // Group after ranking so the strongest match stays at the cursor.
  const byGroup = new Map<string | undefined, Project[]>();
  for (const project of filterProjects(ordered, query)) {
    const members = byGroup.get(project.group);
    if (members) {
      members.push(project);
    } else {
      byGroup.set(project.group, [project]);
    }
  }

  const groups: ProjectGroup[] = [];
  const items: ProjectItem[] = [];
  for (const [name, members] of byGroup) {
    const group = {name, index: groups.length, start: items.length, count: members.length};
    groups.push(group);
    for (const project of members) {
      items.push({project, index: items.length, group});
    }
  }
  return {items, groups};
}

export function visibleItems(list: ProjectList, index: number, height: number): ProjectItem[] {
  const selected = list.items[index];
  if (!selected || height < 2) {
    return selected ? [selected] : [];
  }

  // Each group adds one non-selectable row. Reserve the top row for a heading
  // even when scrolling through the middle of a long group.
  const selectedRow = index + selected.group.index + 1;
  const lastStart = list.items.length + list.groups.length - height;
  const start = Math.max(0, Math.min(selectedRow - Math.floor(height / 2), lastStart));
  return list.items.filter(item => {
    const row = item.index + item.group.index + 1;
    return row > start && row < start + height;
  });
}
