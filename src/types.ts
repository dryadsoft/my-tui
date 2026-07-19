export interface ProjectRoot {
  path: string;
  label: string;
}

export interface AppConfig {
  version: 1;
  roots: ProjectRoot[];
}

export interface Project {
  name: string;
  path: string;
  rootLabel: string;
  rootPath: string;
}
