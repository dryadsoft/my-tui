import type {Project} from './types.js';

export type ProjectEdit =
  | {type: 'group'; paths: string[]; group: string | undefined}
  | {type: 'rename'; previousName: string; newName: string}
  | {type: 'order'; paths: string[]};

interface GroupEditor {
  type: 'group';
  targets: Project[];
  names: string[];
  text: string;
  index: number;
}

interface OrderEditor {
  type: 'order';
  members: Project[];
  index: number;
}

export interface RenameEditor {
  type: 'rename';
  previousName: string;
  text: string;
  // The entire name is selected until typing or moving the cursor.
  cursor?: number;
}

export type Editor = GroupEditor | OrderEditor | RenameEditor;

export function editGroup(projects: Project[], targets: Project[]): GroupEditor {
  const names = [...new Set(projects.flatMap(project => project.group ? [project.group] : []))];
  const current = targets[0]?.group;
  const currentIndex = current === undefined ? names.length : names.indexOf(current);
  const index = targets.every(project => project.group === current) ? currentIndex : 0;
  return {type: 'group', targets, names, text: '', index};
}

export function groupChoices(editor: GroupEditor): (string | undefined)[] {
  const name = editor.text.trim();
  if (!name) {
    return [...editor.names, undefined];
  }
  const query = name.toLocaleLowerCase();
  return [name, ...editor.names.filter(group =>
    group !== name && group.toLocaleLowerCase().includes(query),
  )];
}

export function editOrder(projects: Project[], selected: Project): OrderEditor {
  const members = projects.filter(project => project.group === selected.group);
  return {type: 'order', members, index: members.indexOf(selected)};
}

export function moveEditor(editor: GroupEditor | OrderEditor, direction: number): Editor {
  const index = editor.index + direction;
  const count = editor.type === 'group' ? groupChoices(editor).length : editor.members.length;
  if (index < 0 || index >= count) {
    return editor;
  }
  if (editor.type === 'group') {
    return {...editor, index};
  }

  const members = [...editor.members];
  [members[index], members[editor.index]] = [members[editor.index]!, members[index]!];
  return {...editor, members, index};
}

export function projectEdit(editor: Editor): ProjectEdit {
  if (editor.type === 'rename') {
    return {type: 'rename', previousName: editor.previousName, newName: editor.text.trim()};
  }
  if (editor.type === 'order') {
    return {type: 'order', paths: editor.members.map(project => project.path)};
  }
  return {
    type: 'group',
    paths: editor.targets.map(project => project.path),
    group: groupChoices(editor)[editor.index],
  };
}
