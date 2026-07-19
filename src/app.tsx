import {useEffect, useMemo, useRef, useState} from 'react';
import {Box, Text, useApp, useInput, useStdout} from 'ink';
import type {Project} from './types.js';

const CONTROL_CHARACTER_GLOBAL = /[\u0000-\u001f\u007f-\u009f]/gu;

export interface ProjectSelectorProps {
  projects: Project[];
  onSelect: (project: Project) => void;
  onCancel: () => void;
  onInterrupt: () => void;
}

export function ProjectSelector({
  projects,
  onSelect,
  onCancel,
  onInterrupt,
}: ProjectSelectorProps) {
  const {exit} = useApp();
  const {stdout} = useStdout();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const queryRef = useRef('');
  const selectedIndexRef = useRef(0);
  const filteredProjects = useMemo(() => filterProjects(projects, query), [projects, query]);
  const safeSelectedIndex = filteredProjects.length
    ? Math.min(selectedIndex, filteredProjects.length - 1)
    : 0;
  const selectedProject = filteredProjects[safeSelectedIndex];
  const visibleCount = Math.max(1, (stdout.rows ?? 24) - 5);
  const startIndex = Math.min(
    Math.max(0, safeSelectedIndex - visibleCount + 1),
    Math.max(0, filteredProjects.length - visibleCount),
  );
  const visibleProjects = filteredProjects.slice(startIndex, startIndex + visibleCount);

  useEffect(() => {
    if (selectedIndex !== safeSelectedIndex) {
      setSelectedIndex(safeSelectedIndex);
    }
    selectedIndexRef.current = safeSelectedIndex;
  }, [safeSelectedIndex, selectedIndex]);

  useInput((input, key) => {
    if (key.ctrl && input === 'c') {
      onInterrupt();
      exit();
      return;
    }
    if (key.escape) {
      onCancel();
      exit();
      return;
    }
    const inlineReturnIndex = input.search(/[\r\n]/u);
    if (inlineReturnIndex >= 0) {
      const appendedText = input
        .slice(0, inlineReturnIndex)
        .replace(CONTROL_CHARACTER_GLOBAL, '');
      const nextQuery = queryRef.current + appendedText;
      queryRef.current = nextQuery;
      const currentProjects = filterProjects(projects, nextQuery);
      const project = currentProjects[selectedIndexRef.current];
      if (project) {
        onSelect(project);
        exit();
      }
      return;
    }
    if (key.return) {
      const currentProjects = filterProjects(projects, queryRef.current);
      const project = currentProjects[selectedIndexRef.current];
      if (project) {
        onSelect(project);
        exit();
      }
      return;
    }
    if (key.upArrow) {
      const nextIndex = Math.max(0, selectedIndexRef.current - 1);
      selectedIndexRef.current = nextIndex;
      setSelectedIndex(nextIndex);
      return;
    }
    if (key.downArrow) {
      const currentProjects = filterProjects(projects, queryRef.current);
      const nextIndex = Math.min(
        Math.max(0, currentProjects.length - 1),
        selectedIndexRef.current + 1,
      );
      selectedIndexRef.current = nextIndex;
      setSelectedIndex(nextIndex);
      return;
    }
    if (key.backspace || key.delete) {
      const nextQuery = [...queryRef.current].slice(0, -1).join('');
      queryRef.current = nextQuery;
      selectedIndexRef.current = 0;
      setQuery(nextQuery);
      setSelectedIndex(0);
      return;
    }
    const printableInput = input.replace(CONTROL_CHARACTER_GLOBAL, '');
    if (printableInput && !key.ctrl && !key.meta) {
      const nextQuery = queryRef.current + printableInput;
      queryRef.current = nextQuery;
      selectedIndexRef.current = 0;
      setQuery(nextQuery);
      setSelectedIndex(0);
    }
  });

  return (
    <Box flexDirection="column">
      <Text bold>
        Projects <Text dimColor>({filteredProjects.length}/{projects.length})</Text>
      </Text>
      <Text>
        Search: <Text color="cyan">{query || 'Type to filter'}</Text>
      </Text>
      {visibleProjects.length ? (
        visibleProjects.map((project, offset) => {
          const index = startIndex + offset;
          const selected = index === safeSelectedIndex;
          return (
            <Box key={project.path} height={1} overflow="hidden">
              <Text {...(selected ? {color: 'cyan' as const} : {})} bold={selected}>
                {selected ? '›' : ' '} {sanitize(project.name)}
              </Text>
            </Box>
          );
        })
      ) : (
        <Text color="yellow">No matching projects.</Text>
      )}
      <Box height={1} overflow="hidden">
        <Text dimColor>Path: </Text>
        <Text dimColor wrap="truncate-start">
          {selectedProject ? sanitize(selectedProject.path) : '—'}
        </Text>
      </Box>
      <Text dimColor>↑↓ Move · Enter Select · Esc Cancel</Text>
    </Box>
  );
}

export function filterProjects(projects: Project[], query: string): Project[] {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) {
    return projects;
  }

  return projects.filter(project =>
    `${project.name}\n${project.path}`.toLocaleLowerCase().includes(normalizedQuery),
  );
}

export function sanitize(value: string): string {
  return value.replace(CONTROL_CHARACTER_GLOBAL, '�');
}
