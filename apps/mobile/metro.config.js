const { getDefaultConfig } = require('expo/metro-config')
const path = require('path')

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname)

// Cache transforms per project; the machine-wide Metro cache can serve stale transforms from other projects.
config.cacheStores = ({ FileStore }) => [
  new FileStore({ root: path.join(__dirname, 'node_modules', '.cache', 'metro') }),
]

// This machine has 8 GB of RAM; more transform workers than this swap.
config.maxWorkers = 3

// The asset generators have their own dependencies and never ship.
const tools = path.join(__dirname, 'tools').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
config.resolver.blockList = [].concat(config.resolver.blockList ?? [], new RegExp(`^${tools}/.*`))

module.exports = config
