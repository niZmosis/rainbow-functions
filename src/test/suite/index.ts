import { readdir } from 'fs/promises'
import * as path from 'path'

import Mocha from 'mocha'

async function collectTestFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true })
  const files: string[] = []

  await Promise.all(
    entries.map(async (entry) => {
      const fullPath = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        files.push(...(await collectTestFiles(fullPath)))
      } else if (entry.isFile() && entry.name.endsWith('.test.js')) {
        files.push(fullPath)
      }
    }),
  )

  return files
}

export async function run(): Promise<void> {
  const mocha = new Mocha({
    ui: 'tdd',
    color: true,
    timeout: 20000,
  })

  const testsRoot = path.resolve(__dirname, '..')
  const testFiles = await collectTestFiles(testsRoot)

  testFiles.forEach((file) => {
    mocha.addFile(file)
  })

  await new Promise<void>((resolve, reject) => {
    try {
      mocha.run((failures) => {
        if (failures > 0) {
          reject(new Error(`${failures} tests failed.`))
        } else {
          resolve()
        }
      })
    } catch (error) {
      reject(error)
    }
  })
}
