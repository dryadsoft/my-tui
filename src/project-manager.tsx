import path from 'node:path';
import {useEffect, useMemo, useRef, useState} from 'react';
import {Box, Text, useApp, useInput, useStdout} from 'ink';
import type {BrowseDirectory, ProjectEntry} from './types.js';

const CONTROL_CHARACTER_GLOBAL = /[\u0000-\u001f\u007f-\u009f]/gu;

type ManagerView = 'browse' | 'selected';

export interface ProjectManagerProps {
  initialPath: string;
  initialDirectories: BrowseDirectory[];
  initialProjects: ProjectEntry[];
  scan?: boolean;
  loadDirectories: (directoryPath: string) => Promise<BrowseDirectory[]>;
  onSave: (projects: ProjectEntry[]) => void;
  onCancel: () => void;
  onInterrupt: () => void;
}

export function ProjectManager({
  initialPath,
  initialDirectories,
  initialProjects,
  scan = false,
  loadDirectories,
  onSave,
  onCancel,
  onInterrupt,
}: ProjectManagerProps) {
  const {exit} = useApp();
  const {stdout} = useStdout();
  const [view, setView] = useState<ManagerView>('browse');
  const viewRef = useRef<ManagerView>('browse');
  const currentPathRef = useRef(initialPath);
  const [directories, setDirectories] = useState(initialDirectories);
  const directoriesRef = useRef(initialDirectories);
  const selectedProjectsRef = useRef(
    new Map(initialProjects.map(project => [project.path, project])),
  );
  const knownProjectsRef = useRef(
    new Map(initialProjects.map(project => [project.path, project])),
  );
  const initialProjectPathsRef = useRef(new Set(initialProjects.map(project => project.path)));
  const [selectionRevision, setSelectionRevision] = useState(0);
  const [query, setQuery] = useState('');
  const queryRef = useRef('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const selectedIndexRef = useRef(0);
  const [loading, setLoading] = useState(false);
  const loadingRef = useRef(false);
  const [error, setError] = useState<string>();
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const confirmRemovalRef = useRef(false);
  const navigationRequestRef = useRef(0);

  const filteredItems = useMemo(
    () => managerItems(view, directories, selectedProjectsRef.current, query),
    [directories, query, selectionRevision, view],
  );
  const safeSelectedIndex = filteredItems.length
    ? Math.min(selectedIndex, filteredItems.length - 1)
    : 0;
  const highlightedItem = loading ? undefined : filteredItems[safeSelectedIndex];
  const visibleCount = Math.max(1, (stdout.rows ?? 24) - 7);
  const startIndex = Math.min(
    Math.max(0, safeSelectedIndex - visibleCount + 1),
    Math.max(0, filteredItems.length - visibleCount),
  );
  const visibleItems = filteredItems.slice(startIndex, startIndex + visibleCount);
  const selectedCount = scan
    ? directories.filter(directory => selectedProjectsRef.current.has(directory.path)).length
    : selectedProjectsRef.current.size;
  const removalCount = countRemovals(
    initialProjectPathsRef.current,
    selectedProjectsRef.current,
  );

  useEffect(() => {
    if (selectedIndex !== safeSelectedIndex) {
      setSelectedIndex(safeSelectedIndex);
    }
    selectedIndexRef.current = safeSelectedIndex;
  }, [safeSelectedIndex, selectedIndex]);

  const resetSearchAndCursor = (nextIndex = 0) => {
    queryRef.current = '';
    selectedIndexRef.current = nextIndex;
    setQuery('');
    setSelectedIndex(nextIndex);
  };

  const navigate = async (targetPath: string, highlightPath?: string) => {
    const requestId = navigationRequestRef.current + 1;
    navigationRequestRef.current = requestId;
    loadingRef.current = true;
    setLoading(true);
    setError(undefined);

    try {
      const nextDirectories = await loadDirectories(targetPath);
      if (navigationRequestRef.current !== requestId) {
        return;
      }
      const nextIndex = highlightPath
        ? Math.max(0, nextDirectories.findIndex(directory => directory.path === highlightPath))
        : 0;
      currentPathRef.current = targetPath;
      directoriesRef.current = nextDirectories;
      viewRef.current = 'browse';
      setDirectories(nextDirectories);
      setView('browse');
      resetSearchAndCursor(nextIndex);
    } catch (navigationError) {
      if (navigationRequestRef.current === requestId) {
        setError(errorMessage(navigationError));
      }
    } finally {
      if (navigationRequestRef.current === requestId) {
        loadingRef.current = false;
        setLoading(false);
      }
    }
  };

  const saveAndExit = () => {
    onSave([...selectedProjectsRef.current.values()]);
    exit();
  };

  const activateItem = (item: BrowseDirectory | undefined) => {
    if (scan || !item) {
      return;
    }
    if (viewRef.current === 'browse') {
      void navigate(item.path);
      return;
    }
    void navigate(path.dirname(item.path), item.path);
  };

  const setItemsChecked = (items: BrowseDirectory[], checked: boolean) => {
    const nextSelected = new Map(selectedProjectsRef.current);
    for (const item of items) {
      if (checked) {
        nextSelected.set(
          item.path,
          knownProjectsRef.current.get(item.path) ?? {path: item.path, label: item.name},
        );
      } else {
        nextSelected.delete(item.path);
      }
    }
    selectedProjectsRef.current = nextSelected;
    setSelectionRevision(revision => revision + 1);
  };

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
    if (confirmRemovalRef.current) {
      if (input.toLocaleLowerCase() === 'y') {
        saveAndExit();
      } else if (input.toLocaleLowerCase() === 'n') {
        confirmRemovalRef.current = false;
        setConfirmRemoval(false);
      }
      return;
    }
    if (key.ctrl && input === 's') {
      const removals = countRemovals(
        initialProjectPathsRef.current,
        selectedProjectsRef.current,
      );
      if (removals > 0) {
        confirmRemovalRef.current = true;
        setConfirmRemoval(true);
      } else {
        saveAndExit();
      }
      return;
    }
    if (loadingRef.current) {
      return;
    }
    if (key.ctrl && (input === 'a' || input === 'd')) {
      setItemsChecked(currentItems(queryRef.current), input === 'a');
      return;
    }
    if (key.tab && !scan) {
      const nextView: ManagerView = viewRef.current === 'browse' ? 'selected' : 'browse';
      viewRef.current = nextView;
      setView(nextView);
      setError(undefined);
      resetSearchAndCursor();
      return;
    }
    if (key.leftArrow && !scan && viewRef.current === 'browse') {
      const parentPath = path.dirname(currentPathRef.current);
      if (parentPath !== currentPathRef.current) {
        void navigate(parentPath, currentPathRef.current);
      }
      return;
    }

    const inlineReturnIndex = input.search(/[\r\n]/u);
    if (inlineReturnIndex >= 0) {
      const appendedText = input
        .slice(0, inlineReturnIndex)
        .replace(CONTROL_CHARACTER_GLOBAL, '');
      const nextQuery = queryRef.current + appendedText;
      queryRef.current = nextQuery;
      setQuery(nextQuery);
      activateItem(currentItems(nextQuery)[selectedIndexRef.current]);
      return;
    }
    if (key.return) {
      activateItem(currentItems(queryRef.current)[selectedIndexRef.current]);
      return;
    }
    if (key.upArrow) {
      const nextIndex = Math.max(0, selectedIndexRef.current - 1);
      selectedIndexRef.current = nextIndex;
      setSelectedIndex(nextIndex);
      return;
    }
    if (key.downArrow) {
      const items = currentItems(queryRef.current);
      const nextIndex = Math.min(
        Math.max(0, items.length - 1),
        selectedIndexRef.current + 1,
      );
      selectedIndexRef.current = nextIndex;
      setSelectedIndex(nextIndex);
      return;
    }
    if (input === ' ') {
      const item = currentItems(queryRef.current)[selectedIndexRef.current];
      if (!item) {
        return;
      }
      setItemsChecked([item], !selectedProjectsRef.current.has(item.path));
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

  function currentItems(currentQuery: string): BrowseDirectory[] {
    return managerItems(
      viewRef.current,
      directoriesRef.current,
      selectedProjectsRef.current,
      currentQuery,
    );
  }

  return (
    <Box flexDirection="column">
      <Text bold>
        {scan ? 'Discover Projects' : `Register Projects · ${view === 'browse' ? 'Browse' : 'Selected'}`}
        <Text dimColor> ({scan ? `${directories.length} results, ` : ''}{selectedCount} selected)</Text>
      </Text>
      {view === 'selected' ? (
        <Text wrap="truncate-end">
          Review: <Text color="cyan">All selected projects</Text>
        </Text>
      ) : null}
      <Text>
        Search: <Text color="cyan">{query || 'Type to filter'}</Text>
        {query ? <Text dimColor> ({filteredItems.length} {filteredItems.length === 1 ? 'match' : 'matches'})</Text> : null}
      </Text>
      {error ? <Text color="red">{sanitize(error)}</Text> : null}
      {loading ? <Text color="yellow">Loading…</Text> : visibleItems.length ? (
        visibleItems.map((item, offset) => {
          const index = startIndex + offset;
          const highlighted = index === safeSelectedIndex;
          const checked = selectedProjectsRef.current.has(item.path);
          return (
            <Text
              key={item.path}
              wrap="truncate-end"
              {...(highlighted ? {color: 'cyan' as const} : {})}
              bold={highlighted}
            >
              {highlighted ? '›' : ' '} {checked ? '[x]' : '[ ]'} {sanitize(item.name)}
              {scan && item.kind ? <Text dimColor> · {sanitize(item.kind)}</Text> : null}
            </Text>
          );
        })
      ) : (
        <Text color="yellow">
          {scan ? 'No matching projects.' : view === 'browse' ? 'No folders found.' : 'No projects selected.'}
        </Text>
      )}
      {highlightedItem ? (
        <Box height={1} overflow="hidden">
          <Box flexShrink={0} marginRight={1}>
            <Text dimColor>Path:</Text>
          </Box>
          <Text dimColor wrap="truncate-start">{sanitize(highlightedItem.path)}</Text>
        </Box>
      ) : null}
      {confirmRemoval ? (
        <Text color="yellow" bold>Remove {removalCount} project(s)? Press y to save, n to return.</Text>
      ) : (
        <Text dimColor>
          Space Toggle · Ctrl+A All · Ctrl+D Clear
          {scan ? '' : ' · Enter Open · Left Parent · Tab Review'}
          {' · Ctrl+S Save · Esc Cancel'}
        </Text>
      )}
    </Box>
  );
}

export function managerItems(
  view: ManagerView,
  directories: BrowseDirectory[],
  selectedProjects: Map<string, ProjectEntry>,
  query: string,
): BrowseDirectory[] {
  const items = view === 'browse'
    ? directories
    : [...selectedProjects.values()].map(project => ({
        name: project.label,
        path: project.path,
      }));
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) {
    return items;
  }
  return items.filter(item =>
    `${item.name}\n${item.path}`.toLocaleLowerCase().includes(normalizedQuery),
  );
}

function countRemovals(
  initialProjectPaths: Set<string>,
  selectedProjects: Map<string, ProjectEntry>,
): number {
  return [...initialProjectPaths].filter(projectPath => !selectedProjects.has(projectPath)).length;
}

function sanitize(value: string): string {
  return value.replace(CONTROL_CHARACTER_GLOBAL, '�');
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
