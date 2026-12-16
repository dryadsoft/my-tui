import {Fragment, useMemo, useRef, useState} from 'react';
import {Box, Text, useApp, useInput, useWindowSize, type Key} from 'ink';
import {DEFAULT_GROUP_COLOR, GROUP_COLORS, groupTitleStyle, type GroupColor} from './group-color.js';
import {
  editGroup, editOrder, moveEditor, projectEdit,
  type Editor, type ProjectEdit, type RenameEditor,
} from './project-editor.js';
import {moveInGrid, orderProjects, projectList, projectRows, visibleRows, type ProjectList} from './project-groups.js';
import {
  Choice, ColorSettings, EditView, groupTitle, ProjectFrame, ProjectPath, sanitize, SearchBar,
} from './selector-ui.js';
import type {Project} from './types.js';

export {groupTitleStyle, sanitize};

export interface ProjectSelectorProps {
  projects: Project[];
  initialQuery?: string;
  groupColor?: GroupColor;
  onSaveColor?: (color: GroupColor) => Promise<void>;
  onSave?: (edit: ProjectEdit) => Promise<Project[]>;
  onSelect: (project: Project) => void;
  onCancel: () => void;
  onInterrupt: () => void;
}

type SelectorEditor = Editor | {type: 'settings'; index: number};

interface SelectorState {
  projects: Project[];
  groupColor: GroupColor;
  query: string;
  list: ProjectList;
  index: number;
  marked: Set<string>;
  editor: SelectorEditor | undefined;
  saving: boolean;
  error: string;
}

function initialState(projects: Project[], query: string, groupColor: GroupColor): SelectorState {
  const ordered = orderProjects(projects);
  return {
    projects: ordered,
    groupColor,
    query,
    list: projectList(ordered, query),
    index: 0,
    marked: new Set(),
    editor: undefined,
    saving: false,
    error: '',
  };
}

export function ProjectSelector({
  projects,
  initialQuery = '',
  groupColor = DEFAULT_GROUP_COLOR,
  onSaveColor,
  onSave,
  onSelect,
  onCancel,
  onInterrupt,
}: ProjectSelectorProps) {
  const {exit} = useApp();
  const {rows, columns} = useWindowSize();
  const [state, setState] = useState(() => initialState(projects, initialQuery, groupColor));
  const gridColumns = columns >= 120 ? 3 : columns >= 80 ? 2 : 1;
  // Keep the footer stationary when filtering.
  const fullHeight = useMemo(() => {
    const counts = new Map<string | undefined, number>();
    for (const {group} of state.projects) counts.set(group, (counts.get(group) ?? 0) + 1);
    return [...counts.values()].reduce((height, count) => height + 1 + Math.ceil(count / gridColumns), 0);
  }, [state.projects, gridColumns]);
  const grid = useMemo(() => projectRows(state.list, gridColumns), [state.list, gridColumns]);
  // A terminal can deliver several keys before React commits the next frame.
  const latest = useRef(state);

  function update(patch: Partial<SelectorState>) {
    latest.current = {...latest.current, error: '', ...patch};
    setState(latest.current);
  }

  async function save(editor: SelectorEditor) {
    if (editor.type === 'rename' && !editor.text.trim()) {
      update({error: 'Enter a group name.'});
      return;
    }
    try {
      if (editor.type === 'settings') {
        if (!onSaveColor) return;
        const color = GROUP_COLORS[editor.index]!;
        update({saving: true});
        await onSaveColor(color);
        update({groupColor: color, editor: undefined, saving: false});
        return;
      }
      if (!onSave) return;
      const {query, list, index, marked, groupColor} = latest.current;
      const path = list.items[index]?.project.path;
      update({saving: true});
      const refreshed = initialState(await onSave(projectEdit(editor)), query, groupColor);
      const position = refreshed.list.items.findIndex(item => item.project.path === path);
      update({
        ...refreshed,
        index: Math.max(0, position),
        marked: editor.type === 'group' ? refreshed.marked : marked,
      });
    } catch (error) {
      update({saving: false, error: error instanceof Error ? error.message : String(error)});
    }
  }

  useInput((input, key) => {
    // Ink leaves tabs and Enter together when they arrive in a single chunk.
    if (input.includes('\t')) {
      for (const part of input.split(/(\t)/u)) {
        if (part === '\t') {
          handleInput('', {...key, tab: true});
        } else if (part) {
          handleInput(part, key);
        }
        if (/[\r\n]/u.test(part)) {
          break;
        }
      }
      return;
    }
    handleInput(input, key);
  });

  function handleInput(input: string, key: Key) {
    const {projects, query, list, index, marked, editor, saving} = latest.current;
    if (saving) {
      return;
    }
    if (key.ctrl && input === 'c') {
      onInterrupt();
      exit();
      return;
    }
    if (key.escape) {
      if (editor) {
        update({editor: undefined});
      } else {
        onCancel();
        exit();
      }
      return;
    }

    const submit = key.return || /[\r\n]/u.test(input);
    if (editor) {
      let next = editor;
      if (editor.type === 'settings') {
        if (key.upArrow || key.downArrow) {
          const count = GROUP_COLORS.length;
          next = {...editor, index: (editor.index + (key.upArrow ? -1 : 1) + count) % count};
        }
      } else if (editor.type === 'rename') {
        next = editName(editor, input, key);
      } else if (key.upArrow || key.downArrow) {
        next = moveEditor(editor, key.upArrow ? -1 : 1);
      } else if (editor.type === 'group') {
        const text = editText(editor.text, input, key).trimStart();
        if (text !== editor.text) {
          next = {...editor, text, index: 0};
        }
      }
      if (next !== editor) {
        update({editor: next});
      }
      if (submit) {
        void save(next);
      }
      return;
    }

    if (onSaveColor && key.ctrl && input === 's') {
      update({editor: {type: 'settings', index: GROUP_COLORS.indexOf(latest.current.groupColor)}});
      return;
    }
    const selected = list.items[index];
    if (onSave && key.ctrl && input === 'n' && selected) {
      const name = selected.project.group;
      if (name === undefined) {
        update({error: 'Ungrouped · Use Ctrl+G to set a group.'});
      } else {
        update({editor: {type: 'rename', previousName: name, text: name}});
      }
      return;
    }
    if (onSave && key.ctrl && input === 'g') {
      const targets = marked.size
        ? projects.filter(project => marked.has(project.path))
        : selected ? [selected.project] : [];
      if (targets.length) {
        update({editor: editGroup(projects, targets)});
      }
      return;
    }
    if (onSave && key.ctrl && input === 'r' && selected) {
      update({editor: editOrder(projects, selected.project)});
      return;
    }
    if (onSave && selected && ((key.ctrl && input === 'x') || (!query && input === ' '))) {
      const next = new Set(marked);
      const path = selected.project.path;
      if (!next.delete(path)) {
        next.add(path);
      }
      update({marked: next});
      return;
    }
    if (key.tab || (gridColumns === 1 && (key.leftArrow || key.rightArrow))) {
      const count = list.groups.length;
      if (selected && count > 1) {
        const direction = key.leftArrow || (key.tab && key.shift) ? -1 : 1;
        const group = list.groups[(selected.group.index + direction + count) % count]!;
        update({index: group.start});
      }
      return;
    }
    if (key.upArrow || key.downArrow || key.leftArrow || key.rightArrow) {
      const currentGrid = list === state.list ? grid : projectRows(list, gridColumns);
      const dx = key.leftArrow ? -1 : key.rightArrow ? 1 : 0;
      const dy = key.upArrow ? -1 : key.downArrow ? 1 : 0;
      update({index: moveInGrid(currentGrid, index, dx, dy)});
      return;
    }

    const text = editText(query, input, key);
    if (text !== query) {
      update({query: text, list: projectList(projects, text), index: 0});
    }
    if (submit) {
      const item = latest.current.list.items[latest.current.index];
      if (item) {
        onSelect(item.project);
        exit();
      }
    }
  }

  const {list, index, query, marked, editor} = state;
  const framed = rows >= 12 && columns >= 22;
  const selected = list.items[index];
  if (editor?.type === 'settings') {
    return (
      <ColorSettings
        index={editor.index}
        current={state.groupColor}
        preview={selected ? groupTitle(selected.group) : '# Projects'}
        rows={rows}
        columns={columns}
        framed={framed}
        saving={state.saving}
        error={state.error}
      />
    );
  }
  if (editor) {
    return <EditView editor={editor} rows={rows} framed={framed} saving={state.saving} error={state.error} />;
  }

  const showNavigation = rows >= 7;
  const showEditing = Boolean(onSave) && rows >= 8;
  // Search, both borders, path, hints, and one spare line for the shell.
  const reserved = (framed ? 5 : 1) + 2 + Number(showNavigation) + Number(showEditing);
  const height = Math.max(1, Math.min(fullHeight, rows - reserved));
  return (
    <Box flexDirection="column">
      <SearchBar
        query={query}
        count={list.items.length}
        total={state.projects.length}
        marked={marked.size}
        group={selected ? `Group ${selected.group.index + 1}/${list.groups.length}` : ''}
        columns={columns}
        framed={framed}
      />
      <ProjectFrame columns={columns} height={height} framed={framed}>
        <ProjectRows
          grid={grid}
          cellWidth={Math.floor((columns - (framed ? 4 : 0)) / gridColumns)}
          index={index}
          marked={marked}
          height={height}
          groupColor={state.groupColor}
          query={query}
        />
      </ProjectFrame>
      <ProjectPath project={selected?.project} />
      {showNavigation ? (
        <Text dimColor wrap="truncate-end">
          {navigationHints(columns, Boolean(onSaveColor), gridColumns)}
        </Text>
      ) : null}
      {state.error ? <Text color="yellow" wrap="truncate-end">{sanitize(state.error)}</Text> : showEditing ? (
        <Text dimColor wrap="truncate-end">{editHints(columns, query)}</Text>
      ) : null}
    </Box>
  );
}

function navigationHints(columns: number, settings: boolean, gridColumns: number): string {
  const suffix = settings ? (columns >= 36 ? '  Ctrl+S Settings' : '  ^S Settings') : '';
  if (gridColumns > 1) return '↑↓←→ Move · Tab/Shift+Tab Group · Enter Select · Esc Cancel' + suffix;
  const available = columns - suffix.length;
  const hints = [
    '↑↓ Move · ←→ / Tab Group · Enter Select · Esc Cancel',
    '↑↓ Move  ←→/Tab Group  Enter Select  Esc Exit',
    '↑↓ Move  ←→ Group  Enter Select  Esc Exit',
    '↑↓ Move ←→ Group ↵ Go Esc Exit',
    '↑↓  ←→/Tab  Enter  Esc',
    '↑↓ ←→ ↵ Esc',
  ];
  const navigation = hints.find(hint => hint.length <= available);
  return navigation ? navigation + suffix : suffix.trim() || '↑↓ ←→ ↵ Esc';
}

function editHints(columns: number, query: string): string {
  const mark = query ? 'Ctrl+X' : 'Space';
  if (columns >= 70) {
    return `${mark} Mark · Ctrl+G Set group · Ctrl+N Rename group · Ctrl+R Reorder`;
  }
  if (columns >= 56) {
    return `${mark} Mark  Ctrl+G Group  Ctrl+N Rename  Ctrl+R Reorder`;
  }
  if (columns >= 38) {
    return `${query ? '^X' : 'Space'} Mark ^G Group ^N Rename ^R Order`;
  }
  return `${query ? '^X' : 'Space'} Mark  ^G ^N ^R`;
}

function ProjectRows({grid, cellWidth, index, marked, height, groupColor, query}: {
  query: string;
  grid: ReturnType<typeof projectRows>;
  cellWidth: number;
  index: number;
  marked: Set<string>;
  height: number;
  groupColor: GroupColor;
}) {
  if (!grid.length) {
    return <Text color="yellow" wrap="truncate-end">No matching projects.</Text>;
  }
  const visible = visibleRows(grid, index, height);
  const titleStyle = groupTitleStyle(groupColor);
  return (
    <>
      {visible.map(({items, group, start}, offset) => (
        <Fragment key={start}>
          {height > 1 && (offset === 0 || start === group.start) ? (
            <Text bold wrap="truncate-end" dimColor={index < group.start || index >= group.start + group.count} {...titleStyle}>
              {groupTitle(group)}
            </Text>
          ) : null}
          <Box height={1}>
            {items.map(({project, index: position}) => (
              <Box key={project.path} width={cellWidth} flexDirection="column">
                <Choice
                  selected={position === index}
                  label={project.name}
                  prefix={marked.size ? (marked.has(project.path) ? '[x] ' : '[ ] ') : ''}
                  query={query}
                  indent={1}
                />
              </Box>
            ))}
          </Box>
        </Fragment>
      ))}
    </>
  );
}

function editText(value: string, input: string, key: Key): string {
  if (key.backspace || key.delete) {
    return [...value].slice(0, -1).join('');
  }
  if (key.ctrl || key.meta) {
    return value;
  }
  return value + sanitize(input.split(/[\r\n]/u, 1)[0]!, '');
}

function editName(editor: RenameEditor, input: string, key: Key): RenameEditor {
  if (key.ctrl && input === 'u') {
    return {...editor, text: '', cursor: 0};
  }
  const chars = [...editor.text];
  const {cursor} = editor;
  if (key.leftArrow || key.rightArrow) {
    const position = cursor === undefined
      ? (key.leftArrow ? 0 : chars.length)
      : Math.min(chars.length, Math.max(0, cursor + (key.leftArrow ? -1 : 1)));
    return {...editor, cursor: position};
  }
  const insert = [...editText('', input, key)];
  if (!insert.length && !key.backspace && !key.delete) {
    return editor;
  }
  if (cursor === undefined) {
    return {...editor, text: insert.join(''), cursor: insert.length};
  }
  const start = key.backspace ? Math.max(0, cursor - 1) : cursor;
  const end = key.delete ? cursor + 1 : cursor;
  const text = chars.slice(0, start).join('') + insert.join('') + chars.slice(end).join('');
  return {...editor, text, cursor: start + insert.length};
}
