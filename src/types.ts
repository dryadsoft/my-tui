import type {GroupColor} from './group-color.js';

export interface ProjectEntry {
  path: string;
  label: string;
  group?: string;
  order?: number;
}

export interface AppConfig {
  version: 2;
  projects: ProjectEntry[];
  groupColor?: GroupColor;
}

export interface Project {
  name: string;
  path: string;
  group?: string;
  order?: number;
}

export interface BrowseDirectory {
  kind?: string;
  name: string;
  path: string;
}

export interface ProjectSelectionDiff {
  added: number;
  removed: number;
}
