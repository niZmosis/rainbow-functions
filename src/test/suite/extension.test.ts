import * as assert from 'assert'
import * as vscode from 'vscode'

import { DEFAULT_BORDER_STYLES, DEFAULT_COLORS } from '../../palette'

const EXTENSION_ID = 'niZmosis.rainbow-functions'
const CONFIG_SECTION = 'rainbowFunctions'

const delay = (ms = 50) => new Promise((resolve) => setTimeout(resolve, ms))

suite('Rainbow Functions Commands', function () {
  this.timeout(10000)

  suiteSetup(async () => {
    const extension = vscode.extensions.getExtension(EXTENSION_ID)
    assert.ok(extension, 'Extension should be registered')
    await extension.activate()
  })

  let originalEnable: boolean
  let originalColors: string[] | undefined
  let originalBorders: string[] | undefined

  setup(async () => {
    const config = vscode.workspace.getConfiguration(CONFIG_SECTION)
    originalEnable = config.get<boolean>('enable', true)
    originalColors = config.get<string[]>('colors')
    originalBorders = config.get<string[]>('borderStyles')

    await config.update('enable', true, true)
    await config.update('colors', Array.from(DEFAULT_COLORS), true)
    await config.update('borderStyles', Array.from(DEFAULT_BORDER_STYLES), true)
    await delay()
  })

  teardown(async () => {
    const config = vscode.workspace.getConfiguration(CONFIG_SECTION)
    await config.update('enable', originalEnable, true)
    await config.update('colors', originalColors, true)
    await config.update('borderStyles', originalBorders, true)
    await delay()
  })

  test('toggle command flips enable setting', async () => {
    const config = vscode.workspace.getConfiguration(CONFIG_SECTION)

    await config.update('enable', true, true)
    await vscode.commands.executeCommand('rainbowFunctions.toggle')
    await delay()

    const toggled = vscode.workspace
      .getConfiguration(CONFIG_SECTION)
      .get<boolean>('enable')
    assert.strictEqual(
      toggled,
      false,
      'Toggle command should flip enable flag to false',
    )

    await vscode.commands.executeCommand('rainbowFunctions.toggle')
    await delay()

    const restored = vscode.workspace
      .getConfiguration(CONFIG_SECTION)
      .get<boolean>('enable')
    assert.strictEqual(
      restored,
      true,
      'Second toggle should restore enable flag to true',
    )
  })

  test('reset colors command restores defaults', async () => {
    const config = vscode.workspace.getConfiguration(CONFIG_SECTION)
    const customColors = ['rgb(1, 2, 3)', 'rgb(4, 5, 6)']

    await config.update('colors', customColors, true)
    await vscode.commands.executeCommand('rainbowFunctions.resetColors')
    await delay()

    const colors = config.get<string[]>('colors')
    assert.deepStrictEqual(
      colors,
      Array.from(DEFAULT_COLORS),
      'Reset Colors should restore default palette',
    )
  })

  test('reset border styles command restores defaults', async () => {
    const config = vscode.workspace.getConfiguration(CONFIG_SECTION)
    const customBorders = ['none']

    await config.update('borderStyles', customBorders, true)
    await vscode.commands.executeCommand('rainbowFunctions.resetBorderStyles')
    await delay()

    const borders = config.get<string[]>('borderStyles')
    assert.deepStrictEqual(
      borders,
      Array.from(DEFAULT_BORDER_STYLES),
      'Reset Border Styles should restore default styles',
    )
  })

  test('factory reset restores colors and border styles', async () => {
    const config = vscode.workspace.getConfiguration(CONFIG_SECTION)

    await config.update('colors', ['rgb(1, 2, 3)'], true)
    await config.update('borderStyles', ['none'], true)
    await vscode.commands.executeCommand('rainbowFunctions.factoryReset')
    await delay()

    const colors = config.get<string[]>('colors')
    const borders = config.get<string[]>('borderStyles')

    assert.deepStrictEqual(
      colors,
      Array.from(DEFAULT_COLORS),
      'Factory reset should restore default colors',
    )
    assert.deepStrictEqual(
      borders,
      Array.from(DEFAULT_BORDER_STYLES),
      'Factory reset should restore default border styles',
    )
  })
})
