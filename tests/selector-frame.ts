// Keep the indentation inside each panel, ignoring only its border and right padding.
export function panelText(frame: string | undefined): string {
  return (frame ?? '').replace(/^│ (.*) │$/gmu, (_, content: string) => content.trimEnd());
}
