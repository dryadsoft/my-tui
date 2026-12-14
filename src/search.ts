import type {Project} from './types.js';

export function filterProjects(projects: Project[], query: string): Project[] {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) {
    return projects;
  }

  const matches: {project: Project; rank: number}[] = [];
  for (const project of projects) {
    const rank = matchRank(project, normalizedQuery);
    if (rank !== undefined) {
      matches.push({project, rank});
    }
  }
  return matches.sort((left, right) => left.rank - right.rank).map(({project}) => project);
}

function matchRank(project: Project, query: string): number | undefined {
  const name = project.name.toLocaleLowerCase();
  if (name === query) {
    return 0;
  }
  if (name.startsWith(query)) {
    return 1;
  }
  if (name.includes(query)) {
    return 2;
  }
  if (matchesSubsequence(name, query)) {
    return 3;
  }
  if (project.path.toLocaleLowerCase().includes(query)) {
    return 4;
  }
  return undefined;
}

function matchesSubsequence(name: string, query: string): boolean {
  let offset = 0;
  for (const character of query) {
    const index = name.indexOf(character, offset);
    if (index === -1) {
      return false;
    }
    offset = index + character.length;
  }
  return true;
}
