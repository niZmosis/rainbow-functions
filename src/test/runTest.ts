import { mkdtemp } from 'fs/promises'
import { tmpdir } from 'os'
import * as path from 'path'

import { runTests } from '@vscode/test-electron'

/**
 * Creates a temp directory close to the OS root so socket paths stay short
 * enough for macOS when the integration tests launch VS Code.
 * @param prefix Folder prefix used to differentiate runs.
 * @returns Absolute path to the new directory.
 */
async function createShortTempDir(prefix: string): Promise<string> {
  const baseTmp = process.platform === 'darwin' ? '/tmp' : tmpdir()
  return mkdtemp(path.join(baseTmp, prefix))
}

async function main() {
  try {
    const extensionDevelopmentPath = path.resolve(__dirname, '../../../..')
    const extensionTestsPath = path.resolve(__dirname, './suite/index')
    const userDataDir = await createShortTempDir('rf-user-')
    const extensionsDir = await createShortTempDir('rf-ext-')

    await runTests({
      extensionDevelopmentPath,
      extensionTestsPath,
      launchArgs: [
        `--user-data-dir=${userDataDir}`,
        `--extensions-dir=${extensionsDir}`,
        '--disable-workspace-trust',
      ],
    })
  } catch (err) {
    console.error('Failed to run tests:', err)
    process.exit(1)
  }
}

void main()
