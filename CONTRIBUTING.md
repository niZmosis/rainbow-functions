# Contributing to Rainbow Functions

Thanks for helping improve **Rainbow Functions**, the VS Code extension that links function definitions and calls with colorful highlights. This guide explains how to set up the project, iterate on changes, and verify your work using the sample workspace that ships with the repo.

---

## Prerequisites

- Node.js 18+ and pnpm 8+
- VS Code with the **Extension Development** workload (VS Code itself is enough; no extra SDKs required)
- We assume macOS/Linux shell commands; adjust paths if you are on Windows.

---

## Getting the Code

```bash
git clone https://github.com/niZmosis/rainbow-functions.git
cd rainbow-functions
pnpm install
```

> Every command below is run from the repository root unless noted.

---

## Key Scripts

| Script             | When to run                                                     | What it does                                                                     |
| ------------------ | --------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `pnpm watch`       | Active development                                              | Runs TypeScript in watch mode and rebuilds the bundle with esbuild on each save. |
| `pnpm compile`     | Before packaging/publishing                                     | One-off type check followed by a production bundle.                              |
| `pnpm check-types` | When you change TypeScript types or want a fast validation pass | Executes `tsc --noEmit`.                                                         |

The watcher is the preferred workflow while iterating. Keep it running in a terminal while you edit.

---

## Launching the Extension Development Host

1. Open this folder (`rainbow-functions`) in VS Code.
2. Start the watcher (`pnpm watch`) in a terminal.
3. Press **F5** or select **Run and Debug → Run Extension**.  
   VS Code spawns a second window titled **Extension Development Host**. That window loads the freshly built extension from `dist/extension.js`.
4. If you rerun the watcher or make a change, use **Developer: Reload Window** inside the development host to load the new bundle.

---

## Using the Example Workspace

The `examples/` folder contains TypeScript files that exercise cross-file linking.

1. In the **Extension Development Host**, choose **File → Open Folder…** and select `<repo>/examples`.
2. Open `src/file1.ts` through `src/file5.ts` in separate editor columns or tabs.
   - On macOS/Linux you can split windows with `Cmd+\` / `Ctrl+\`.
   - Keeping multiple files visible demonstrates cross-editor highlighting.
3. Trigger the command **Rainbow Functions: Toggle** (available via the command palette or the editor title menu) to enable/disable decorations if needed.

---

## Configuring the Extension

All settings live under **Rainbow Functions** in VS Code’s Settings UI (`Cmd+,` / `Ctrl+,` or _Command Palette → Preferences: Open Settings_). Key options:

- **Colors** – up to 100 custom CSS color strings. Use the inline “Reset Colors” button or the command palette entry to restore defaults.
- **Border Styles** – choose from `solid`, `dashed`, `dotted`, or `none`. An inline reset button returns to the default trio.
- **Factory Reset** – the command **Rainbow Functions: Factory Reset Palette** restores both colors and border styles to their defaults.
- **Other toggles** – opacity, highlight radius/width, `Require Definition And Call`, and `Highlight Same File`.

You can also run the commands directly:

```plaintext
Rainbow Functions: Reset Colors
Rainbow Functions: Reset Border Styles
Rainbow Functions: Factory Reset Palette
```

---

## Development Tips

- **TypeScript errors**: the watcher logs them inline; fix and save to trigger another build.
- **Logging**: use `console.log` or `console.error`—they appear in the “Log (Extension Host)” output channel.
- **Performance**: keep an eye on the development host’s status bar. If highlights seem stale, run `Developer: Reload Window`.
- **Multiple editors**: closing a window automatically clears decorations thanks to the visible-editor refresh hook; this is a good regression to test when touching the overlay logic.

---

## Before You Commit

1. Ensure `pnpm compile` completes without errors.
2. Verify highlights in the development host using the example files.
3. Run the appropriate reset commands to confirm new settings behave as expected.
4. Follow semantic commit messages if you plan to open a PR (e.g., `feat: support custom palette commands`).

---

## Submitting Changes

Contributions of any size are welcome. A typical workflow looks like this:

1. **Fork the repository**
   - Click **Fork** in the top-right corner of the GitHub repo.
2. **Clone your fork**

   ```bash
   git clone https://github.com/niZmosis/rainbow-functions.git
   cd rainbow-functions
   pnpm install
   ```

3. **Create a branch**

   ```bash
   git checkout -b feature/your-feature-name
   ```

4. **Make changes and commit**

   ```bash
   git commit -m "feat: describe your change"
   ```

5. **Push and open a pull request**

   ```bash
   git push origin feature/your-feature-name
   ```

   Then visit your fork on GitHub and click **Compare & pull request**.

> Please include tests and documentation updates when applicable, and call out anything that needs special review attention in the PR description.

---

## Questions?

Open an issue or discussion in the GitHub repo, or ping @niZmosis directly. Happy highlighting! :rainbow:
