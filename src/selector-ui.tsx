import type {ReactNode} from 'react';
import {Box, Text} from 'ink';
import {
  DEFAULT_GROUP_COLOR, GROUP_COLORS, groupTitleStyle, parseGroupColor, type GroupColor,
} from './group-color.js';
import {groupChoices, type Editor, type RenameEditor} from './project-editor.js';
import type {ProjectGroup} from './project-groups.js';
import {matchParts} from './search.js';
import type {Project} from './types.js';

export function sanitize(value: string, replacement = '�'): string {
  return value.replace(/[\u0000-\u001f\u007f-\u009f]/gu, replacement);
}

export function groupTitle(group: ProjectGroup): string {
  const name = group.name ? `# ${sanitize(group.name)}` : 'Ungrouped';
  return `${name} (${group.count})`;
}

interface SearchBarProps {
  query: string;
  count: number;
  total: number;
  marked: number;
  group: string;
  columns: number;
  framed: boolean;
}

export function SearchBar({query, count, total, marked, group, columns, framed}: SearchBarProps) {
  const counter = `${count}/${total}`;
  // Leave space for the end of the query and its cursor before adding secondary counts.
  const room = columns - (framed ? 4 : 0) - counter.length - 6;
  const prompt = room >= 9 + (marked ? 4 : 0) ? 'Search › ' : '› ';
  const available = room - prompt.length;
  const markCount = `${marked} marked`;
  const marks = marked ? (available >= markCount.length + 2 ? markCount : `+${marked}`) : '';
  const showGroup = group && available >= group.length + 2 + (marks ? marks.length + 2 : 0);
  return (
    <Box
      borderStyle={framed ? 'round' : undefined}
      borderColor="gray"
      paddingX={framed ? 1 : 0}
      height={framed ? 3 : 1}
      overflow="hidden"
    >
      <Box flexShrink={0}>
        <Text bold color="blueBright">{prompt}</Text>
      </Box>
      <Box flexGrow={1} marginRight={1}>
        <Text wrap="truncate-start">{sanitize(query)}<Text color="blueBright">▏</Text></Text>
      </Box>
      <Box flexShrink={0} columnGap={2}>
        {marks && available >= marks.length + 2 ? <Text color="yellow">{marks}</Text> : null}
        {showGroup ? <Text dimColor>{group}</Text> : null}
        <Text color="yellow">{counter}</Text>
      </Box>
    </Box>
  );
}

export function ProjectFrame({columns, height, framed, children}: {
  columns: number;
  height: number;
  framed: boolean;
  children: ReactNode;
}) {
  if (!framed) {
    return <Box flexDirection="column" height={height}>{children}</Box>;
  }
  const title = ' Projects ';
  const rule = columns - title.length - 2;
  return (
    <Box flexDirection="column">
      <Text color="cyan">
        ╭{'─'.repeat(Math.floor(rule / 2))}{title}{'─'.repeat(Math.ceil(rule / 2))}╮
      </Text>
      <Box
        flexDirection="column"
        borderStyle="round"
        borderTop={false}
        borderColor="cyan"
        paddingX={1}
        height={height + 1}
      >
        {children}
      </Box>
    </Box>
  );
}

export function Choice({selected, label, query = '', prefix = '', indent = 0}: {
  selected: boolean;
  label: string;
  query?: string;
  prefix?: ReactNode;
  indent?: number;
}) {
  const background = process.env.FORCE_COLOR === '1' ? 'blue' : '#303b4b';
  return (
    <Box height={1} paddingLeft={indent} backgroundColor={selected ? background : undefined}>
      <Text wrap="truncate-end" bold={selected} {...(selected ? {color: 'whiteBright'} : {})}>
        {selected ? <Text color="yellow">› </Text> : '  '}{prefix}
        {matchParts(sanitize(label), query).map(({text, matched}, index) =>
          matched ? <Text key={index} color="yellow" bold>{text}</Text> : text,
        )}
      </Text>
    </Box>
  );
}

export function ProjectPath({project}: {project: Project | undefined}) {
  return (
    <Box height={1} overflow="hidden">
      <Box flexShrink={0} marginRight={1}><Text color="cyan">Path:</Text></Box>
      <Text wrap="truncate-start">{project ? sanitize(project.path) : '—'}</Text>
    </Box>
  );
}

export function ColorSettings({index, current, preview, rows, columns, framed, saving, error}: {
  index: number;
  current: GroupColor;
  preview: string;
  rows: number;
  columns: number;
  framed: boolean;
  saving: boolean;
  error: string;
}) {
  const color = GROUP_COLORS[index]!;
  const notice = process.env.FORCE_COLOR === '0' ? 'Terminal colors disabled'
    : parseGroupColor(process.env.PJ_GROUP_COLOR) ? 'PJ_GROUP_COLOR overrides on startup' : '';
  const height = Math.max(1, rows - 4 - (framed ? 2 : 0) - Number(Boolean(error || notice)));
  const start = Math.max(0, Math.min(index - Math.floor(height / 2), GROUP_COLORS.length - height));
  return (
    <Box flexDirection="column">
      <Box
        flexDirection="column"
        borderStyle={framed ? 'round' : undefined}
        borderColor="cyan"
        paddingX={framed ? 1 : 0}
      >
        <Box>
          <Box flexGrow={1} marginRight={1}>
            <Text bold color="cyan" wrap="truncate-end">
              {columns >= 38 ? 'Settings · Group title color' : 'Group color'}
            </Text>
          </Box>
          <Text dimColor>{index + 1}/{GROUP_COLORS.length}</Text>
        </Box>
        <Text wrap="truncate-end">
          {columns >= 30 ? <Text dimColor>Preview  </Text> : null}
          <Text bold {...groupTitleStyle(color)}>{preview}</Text>
        </Text>
        {GROUP_COLORS.slice(start, start + height).map(option => {
          const name = option === 'terminal' ? 'Terminal text' : option[0]!.toUpperCase() + option.slice(1);
          const label = option === DEFAULT_GROUP_COLOR && columns >= 26 ? `${name} (default)` : name;
          return (
            <Choice
              key={option}
              selected={option === color}
              prefix={<Text {...groupTitleStyle(option)}>■ </Text>}
              label={option === current ? `${label} ✓` : label}
            />
          );
        })}
      </Box>
      {error || notice ? <Text color={error ? 'red' : 'yellow'} wrap="truncate-end">{sanitize(error || notice)}</Text> : null}
      <Text dimColor wrap="truncate-end">
        {saving ? 'Saving…' : columns >= 34 ? '↑↓ Preview · Enter Save · Esc Back' : '↑↓ Color  ↵ Save  Esc'}
      </Text>
    </Box>
  );
}

export function EditView({editor, rows, framed, saving, error}: {
  editor: Editor;
  rows: number;
  framed: boolean;
  saving: boolean;
  error: string;
}) {
  const height = Math.max(1, rows - 4 - (framed ? 2 : 0) - Number(Boolean(error)));
  const start = editor.type === 'rename' ? 0 : Math.max(0, editor.index - height + 1);
  const current = editor.type === 'order' ? editor.members[editor.index] : undefined;
  return (
    <Box flexDirection="column">
      <Box
        flexDirection="column"
        borderStyle={framed ? 'round' : undefined}
        borderColor="cyan"
        paddingX={framed ? 1 : 0}
      >
        {editor.type === 'rename' ? (
          <RenameField editor={editor} />
        ) : editor.type === 'group' ? (
          <>
            <Text bold color="cyan" wrap="truncate-end">
              Set group · {editor.targets.length === 1
                ? sanitize(editor.targets[0]!.name) : `${editor.targets.length} marked projects`}
            </Text>
            <Box>
              <Box flexShrink={0}><Text color="blueBright" bold>Name: </Text></Box>
              <Text wrap="truncate-start">
                {editor.text ? sanitize(editor.text) : <Text dimColor>Type to create or filter</Text>}
              </Text>
            </Box>
            {groupChoices(editor).slice(start, start + height).map((group, offset) => (
              <Choice
                key={start + offset}
                selected={editor.index === start + offset}
                label={group === undefined ? 'Ungrouped' : editor.names.includes(group)
                  ? `# ${group}` : `+ Create "${group}"`}
                query={editor.text}
              />
            ))}
          </>
        ) : (
          <>
            <Text bold color="cyan" wrap="truncate-end">
              Reorder ({editor.index + 1}/{editor.members.length}) · {sanitize(current?.group ?? 'Ungrouped')}
            </Text>
            {editor.members.slice(start, start + height).map((project, offset) => (
              <Choice key={project.path} selected={editor.index === start + offset} label={project.name} />
            ))}
          </>
        )}
      </Box>
      {current ? <ProjectPath project={current} /> : null}
      {error ? <Text color="red" wrap="truncate-end">{sanitize(error)}</Text> : null}
      {editor.type === 'rename' ? <Text dimColor wrap="truncate-end">Type to replace · ←→ Edit · Ctrl+U Clear</Text> : null}
      <Text dimColor wrap="truncate-end">
        {saving ? 'Saving…' : editor.type === 'rename' ? 'Enter Save · Esc Back'
          : `↑↓ ${editor.type === 'group' ? 'Choose' : 'Move'} · Enter Save · Esc Back`}
      </Text>
    </Box>
  );
}

function RenameField({editor}: {editor: RenameEditor}) {
  const name = [...sanitize(editor.text)];
  const cursor = editor.cursor;
  return (
    <>
      <Text bold color="cyan" wrap="truncate-end">Rename group · # {sanitize(editor.previousName)}</Text>
      <Text>
        <Text color="blueBright" bold>New name: </Text>
        {cursor === undefined ? <Text inverse>{name.join('')}</Text> : (
          <>
            {name.slice(0, cursor).join('')}
            <Text inverse>{name[cursor] ?? ' '}</Text>
            {name.slice(cursor + 1).join('')}
          </>
        )}
      </Text>
    </>
  );
}
