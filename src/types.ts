export interface ProjectEntry {
  path: string;
  label: string;
}

export interface AppConfig {
  version: 2;
  projects: ProjectEntry[];
}

export interface Project {
  name: string;
  path: string;
}

export interface BrowseDirectory {
  name: string;
  path: string;
}

export interface ProjectSelectionDiff {
  added: number;
  removed: number;
}
