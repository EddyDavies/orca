#!/usr/bin/env node
import { buildSwiftCliHelper } from './swift-cli-helper-macos.mjs'

buildSwiftCliHelper({
  nativeDir: 'lid-awake-macos',
  executable: 'orca-lid-awake',
  argv: process.argv.slice(2)
})
