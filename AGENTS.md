# Repository Guidelines

## Project Structure & Module Organization

Source code lives in `src/` and is compiled to the ignored `dist/` directory. `src/cli.ts` is the executable entry point, while `commands.ts` handles CLI routing. The project-selection UI is in `app.tsx` and `selector.tsx`; multi-select registration is implemented by `project-manager.tsx`, `project-manager-runner.tsx`, and `browser.ts`. Configuration, discovery, shell integration, and shared types have dedicated modules.

Tests live in `tests/` and generally mirror source module names, such as `src/browser.ts` and `tests/browser.test.ts`. There is no separate asset directory.

## Build, Test, and Development Commands

- `npm install`: install the locked dependencies. Node.js 22 or newer is required.
- `npm run typecheck`: type-check production and test TypeScript configurations.
- `npm test`: run the Vitest suite once.
- `npm run build`: compile ESM output and declarations into `dist/`.
- `npm run check`: run type-checking, tests, and the production build in sequence.
- `npm link`: expose the local `my-tui` binary for manual iTerm2/zsh testing.

Run `npm run check` before submitting changes. For interactive changes, also verify `my-tui projects add` and `pj` in a real TTY.

## Coding Style & Naming Conventions

Use strict TypeScript and React/Ink functional components. Follow the existing style: two-space indentation, single quotes, semicolons, named exports, and `camelCase` functions or variables. Use `PascalCase` for components and interfaces, and kebab-case filenames only for multiword modules, for example `project-manager-runner.tsx`.

No formatter or linter is configured. Keep changes consistent with surrounding code and rely on `npm run typecheck` plus `git diff --check`.

## Testing Guidelines

Use Vitest and `ink-testing-library`. Name tests `*.test.ts` or `*.test.tsx`. Cover keyboard input, cancellation, error paths, configuration migration, and stdout/stderr behavior. There is no numeric coverage threshold; new behavior must have focused regression tests.

## Commit & Pull Request Guidelines

Use Conventional Commit messages matching current history, such as `feat(projects): add multi-select TUI registration`. Keep each commit independently testable. Pull requests should explain user-visible behavior, list verification commands, note configuration/schema changes, and include a terminal capture for TUI layout changes. Link related issues when available.

## Configuration & Safety

User configuration belongs in `${XDG_CONFIG_HOME:-~/.config}/my-tui/config.json`; never commit local configuration or credentials. Preserve the selector protocol: render TUI content to stderr and emit only the selected path to stdout so the `pj` zsh wrapper can safely change directories.
