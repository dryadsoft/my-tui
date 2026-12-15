import type {Project} from './types.js';

const graphemes = new Intl.Segmenter(undefined, {granularity: 'grapheme'});

export function filterProjects(projects: Project[], query: string): Project[] {
  const normalizedQuery = normalizeQuery(query);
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

export function matchParts(value: string, query: string): {text: string; matched: boolean}[] {
  const term = normalizeQuery(query);
  if (!term) {
    return [{text: value, matched: false}];
  }

  const name = value.toLocaleLowerCase();
  const matchedOffsets = new Uint8Array(name.length);
  const start = name.indexOf(term);
  if (start !== -1) {
    matchedOffsets.fill(1, start, start + term.length);
  } else if (!matchesSubsequence(name, term, (index, length) => {
    matchedOffsets.fill(1, index, index + length);
  })) {
    return [{text: value, matched: false}];
  }

  const parts: {text: string; matched: boolean}[] = [];
  let offset = 0;
  for (const {segment} of graphemes.segment(value)) {
    // Case conversion can expand a grapheme, so track offsets in the lowercase string.
    const end = offset + segment.toLocaleLowerCase().length;
    const matched = matchedOffsets.subarray(offset, end).includes(1);
    const previous = parts.at(-1);
    if (previous?.matched === matched) {
      previous.text += segment;
    } else {
      parts.push({text: segment, matched});
    }
    offset = end;
  }
  return parts;
}

function normalizeQuery(query: string): string {
  return query.trim().toLocaleLowerCase();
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

function matchesSubsequence(
  name: string,
  query: string,
  onMatch?: (index: number, length: number) => void,
): boolean {
  let offset = 0;
  for (const character of query) {
    const index = name.indexOf(character, offset);
    if (index === -1) {
      return false;
    }
    onMatch?.(index, character.length);
    offset = index + character.length;
  }
  return true;
}
