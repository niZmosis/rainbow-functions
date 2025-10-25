import * as vscode from 'vscode'

import * as parser from '@babel/parser'
import traverse from '@babel/traverse'
import * as t from '@babel/types'

import {
  DEFAULT_BORDER_STYLES,
  DEFAULT_COLORS,
  arraysEqual,
  describeColor,
  parseColorFileContent,
  sanitizeBorderStyles,
  sanitizeColors,
} from './palette'
import type {
  BorderStyle,
  Definition,
  FunctionDecoration,
  Position,
} from './types'

export type { FunctionDecoration, Position } from './types'

// ------------------------
// Configuration
// ------------------------

/**
 * Configuration settings.
 * Set defaults in package.json.
 */
const DEFAULT_PALETTE_CAPACITY =
  DEFAULT_COLORS.length * DEFAULT_BORDER_STYLES.length

let maxFunctionNameCache: number = DEFAULT_PALETTE_CAPACITY
let highlightSameFile: boolean
let requireDefinitionAndCall: boolean
let highlightOpacity: number
let highlightBorderOpacity: number
let highlightBorderRadius: number
let highlightBorderWidth: number
let highlightApplyDelay: number
let highlightRemoveDelay: number
let hasLoadedConfiguration = false

// ------------------------
// State
// ------------------------

/** Pre-computed decoration styles derived from the active palette. */
let decorationConfigs: FunctionDecoration[] = []

/** Cache of VS Code decoration types keyed by color/style pair. */
let decorationTypes: Record<string, vscode.TextEditorDecorationType> = {}

type EditorKey = string
type ReorderItemValue = string
interface ReorderQuickPickItem extends vscode.QuickPickItem {
  value: ReorderItemValue
}

/**
 * Tracks the currently-applied decoration lines for each editor keyed by
 * decoration style identifier.
 */
const activeDecorationAssignments: Map<
  string,
  Map<EditorKey, Set<number>>
> = new Map()

/** Pending removal timers keyed by decoration style, editor, and line number. */
const pendingRemovalTimers: Map<
  string,
  Map<EditorKey, Map<number, NodeJS.Timeout>>
> = new Map()

/** Lookup cache for decoration configuration data keyed by style identifier. */
const decorationConfigByKey: Map<string, FunctionDecoration> = new Map()

/** LRU cache mapping function names to their assigned decoration. */
const functionDecorationMap: Map<string, FunctionDecoration> = new Map()

const moveUpButton: vscode.QuickInputButton = {
  iconPath: new vscode.ThemeIcon('arrow-up'),
  tooltip: vscode.l10n.t('Move up'),
}
const moveDownButton: vscode.QuickInputButton = {
  iconPath: new vscode.ThemeIcon('arrow-down'),
  tooltip: vscode.l10n.t('Move down'),
}
const doneButton: vscode.QuickInputButton = {
  iconPath: new vscode.ThemeIcon('check'),
  tooltip: vscode.l10n.t('Save order'),
}

/**
 * Builds the quick-pick items used when reordering colors or border styles.
 * @param values Current ordered list to visualize.
 * @param describeValue Optional formatter that provides human-friendly labels.
 * @returns Items wired with move up/down buttons.
 */
function createReorderItems(
  values: readonly ReorderItemValue[],
  describeValue?: (value: ReorderItemValue) => string | undefined,
): ReorderQuickPickItem[] {
  return values.map((value, index) => {
    const buttons: vscode.QuickInputButton[] = []
    if (index > 0) {
      buttons.push(moveUpButton)
    }
    if (index < values.length - 1) {
      buttons.push(moveDownButton)
    }
    const description = describeValue?.(value)
    return {
      label: value,
      description: description ?? undefined,
      detail: `#${index + 1}`,
      buttons,
      value,
    }
  })
}

/**
 * Presents an interactive quick-pick UI that allows the user to reorder a list.
 * @param values Items to reorder.
 * @param options Metadata that controls labels and messaging.
 * @returns A new order or undefined if the user aborted.
 */
async function showReorderQuickPick(
  values: readonly ReorderItemValue[],
  options: {
    title: string
    placeholder: string
    emptyMessage: string
    describeValue?: (value: ReorderItemValue) => string | undefined
  },
): Promise<ReorderItemValue[] | undefined> {
  if (values.length <= 1) {
    await vscode.window.showInformationMessage(options.emptyMessage)
    return undefined
  }

  return new Promise((resolve) => {
    const quickPick = vscode.window.createQuickPick<ReorderQuickPickItem>()
    const currentValues = [...values]
    let resolved = false

    const refresh = () => {
      quickPick.items = createReorderItems(currentValues, options.describeValue)
    }

    quickPick.title = options.title
    quickPick.placeholder = options.placeholder
    quickPick.buttons = [doneButton]
    quickPick.matchOnDescription = true
    quickPick.matchOnDetail = true
    quickPick.ignoreFocusOut = true

    refresh()

    quickPick.onDidTriggerButton((button) => {
      if (button === doneButton) {
        if (!resolved) {
          resolved = true
          resolve([...currentValues])
        }
        quickPick.hide()
      }
    })

    quickPick.onDidTriggerItemButton(({ item, button }) => {
      const index = currentValues.indexOf(item.value)
      if (index === -1) {
        return
      }
      if (button === moveUpButton && index > 0) {
        ;[currentValues[index - 1], currentValues[index]] = [
          currentValues[index],
          currentValues[index - 1],
        ]
        refresh()
      } else if (
        button === moveDownButton &&
        index < currentValues.length - 1
      ) {
        ;[currentValues[index], currentValues[index + 1]] = [
          currentValues[index + 1],
          currentValues[index],
        ]
        refresh()
      }
    })

    quickPick.onDidHide(() => {
      quickPick.dispose()
      if (!resolved) {
        resolved = true
        resolve(undefined)
      }
    })

    quickPick.show()
  })
}

/** Index used to rotate through {@link decorationConfigs}. */
let currentDecorationIndex = 0

let activeColors: string[] = [...DEFAULT_COLORS]
let activeBorderStyles: BorderStyle[] = [...DEFAULT_BORDER_STYLES]

let paletteCapacity = DEFAULT_PALETTE_CAPACITY

/**
 * Recomputes {@link decorationConfigs} for the current palette, disposing stale
 * decoration types and resetting the assignment cache.
 */
function rebuildDecorationConfigs(): number {
  clearDecorations()
  Object.values(decorationTypes).forEach((decorationType) => {
    decorationType.dispose()
  })
  decorationTypes = {}
  decorationConfigByKey.clear()
  decorationConfigs = []

  const colorsToUse =
    activeColors.length > 0 ? activeColors : [...DEFAULT_COLORS]
  const borderStylesToUse =
    activeBorderStyles.length > 0
      ? activeBorderStyles
      : [...DEFAULT_BORDER_STYLES]

  borderStylesToUse.forEach((style) => {
    colorsToUse.forEach((color) => {
      decorationConfigs.push({ color, borderStyle: style })
    })
  })

  // Ensure we always have at least one decoration configuration
  if (decorationConfigs.length === 0) {
    decorationConfigs.push({
      color: DEFAULT_COLORS[0],
      borderStyle: DEFAULT_BORDER_STYLES[0],
    })
  }

  functionDecorationMap.clear()
  currentDecorationIndex = 0
  paletteCapacity = decorationConfigs.length
  if (paletteCapacity === 0) {
    paletteCapacity = DEFAULT_PALETTE_CAPACITY
  }
  syncCacheCapacityWithPalette()
  return paletteCapacity
}

function trimFunctionDecorationCache() {
  while (functionDecorationMap.size > maxFunctionNameCache) {
    const lruKey = functionDecorationMap.keys().next().value as
      | string
      | undefined
    if (!lruKey) {
      break
    }
    functionDecorationMap.delete(lruKey)
  }
}

function syncCacheCapacityWithPalette() {
  maxFunctionNameCache = Math.max(1, paletteCapacity)
  trimFunctionDecorationCache()
}

// ------------------------
// Extension Activation
// ------------------------

/**
 * Deactivates the extension.
 */
export function deactivate() {
  clearDecorations()
}

/**
 * Activates the extension.
 * @param context The extension context.
 */
export function activate(context: vscode.ExtensionContext) {
  let isEnabled = true

  /**
   * Reads the latest user configuration and rebuilds palette state when needed.
   */
  const loadConfiguration = () => {
    const config = vscode.workspace.getConfiguration('rainbowFunctions')
    isEnabled = config.get<boolean>('enable', true)
    highlightSameFile = config.get<boolean>('highlightSameFile', true)
    requireDefinitionAndCall = config.get<boolean>(
      'requireDefinitionAndCall',
      true,
    )
    const newHighlightOpacity = config.get<number>('highlightOpacity', 0.1)
    const newHighlightBorderOpacity = config.get<number>(
      'highlightBorderOpacity',
      0.5,
    )
    const newHighlightBorderRadius = config.get<number>(
      'highlightBorderRadius',
      0,
    )
    const newHighlightBorderWidth = config.get<number>(
      'highlightBorderWidth',
      2,
    )
    const newHighlightApplyDelay = config.get<number>(
      'highlightApplyDelayMs',
      0,
    )
    const newHighlightRemoveDelay = config.get<number>(
      'highlightRemoveDelayMs',
      0,
    )

    const configuredColors = sanitizeColors(config.get<string[]>('colors'))
    const configuredBorderStyles = sanitizeBorderStyles(
      config.get<string[]>('borderStyles'),
    )

    const colorsChanged = !arraysEqual(activeColors, configuredColors)
    const borderStylesChanged = !arraysEqual(
      activeBorderStyles,
      configuredBorderStyles,
    )

    if (colorsChanged || borderStylesChanged) {
      activeColors = configuredColors
      activeBorderStyles = configuredBorderStyles
      rebuildDecorationConfigs()
    }

    if (decorationConfigs.length === 0) {
      rebuildDecorationConfigs()
    }

    syncCacheCapacityWithPalette()

    if (hasLoadedConfiguration) {
      const highlightStyleSettingsChanged =
        newHighlightOpacity !== highlightOpacity ||
        newHighlightBorderOpacity !== highlightBorderOpacity ||
        newHighlightBorderRadius !== highlightBorderRadius ||
        newHighlightBorderWidth !== highlightBorderWidth

      if (highlightStyleSettingsChanged) {
        resetDecorationTypes()
      }
    }

    highlightOpacity = newHighlightOpacity
    highlightBorderOpacity = newHighlightBorderOpacity
    highlightBorderRadius = newHighlightBorderRadius
    highlightBorderWidth = newHighlightBorderWidth
    highlightApplyDelay = Math.max(0, newHighlightApplyDelay)
    highlightRemoveDelay = Math.max(0, newHighlightRemoveDelay)
    hasLoadedConfiguration = true
  }

  loadConfiguration()

  let pendingUpdate: NodeJS.Timeout | undefined

  /**
   * Clears any scheduled overlay update.
   */
  const cancelPendingUpdate = () => {
    if (pendingUpdate) {
      clearTimeout(pendingUpdate)
      pendingUpdate = undefined
    }
  }

  /**
   * Schedules an overlay refresh, honoring the configured delay.
   * Decorations are cleared immediately when the feature is disabled.
   */
  const scheduleUpdateOverlay = () => {
    if (!isEnabled) {
      cancelPendingUpdate()
      clearDecorations()
      return
    }

    if (highlightApplyDelay <= 0) {
      cancelPendingUpdate()
      void updateOverlay()
      return
    }

    cancelPendingUpdate()
    pendingUpdate = setTimeout(() => {
      pendingUpdate = undefined
      void updateOverlay()
    }, highlightApplyDelay)
  }

  const configurationDisposable = vscode.workspace.onDidChangeConfiguration(
    (e) => {
      if (e.affectsConfiguration('rainbowFunctions')) {
        loadConfiguration()

        if (!isEnabled) {
          cancelPendingUpdate()
          clearDecorations()
        } else {
          scheduleUpdateOverlay()
        }
      }
    },
  )

  context.subscriptions.push(configurationDisposable)

  if (isEnabled) {
    void updateOverlay()
  }

  const visibleRangeDisposable =
    vscode.window.onDidChangeTextEditorVisibleRanges(scheduleUpdateOverlay)
  const activeEditorDisposable = vscode.window.onDidChangeActiveTextEditor(
    scheduleUpdateOverlay,
  )
  const visibleEditorsDisposable = vscode.window.onDidChangeVisibleTextEditors(
    () => scheduleUpdateOverlay(),
  )
  const textDocumentDisposable = vscode.workspace.onDidChangeTextDocument(
    scheduleUpdateOverlay,
  )

  context.subscriptions.push(
    visibleRangeDisposable,
    activeEditorDisposable,
    visibleEditorsDisposable,
    textDocumentDisposable,
  )

  const resetColorsDisposable = vscode.commands.registerCommand(
    'rainbowFunctions.resetColors',
    async () => {
      await vscode.workspace
        .getConfiguration('rainbowFunctions')
        .update('colors', [...DEFAULT_COLORS], true)
      vscode.window.showInformationMessage(
        vscode.l10n.t('Rainbow Functions colors reset to defaults.'),
      )
    },
  )

  const resetBorderStylesDisposable = vscode.commands.registerCommand(
    'rainbowFunctions.resetBorderStyles',
    async () => {
      await vscode.workspace
        .getConfiguration('rainbowFunctions')
        .update('borderStyles', [...DEFAULT_BORDER_STYLES], true)
      vscode.window.showInformationMessage(
        vscode.l10n.t('Rainbow Functions border styles reset to defaults.'),
      )
    },
  )

  const factoryResetDisposable = vscode.commands.registerCommand(
    'rainbowFunctions.factoryReset',
    async () => {
      const configuration =
        vscode.workspace.getConfiguration('rainbowFunctions')
      await configuration.update('colors', [...DEFAULT_COLORS], true)
      await configuration.update(
        'borderStyles',
        [...DEFAULT_BORDER_STYLES],
        true,
      )
      vscode.window.showInformationMessage(
        vscode.l10n.t(
          'Rainbow Functions palette restored to factory defaults.',
        ),
      )
    },
  )

  const importColorsDisposable = vscode.commands.registerCommand(
    'rainbowFunctions.importColors',
    async () => {
      const selection = await vscode.window.showOpenDialog({
        canSelectMany: false,
        openLabel: vscode.l10n.t('Import colors'),
        filters: {
          [vscode.l10n.t('Color lists')]: ['json', 'txt', 'csv'],
          [vscode.l10n.t('All files')]: ['*'],
        },
      })
      if (!selection || selection.length === 0) {
        return
      }

      const fileUri = selection[0]

      try {
        const content = await vscode.workspace.fs.readFile(fileUri)
        const text = Buffer.from(content).toString('utf8')
        const colors = parseColorFileContent(text)

        if (colors.length === 0) {
          vscode.window.showWarningMessage(
            vscode.l10n.t('No valid colors were found in the selected file.'),
          )
          return
        }

        await vscode.workspace
          .getConfiguration('rainbowFunctions')
          .update('colors', colors, true)
        vscode.window.showInformationMessage(
          colors.length === 1
            ? vscode.l10n.t('Imported 1 color into Rainbow Functions.')
            : vscode.l10n.t(
                'Imported {0} colors into Rainbow Functions.',
                colors.length,
              ),
        )
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        vscode.window.showErrorMessage(
          vscode.l10n.t('Failed to import colors: {0}', message),
        )
      }
    },
  )

  const reorderColorsDisposable = vscode.commands.registerCommand(
    'rainbowFunctions.reorderColors',
    async () => {
      const configuration =
        vscode.workspace.getConfiguration('rainbowFunctions')
      const currentColors = sanitizeColors(
        configuration.get<string[]>('colors'),
      )
      const reordered = await showReorderQuickPick(currentColors, {
        title: vscode.l10n.t('Reorder Rainbow Functions colors'),
        placeholder: vscode.l10n.t(
          'Use the arrow buttons to reorder colors. Choose the check icon when finished.',
        ),
        emptyMessage: vscode.l10n.t(
          'Add at least two colors before reordering the Rainbow Functions palette.',
        ),
        describeValue: describeColor,
      })
      if (!reordered) {
        return
      }
      await configuration.update('colors', reordered, true)
      vscode.window.showInformationMessage(
        vscode.l10n.t('Updated Rainbow Functions color order.'),
      )
    },
  )

  const reorderBorderStylesDisposable = vscode.commands.registerCommand(
    'rainbowFunctions.reorderBorderStyles',
    async () => {
      const configuration =
        vscode.workspace.getConfiguration('rainbowFunctions')
      const currentStyles = sanitizeBorderStyles(
        configuration.get<string[]>('borderStyles'),
      )
      const reordered = await showReorderQuickPick(currentStyles, {
        title: vscode.l10n.t('Reorder Rainbow Functions border styles'),
        placeholder: vscode.l10n.t(
          'Use the arrow buttons to reorder border styles. Choose the check icon when finished.',
        ),
        emptyMessage: vscode.l10n.t(
          'Add at least two border styles before reordering Rainbow Functions decorations.',
        ),
      })
      if (!reordered) {
        return
      }
      await configuration.update('borderStyles', reordered, true)
      vscode.window.showInformationMessage(
        vscode.l10n.t('Updated Rainbow Functions border style order.'),
      )
    },
  )

  /**
   * Toggles highlighting on/off and persists the new state to settings.
   */
  const toggleExtension = async () => {
    isEnabled = !isEnabled
    await vscode.workspace
      .getConfiguration('rainbowFunctions')
      .update('enable', isEnabled, true)
    if (isEnabled) {
      scheduleUpdateOverlay()
    } else {
      cancelPendingUpdate()
      clearDecorations()
    }
    vscode.window.showInformationMessage(
      isEnabled
        ? vscode.l10n.t('Rainbow Functions enabled')
        : vscode.l10n.t('Rainbow Functions disabled'),
    )
  }

  context.subscriptions.push(
    resetColorsDisposable,
    resetBorderStylesDisposable,
    factoryResetDisposable,
    importColorsDisposable,
    reorderColorsDisposable,
    reorderBorderStylesDisposable,
    vscode.commands.registerCommand('rainbowFunctions.toggle', toggleExtension),
    // Legacy command id kept for compatibility with pre-0.0.2 builds.
    vscode.commands.registerCommand(
      'rainbow-functions.toggle',
      toggleExtension,
    ),
  )

  /**
   * Updates the overlay decorations.
   */
  async function updateOverlay() {
    if (!isEnabled) {
      return
    }

    const editors = vscode.window.visibleTextEditors
    const functionPositions = await getFunctionPositions(editors)

    applyDecorations(functionPositions, editors)
  }
}

// ------------------------
// Function Positions
// ------------------------

/**
 * Gets function and class positions from the editors.
 * @param editors The visible text editors.
 * @returns A promise that resolves to an array of positions.
 */
async function getFunctionPositions(
  editors: readonly vscode.TextEditor[],
): Promise<Position[]> {
  const positions: Position[] = []
  const editorInfos: Array<{
    editor: vscode.TextEditor
    editorId: number
    ast: parser.ParseResult<t.File>
  }> = []

  const visibleDefinitionLookup = new Map<string, boolean>()

  editors.forEach((editor, editorId) => {
    const doc = editor.document
    const code = doc.getText()

    try {
      const ast = parser.parse(code, {
        sourceType: 'module',
        plugins: ['typescript', 'jsx'],
      })

      editorInfos.push({ editor, editorId, ast })
    } catch (error) {
      console.error(`Error parsing ${doc.fileName}: ${error}`)
    }
  })

  /**
   * Marks whether the given definition key is visible in any editor.
   * @param key Unique identifier in the form `type:name`.
   * @param isVisible Whether the definition is visible within its editor.
   */
  const updateDefinitionVisibility = (key: string, isVisible: boolean) => {
    if (visibleDefinitionLookup.get(key) === true) {
      return
    }
    visibleDefinitionLookup.set(key, isVisible)
  }

  /**
   * Records a visible definition and adds it to the list of positions.
   */
  const recordDefinition = (
    editorInfo: { editor: vscode.TextEditor; editorId: number },
    name: string | undefined,
    type: Definition['type'],
    loc: t.SourceLocation | null | undefined,
  ) => {
    if (!name || !loc) {
      return
    }

    const { editor, editorId } = editorInfo
    const line = loc.start.line
    const isLineVisible = isVisible(editor, line - 1)
    const key = `${type}:${name}`

    updateDefinitionVisibility(key, isLineVisible)

    if (!isLineVisible) {
      return
    }

    positions.push({
      fileName: editor.document.fileName,
      line,
      name,
      type: 'definition',
      editorId,
      isVisible: true,
    })
  }

  editorInfos.forEach((info) => {
    traverse(info.ast, {
      FunctionDeclaration(path) {
        recordDefinition(info, path.node.id?.name, 'function', path.node.loc)
      },
      ClassDeclaration(path) {
        recordDefinition(info, path.node.id?.name, 'class', path.node.loc)
      },
      VariableDeclarator(path) {
        if (t.isIdentifier(path.node.id) && t.isFunction(path.node.init)) {
          recordDefinition(info, path.node.id.name, 'function', path.node.loc)
        }
      },
    })
  })

  /**
   * Determines whether a visible definition exists for the given symbol.
   */
  const hasVisibleDefinition = (
    name: string,
    type: Definition['type'],
  ): boolean => {
    const key = `${type}:${name}`
    return visibleDefinitionLookup.get(key) === true
  }

  /**
   * Records a visible call, provided the Require Definition And Call predicate passes.
   */
  const recordCall = (
    editorInfo: { editor: vscode.TextEditor; editorId: number },
    name: string | undefined,
    type: Definition['type'],
    loc: t.SourceLocation | null | undefined,
  ) => {
    if (!name || !loc) {
      return
    }

    const { editor, editorId } = editorInfo
    const line = loc.start.line
    if (!isVisible(editor, line - 1)) {
      return
    }

    if (requireDefinitionAndCall && !hasVisibleDefinition(name, type)) {
      return
    }

    positions.push({
      fileName: editor.document.fileName,
      line,
      name,
      type: 'call',
      editorId,
      isVisible: true,
    })
  }

  editorInfos.forEach((info) => {
    traverse(info.ast, {
      CallExpression(path) {
        const callee = path.node.callee
        if (t.isIdentifier(callee)) {
          recordCall(info, callee.name, 'function', path.node.loc)
        }
      },
      NewExpression(path) {
        const callee = path.node.callee
        if (t.isIdentifier(callee)) {
          recordCall(info, callee.name, 'class', path.node.loc)
        }
      },
      ClassDeclaration(path) {
        const superClass = path.node.superClass
        if (superClass && t.isIdentifier(superClass)) {
          recordCall(
            info,
            superClass.name,
            'class',
            superClass.loc ?? path.node.loc,
          )
        }
      },
    })
  })

  return positions
}

/**
 * Checks if a line is visible in the editor.
 * @param editor The text editor.
 * @param line The line number (0-based).
 * @returns True if the line is visible, false otherwise.
 */
function isVisible(editor: vscode.TextEditor, line: number): boolean {
  return editor.visibleRanges.some((range) =>
    range.contains(new vscode.Position(line, 0)),
  )
}

/**
 * Applies decorations to the editors based on function and class positions.
 * @param positions The positions of functions and classes.
 * @param editors The visible text editors.
 */
function applyDecorations(
  positions: Position[],
  editors: readonly vscode.TextEditor[],
) {
  type SymbolStats = {
    occurrences: Set<string>
    hasDefinition: boolean
    hasCall: boolean
  }

  const statsByName: Map<string, SymbolStats> = new Map()

  const getOccurrenceKey = (pos: Position): string =>
    highlightSameFile ? `${pos.editorId}:${pos.line}` : `${pos.editorId}`

  positions.forEach((pos) => {
    if (!pos.isVisible) {
      return
    }

    if (!statsByName.has(pos.name)) {
      statsByName.set(pos.name, {
        occurrences: new Set(),
        hasDefinition: false,
        hasCall: false,
      })
    }

    const stats = statsByName.get(pos.name)!
    stats.occurrences.add(getOccurrenceKey(pos))
    if (pos.type === 'definition') {
      stats.hasDefinition = true
    } else if (pos.type === 'call') {
      stats.hasCall = true
    }
  })

  const functionToHighlight = new Set<string>()
  statsByName.forEach((stats, funcName) => {
    const hasMultipleOccurrences = stats.occurrences.size > 1
    const shouldHighlight = requireDefinitionAndCall
      ? hasMultipleOccurrences && stats.hasDefinition && stats.hasCall
      : hasMultipleOccurrences

    if (shouldHighlight) {
      functionToHighlight.add(funcName)
    }
  })

  functionToHighlight.forEach((funcName) => {
    if (!functionDecorationMap.has(funcName)) {
      const decoration = getNextAvailableDecoration()
      functionDecorationMap.set(funcName, decoration)
      decorationConfigByKey.set(getDecorationKey(decoration), decoration)
    } else {
      const decoration = functionDecorationMap.get(funcName)!
      functionDecorationMap.delete(funcName)
      functionDecorationMap.set(funcName, decoration)
      decorationConfigByKey.set(getDecorationKey(decoration), decoration)
    }
  })

  trimFunctionDecorationCache()

  const editorLookup = new Map<EditorKey, vscode.TextEditor>()
  const editorKeys = editors.map((editor) => {
    const key = editor.document.uri.toString()
    editorLookup.set(key, editor)
    return key
  })

  const targetAssignments: Map<string, Map<EditorKey, Set<number>>> = new Map()

  const recordAssignment = (
    decorationKey: string,
    editorKey: EditorKey,
    line: number,
  ) => {
    if (!targetAssignments.has(decorationKey)) {
      targetAssignments.set(decorationKey, new Map())
    }
    const editorAssignments = targetAssignments.get(decorationKey)!
    if (!editorAssignments.has(editorKey)) {
      editorAssignments.set(editorKey, new Set())
    }
    editorAssignments.get(editorKey)!.add(line)
  }

  positions.forEach((pos) => {
    if (!functionToHighlight.has(pos.name)) {
      return
    }
    const editorKey = editorKeys[pos.editorId]
    const editor = editors[pos.editorId]
    if (!editorKey || !editor || !pos.isVisible) {
      return
    }
    const decoration = functionDecorationMap.get(pos.name)
    if (!decoration) {
      return
    }
    const lineNumber = pos.line - 1
    if (lineNumber < 0) {
      return
    }
    recordAssignment(getDecorationKey(decoration), editorKey, lineNumber)
  })

  updateDecorationAssignments(targetAssignments, editorLookup)
}

/**
 * Reconciles desired decoration placements with the ones that are currently
 * active, scheduling delayed removals where necessary.
 * @param targetAssignments Newly computed highlight positions.
 * @param editorLookup Lookup table for resolving editor ids to VS Code editors.
 */
function updateDecorationAssignments(
  targetAssignments: Map<string, Map<EditorKey, Set<number>>>,
  editorLookup: Map<EditorKey, vscode.TextEditor>,
) {
  const allKeys = new Set([
    ...activeDecorationAssignments.keys(),
    ...targetAssignments.keys(),
  ])

  allKeys.forEach((decorationKey) => {
    const targetEditors = targetAssignments.get(decorationKey) ?? new Map()
    let activeEditors = activeDecorationAssignments.get(decorationKey)
    if (!activeEditors) {
      activeEditors = new Map()
      activeDecorationAssignments.set(decorationKey, activeEditors)
    }

    targetEditors.forEach((targetLines, editorKey) => {
      let activeLines = activeEditors!.get(editorKey)
      if (!activeLines) {
        activeLines = new Set()
        activeEditors!.set(editorKey, activeLines)
      }
      targetLines.forEach((line: number) => {
        if (!activeLines!.has(line)) {
          cancelPendingRemoval(decorationKey, editorKey, line)
          activeLines!.add(line)
        }
      })
      const editor = editorLookup.get(editorKey) ?? findEditorByKey(editorKey)
      if (editor) {
        setLinesOnEditor(decorationKey, editor, activeLines!)
      }
    })

    activeEditors.forEach((activeLines, editorKey) => {
      const targetLines = targetEditors.get(editorKey)
      const linesToRemove: number[] = []
      activeLines.forEach((line: number) => {
        if (!targetLines || !targetLines.has(line)) {
          linesToRemove.push(line)
        }
      })
      if (linesToRemove.length === 0) {
        return
      }
      if (highlightRemoveDelay <= 0) {
        linesToRemove.forEach((line) => {
          activeLines.delete(line)
          cancelPendingRemoval(decorationKey, editorKey, line)
        })
        if (activeLines.size === 0) {
          activeEditors.delete(editorKey)
        }
        const editor = editorLookup.get(editorKey) ?? findEditorByKey(editorKey)
        if (editor) {
          setLinesOnEditor(decorationKey, editor, activeLines)
        }
      } else {
        linesToRemove.forEach((line) => {
          scheduleLineRemoval(decorationKey, editorKey, line)
        })
      }
    })

    if (activeEditors.size === 0) {
      activeDecorationAssignments.delete(decorationKey)
    }
  })
}

/**
 * Schedules a line to be cleared after the configured removal delay.
 * @param decorationKey Identifier for the decoration style.
 * @param editorKey Editor lookup key.
 * @param line Zero-based line that should be cleared.
 */
function scheduleLineRemoval(
  decorationKey: string,
  editorKey: EditorKey,
  line: number,
) {
  if (!pendingRemovalTimers.has(decorationKey)) {
    pendingRemovalTimers.set(decorationKey, new Map())
  }
  const editorTimers = pendingRemovalTimers.get(decorationKey)!
  if (!editorTimers.has(editorKey)) {
    editorTimers.set(editorKey, new Map())
  }
  const lineTimers = editorTimers.get(editorKey)!
  if (lineTimers.has(line)) {
    return
  }

  const timer = setTimeout(() => {
    lineTimers.delete(line)
    if (lineTimers.size === 0) {
      editorTimers.delete(editorKey)
    }
    if (editorTimers.size === 0) {
      pendingRemovalTimers.delete(decorationKey)
    }

    const activeEditors = activeDecorationAssignments.get(decorationKey)
    if (!activeEditors) {
      return
    }
    const activeLines = activeEditors.get(editorKey)
    if (!activeLines || !activeLines.has(line)) {
      return
    }

    activeLines.delete(line)
    if (activeLines.size === 0) {
      activeEditors.delete(editorKey)
    }
    if (activeEditors.size === 0) {
      activeDecorationAssignments.delete(decorationKey)
    }

    const editor = findEditorByKey(editorKey)
    if (editor) {
      setLinesOnEditor(decorationKey, editor, activeLines ?? new Set())
    }
  }, highlightRemoveDelay)

  lineTimers.set(line, timer)
}

/**
 * Cancels any pending removal timer for the provided line so it stays visible
 * when a highlight gets reused before the delay expires.
 */
function cancelPendingRemoval(
  decorationKey: string,
  editorKey: EditorKey,
  line: number,
) {
  const editorTimers = pendingRemovalTimers.get(decorationKey)
  if (!editorTimers) {
    return
  }
  const lineTimers = editorTimers.get(editorKey)
  if (!lineTimers) {
    return
  }
  const timer = lineTimers.get(line)
  if (!timer) {
    return
  }
  clearTimeout(timer)
  lineTimers.delete(line)
  if (lineTimers.size === 0) {
    editorTimers.delete(editorKey)
  }
  if (editorTimers.size === 0) {
    pendingRemovalTimers.delete(decorationKey)
  }
}

/**
 * Finds the VS Code editor that corresponds to a cached editor key.
 * @param editorKey Key generated from the editor URI.
 * @returns Visible text editor or undefined when not found.
 */
function findEditorByKey(editorKey: EditorKey): vscode.TextEditor | undefined {
  return vscode.window.visibleTextEditors.find(
    (editor) => editor.document.uri.toString() === editorKey,
  )
}

/**
 * Applies all highlight ranges associated with a decoration style to an editor.
 * @param decorationKey Decoration identifier.
 * @param editor Target VS Code editor.
 * @param lines Set of zero-based lines that should be decorated.
 */
function setLinesOnEditor(
  decorationKey: string,
  editor: vscode.TextEditor,
  lines: Set<number>,
) {
  const decoration = decorationConfigByKey.get(decorationKey)
  if (!decoration) {
    return
  }
  const decorationType = getOrCreateDecorationType(decoration)
  const sortedLines = Array.from(lines).sort((a, b) => a - b)
  const decorations: vscode.DecorationOptions[] = []

  sortedLines.forEach((line: number) => {
    if (line < 0 || line >= editor.document.lineCount) {
      return
    }
    try {
      const textLine = editor.document.lineAt(line)
      const range = new vscode.Range(
        new vscode.Position(line, 0),
        new vscode.Position(line, textLine.range.end.character),
      )
      decorations.push({ range })
    } catch {
      // If the line no longer exists, skip it.
    }
  })

  editor.setDecorations(decorationType, decorations)
}

/**
 * Clears every outstanding removal timer to prevent mutation after we dispose
 * decoration types.
 */
function cancelAllRemovalTimers() {
  pendingRemovalTimers.forEach((editorTimers) => {
    editorTimers.forEach((lineTimers) => {
      lineTimers.forEach((timer) => {
        clearTimeout(timer)
      })
      lineTimers.clear()
    })
    editorTimers.clear()
  })
  pendingRemovalTimers.clear()
}

function resetDecorationTypes() {
  clearDecorations()
  Object.values(decorationTypes).forEach((decorationType) => {
    decorationType.dispose()
  })
  decorationTypes = {}
  decorationConfigByKey.clear()
}

/**
 * Clears all decorations from the editors.
 */
function clearDecorations() {
  vscode.window.visibleTextEditors.forEach((editor) => {
    Object.values(decorationTypes).forEach((decorationType) => {
      editor.setDecorations(decorationType, []) // Clear all cached decorations for each editor
    })
  })

  cancelAllRemovalTimers()
  activeDecorationAssignments.clear()

  // Do not reset functionDecorationMap to maintain color assignments
}

/**
 * Gets the next available decoration (color and border style) from the decoration configurations.
 * Cycles through all 30 unique configurations before repeating.
 * @returns The next decoration as an object containing color and border style.
 */
function getNextAvailableDecoration(): FunctionDecoration {
  if (decorationConfigs.length === 0) {
    rebuildDecorationConfigs()
  }
  const decoration = decorationConfigs[currentDecorationIndex]
  currentDecorationIndex =
    (currentDecorationIndex + 1) % decorationConfigs.length
  return decoration
}

/**
 * Produces a stable string key for the provided decoration combination.
 * @param decoration Decoration describing color and border style.
 * @returns Unique key suitable for map lookups.
 */
function getDecorationKey(decoration: FunctionDecoration): string {
  return `${decoration.color}|${decoration.borderStyle}`
}

/**
 * Adds opacity to an RGB color string.
 * @param color The base color in RGB format (e.g., 'rgb(255, 0, 0)').
 * @param opacity The opacity value (between 0 and 1).
 * @returns The color in RGBA format (e.g., 'rgba(255, 0, 0, 0.1)').
 */
function addOpacityToColor(color: string, opacity: number): string {
  const rgbMatch = color.match(/rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)/)
  if (rgbMatch) {
    const r = parseInt(rgbMatch[1], 10)
    const g = parseInt(rgbMatch[2], 10)
    const b = parseInt(rgbMatch[3], 10)
    return `rgba(${r}, ${g}, ${b}, ${opacity})`
  }
  // If parsing fails, return the original color with opacity
  return color.replace('rgb', 'rgba').replace(')', `, ${opacity})`)
}

/**
 * Gets or creates a decoration type for the given decoration details.
 * @param decoration The decoration details including color and border style.
 * @returns A text editor decoration type.
 */
function getOrCreateDecorationType(
  decoration: FunctionDecoration,
): vscode.TextEditorDecorationType {
  const key = `${decoration.color}_${decoration.borderStyle}`
  if (!decorationTypes[key]) {
    decorationTypes[key] = vscode.window.createTextEditorDecorationType({
      backgroundColor: addOpacityToColor(decoration.color, highlightOpacity),
      borderRadius: `${highlightBorderRadius}px`,
      borderWidth: `${highlightBorderWidth}px`,
      borderStyle: decoration.borderStyle,
      borderColor: addOpacityToColor(decoration.color, highlightBorderOpacity),
      isWholeLine: true,
    })
  }
  return decorationTypes[key]
}
